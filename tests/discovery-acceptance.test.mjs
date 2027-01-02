import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptanceProject,scenarios} from './fixtures/acceptance-project.mjs';
import {parseProject,persistDraft,validateProject,withFindingOverride,withoutFindingOverride} from '../public/project-model.js';
import {engineeringReview} from '../public/engineering-handoff.js';
import {buildHandover} from '../public/discovery-handover.js';
import {effectiveSite,upsertRecord} from '../public/discovery-records.js';
import {bulkEditDids} from '../public/discovery-telephony.js';
const sliceDiagrams=html=>[...html.matchAll(/<div class="period (business|after|holiday)"><h4>([^<]+)<\/h4>([\s\S]*?)(?=<div class="period |<\/article>\s*<article class="call-flow"|<\/article>\s*<\/section>)/g)].map(m=>({name:m[2],svg:m[3]}));
for(const [size,counts] of Object.entries(scenarios))test(size+' project: complete workflow, save/reopen, reports and deployment boundary',t=>{
 const p=acceptanceProject(size),r=p.requirements,before=structuredClone(p);
 assert.deepEqual(validateProject(p),[]);
 let stored;const saved=persistDraft(p,v=>{stored=v},{dirty:true});assert.equal(saved.revision,p.revision+1);
 assert.deepEqual(parseProject(stored),saved);assert.ok(Buffer.byteLength(stored)<2*1024*1024);assert.deepEqual(p,before);
 const report=engineeringReview(saved);
 assert.equal(report.ready,true);assert.equal(report.blockers,0);assert.equal(report.summary.complete,9);
 assert.equal(report.summary.sites,counts.sites);assert.equal(report.summary.departments,counts.departments);assert.equal(report.summary.users,counts.users);assert.equal(report.summary.flows,counts.flows);assert.equal(report.summary.handsets,r.records.handsets.length);assert.equal(r.blf.templates.length,counts.templates);
 assert.equal(report.deploymentPermitted,false);assert.equal(report.offline.ready,false);assert.equal(report.live.ready,false);assert.ok(Object.values(saved.configuration).every(c=>!c.length));
 const customer=buildHandover(saved,'customer').html,engineering=buildHandover(saved,'engineering').html;
 const diagrams=sliceDiagrams(customer);assert.equal(diagrams.length,counts.flows*3);
 for(let i=0;i<counts.flows;i++){
  const [business,after,holiday]=diagrams.slice(i*3,i*3+3);
  assert.match(business.name,/Business hours/);assert.match(business.svg,/During business hours/);assert.match(business.svg,/Queue/);assert.doesNotMatch(business.svg,/Holiday message|After-hours message/);
  assert.match(after.name,/After hours/);assert.match(after.svg,/Outside business hours/);assert.match(after.svg,/During a break/);assert.doesNotMatch(after.svg,/Holiday message|Queue [0-9]/);
  assert.match(holiday.name,/Public holidays/);assert.match(holiday.svg,/Holiday message/);assert.doesNotMatch(holiday.svg,/After-hours message|Queue [0-9]/);
 }
 assert.equal((engineering.match(/class="handover-diagram" role="img"/g)||[]).length,counts.flows);
 for(const text of ['Departments &amp; opening hours','Staff &amp; phones','Call answering groups','Yealink T54W','12:00 pm','1:00 pm','QAUser 001'])assert.ok(customer.includes(text),text);
 for(const text of ['QA_PRIVATE_','example.invalid','Engineering findings','BLF templates','Porting requirements','Deployment permitted'])assert.ok(!customer.includes(text),text);
 for(const text of ['QA_PRIVATE_SITE','QA_PRIVATE_HANDSET','QA_PRIVATE_AUDIO','QA_PRIVATE_ACTION','BLF templates','Deployment permitted','Engineering findings'])assert.ok(engineering.includes(text),text);
 assert.deepEqual(p,before);
 t.diagnostic(size+' project '+Buffer.byteLength(stored)+' bytes');
});
test('legacy department site remains in JSON but cannot constrain user assignment, DID changes or review',()=>{
 const p=acceptanceProject('medium'),r=p.requirements,d=r.records.departments[0],site=r.records.sites[0],other=r.records.sites[1];
 d.siteId=site.id;const u=r.records.users[0];
 r.records=upsertRecord(r.records,'users',{...u,siteId:other.id,departmentId:d.id});
 assert.equal(effectiveSite(r.records,{...u,siteId:''}),'');
 const did=r.telephony.dids[0];did.siteId=other.id;r.telephony=bulkEditDids(r.telephony,r.records,[did.id],{departmentId:d.id});
 assert.equal(r.telephony.dids[0].siteId,other.id);
 assert.deepEqual(parseProject(JSON.stringify(p)),p);assert.ok(!engineeringReview(p).findings.some(f=>f.section==='departments'&&f.message.includes('site assignment')));
});
test('save failure preserves the original project; invalid and oversized imports reject',()=>{
 const p=acceptanceProject('simple'),before=structuredClone(p);let attempts=0;
 assert.throws(()=>persistDraft(p,()=>{attempts++;throw Error('Simulated quota failure')},{dirty:true}),/quota failure/);
 assert.deepEqual(p,before);assert.equal(attempts,1);
 for(const raw of ['{broken',JSON.stringify({...p,schemaVersion:999}),JSON.stringify({...p,handoff:{...p.handoff,deploymentPermitted:true}}),' '.repeat(2*1024*1024+1)])assert.throws(()=>parseProject(raw));
});
test('blocker override is retained through saved JSON and revoking it restores the blocker',()=>{
 let p=acceptanceProject('simple');p.requirements.customer.reference='';
 const finding=engineeringReview(p).findings.find(x=>x.section==='customer'&&x.severity==='blocker');
 const accepted=withFindingOverride(p,finding,'Synthetic test exception');p=parseProject(JSON.stringify(accepted));
 assert.equal(engineeringReview(p).overrides,1);assert.equal(engineeringReview(p).blockers,0);
 assert.match(buildHandover(p,'engineering').html,/Synthetic test exception/);assert.doesNotMatch(buildHandover(p,'customer').html,/Synthetic test exception/);
 assert.equal(engineeringReview(withoutFindingOverride(p,finding.id)).blockers,1);
});
test('customer membership includes distinct same-name unallocated queues and identifies their flow',()=>{
 const p=acceptanceProject('medium'),flows=p.requirements.callFlows;
 const a=flows[0].doc.nodes.find(n=>n.kind==='queues'),b=flows[1].doc.nodes.find(n=>n.kind==='queues');
 a.label=b.label='Shared display name';a.number=b.number='';
 assert.deepEqual(validateProject(p),[]);
 const html=buildHandover(p,'customer').html,section=html.split('<h2>Call answering groups</h2>')[1].split('</section>')[0];
 assert.match(section,/Shared display name · Flow 1/);assert.match(section,/Shared display name · Flow 2/);
 assert.match(section,/QAUser 001/);assert.match(section,/QAUser 002/);
 assert.doesNotMatch(html,/Full names and routes are listed below/);
});
