import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,WORKFLOW_SECTIONS,persistDraft,withFindingOverride,withoutFindingOverride} from '../public/project-model.js';
import {engineeringReview,filterFindings,synchronizeSectionStatuses,draftFlowFindings} from '../public/engineering-handoff.js';
import {blankRecord,upsertRecord} from '../public/discovery-records.js';
import {blankDid,blankPort,putTelephony} from '../public/discovery-telephony.js';
import {makeFlow,configurePrompt,putFlow,discoveryGraph} from '../public/discovery-flow-model.js';
import {createDraftHistory} from '../public/live-flow-draft-model.js';
import {readFileSync} from 'node:fs';
function complete(){
 const p=createProject();p.requirements.customer.name='Synthetic Company';p.requirements.customer.reference='00123';
 for(const key of WORKFLOW_SECTIONS)p.requirements.sections[key].status='complete';
 return p;
}
test('Blank project is not ready for handoff even though the format is valid',()=>{
 const p=createProject(),r=engineeringReview(p);
 assert.equal(r.valid,true);assert.equal(r.ready,false);assert.equal(r.blockers,2);
 assert.equal(r.sections.length,WORKFLOW_SECTIONS.length);
 assert.equal(r.deploymentPermitted,false);assert.equal(r.offline.ready,false);assert.equal(r.live.ready,false);
});
test('Confirmed sections with no blockers are ready for review, never deployment',()=>{
 const p=complete(),before=structuredClone(p),r=engineeringReview(p);
 assert.equal(r.ready,true);assert.equal(r.blockers,0);assert.equal(r.summary.complete,9);
 assert.equal(r.reviewItems,2);assert.equal(r.deploymentPermitted,false);
 assert.deepEqual(p,before);assert.equal(p.handoff.deploymentPermitted,false);
});
test('Port requirements and missing flow content remain blockers despite completed section statuses',()=>{
 const p=complete(),r=p.requirements.records;
 const did={...blankDid(),number:'0855500100',requirement:'port'};
 p.requirements.telephony=putTelephony(p.requirements.telephony,r,'dids',did);
 const f=makeFlow(r,{name:'Welcome',kind:'prompts',didIds:[did.id]});
 p.requirements.callFlows=putFlow([],r,p.requirements.telephony,f);
 let report=engineeringReview(p);
 assert.equal(report.ready,false);
 assert.ok(report.findings.some(x=>x.section==='numbers'&&x.severity==='blocker'&&x.message.includes('no associated port')));
 const didBlocker=report.findings.find(x=>x.section==='numbers'&&x.severity==='blocker'&&x.message.includes('no associated port'));
 assert.equal(didBlocker.entityType,'did');assert.equal(didBlocker.entityId,did.id);
 assert.ok(report.findings.some(x=>x.section==='callFlows'&&x.message.includes('announcement wording')));
 const port={...blankPort(),name:'Main port',didIds:[did.id]};
 p.requirements.telephony=putTelephony(p.requirements.telephony,r,'ports',port);
 const h=createDraftHistory(f.doc),end=h.add('hangup',300,200);
 h.importDocument(configurePrompt(h.doc,f.entryId,{name:'Welcome',script:'Hello.',audioReference:''}));h.connect(f.entryId,end,'After prompt');
 p.requirements.callFlows=putFlow(p.requirements.callFlows,r,p.requirements.telephony,{...f,doc:h.doc});
 report=engineeringReview(p);assert.equal(report.blockers,0);assert.equal(report.ready,true);
 assert.equal(report.summary.ports,1);assert.equal(report.summary.flows,1);assert.equal(report.summary.blocks,2);
 assert.ok(report.findings.some(x=>x.section==='numbers'&&x.severity==='review'&&x.message.includes('Account number')));
});
test('Unallocated phone numbers and spare handsets remain review items, but extensions are optional',()=>{
 const p=complete();let r=p.requirements.records;
 r=upsertRecord(r,'users',{...blankRecord('users'),firstName:'Example User'});
 r.handsets.push({...blankRecord('handsets'),make:'Yealink',model:'T54W',quantity:5}); // legacy imported spare stock record
 p.requirements.records=r;p.requirements.telephony=putTelephony(p.requirements.telephony,r,'dids',{...blankDid(),requirement:'new'});
 const report=engineeringReview(p);
 assert.equal(report.ready,true);assert.equal(report.summary.handsets,5);assert.equal(report.summary.users,1);
 assert.ok(!report.findings.some(x=>x.message.includes('Allocate an extension')));
 assert.ok(report.findings.some(x=>x.section==='users'&&x.message.includes('email address')));
 assert.ok(report.findings.some(x=>x.section==='handsets'&&x.message.includes('spare stock')));
 assert.ok(report.findings.some(x=>x.section==='numbers'&&x.message.includes('Allocate number')));
});
test('Legacy unknown hours are blockers; timezone inheritance remains an engineering decision',()=>{
 const p=complete();
 const dept=blankRecord('departments');dept.name='Reception';
 for(const day of Object.values(dept.officeHours.days))Object.assign(day,{status:'unknown',OfficeStart:'',OfficeEnd:'',BreakStart:'',BreakEnd:''});
 p.requirements.records=upsertRecord(p.requirements.records,'departments',dept);
 const r=engineeringReview(p);
 assert.ok(r.findings.some(x=>x.section==='departments'&&x.severity==='blocker'&&x.message.includes('Office hours')));
 assert.ok(r.findings.some(x=>x.section==='departments'&&x.severity==='review'&&x.message.includes('time zone')));
});
test('Disconnected canvas blocks are review items and report updates after a saved draft is restored',()=>{
 const p=complete(),{records,telephony}=p.requirements;
 const f=makeFlow(records,{name:'Main',kind:'hangup'}),h=createDraftHistory(f.doc);h.add('hangup',500,400);
 p.requirements.callFlows=putFlow([],records,telephony,{...f,doc:h.doc});
 let raw;const next=persistDraft(p,v=>raw=v,{dirty:true});
 const report=engineeringReview(parseProject(raw));
 assert.deepEqual(report,engineeringReview(next));assert.equal(report.ready,true);
 assert.ok(report.findings.some(x=>x.section==='callFlows'&&x.message.includes('not reachable')));
});
test('Filtering and pagination clamp pages and preserve the full finding collection',()=>{
 const findings=Array.from({length:42},(_,i)=>({severity:i%2?'blocker':'review',section:i%2?'numbers':'users',subject:'Item '+i,message:'Confirm requirement'}));
 const view=filterFindings(findings);assert.equal(view.rows.length,15);assert.equal(view.pages,3);
 const second=filterFindings(findings,{severity:'blocker',section:'numbers',page:99});assert.equal(second.total,21);assert.equal(second.page,2);assert.equal(second.rows.length,6);
 assert.equal(filterFindings(findings,{search:'Item 41'}).total,1);
 assert.equal(filterFindings(findings,{search:'not found',page:3}).page,1);assert.equal(findings.length,42);
});
test('Invalid project cannot be ready and the UI exposes findings filters and section links without a banner',()=>{
 const p=complete();p.handoff.deploymentPermitted=true;
 const r=engineeringReview(p);assert.equal(r.valid,false);assert.equal(r.ready,false);assert.ok(r.blockers>0);
 const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
 assert.match(js,/renderEngineeringReview\(c\)/);assert.match(js,/filterFindings\(report.findings/);
 assert.match(js,/link.href='#'\+row.key/);assert.doesNotMatch(js,/Deployment permitted: No/);
});

test('Unresolved blockers reduce consultation progress and prevent a section from appearing complete',()=>{
 const p=complete(),dept=blankRecord('departments');dept.name='Reception';
 for(const day of Object.values(dept.officeHours.days))Object.assign(day,{status:'unknown',OfficeStart:'',OfficeEnd:'',BreakStart:'',BreakEnd:''});
 p.requirements.records=upsertRecord(p.requirements.records,'departments',dept);
 const report=engineeringReview(p);
 const blocker=report.findings.find(f=>f.section==='departments'&&f.severity==='blocker'&&f.subject!=='Consultation status');
 assert.ok(blocker);
 assert.equal(report.blockers,1);
 assert.equal(report.summary.complete,8);
 assert.equal(report.ready,false);
 assert.equal(report.sections.find(s=>s.key==='departments').status,'awaiting-information');
 assert.equal(report.sections.find(s=>s.key==='departments').blockers,1);
});
test('Each blocker can be accepted with a reason, restoring completion while preserving the exception',()=>{
 const p=complete(),dept=blankRecord('departments');dept.name='Reception';
 for(const day of Object.values(dept.officeHours.days))Object.assign(day,{status:'unknown',OfficeStart:'',OfficeEnd:'',BreakStart:'',BreakEnd:''});
 p.requirements.records=upsertRecord(p.requirements.records,'departments',dept);
 const blocker=engineeringReview(p).findings.find(f=>f.section==='departments'&&f.severity==='blocker'&&f.subject!=='Consultation status');
 const accepted=withFindingOverride(p,blocker,'Customer confirmed these hours are intentionally not specified.');
 const report=engineeringReview(accepted);
 assert.equal(report.blockers,0);assert.equal(report.overrides,1);assert.equal(report.ready,true);
 assert.equal(report.summary.complete,9);
 assert.equal(report.sections.find(s=>s.key==='departments').status,'complete');
 assert.equal(report.sections.find(s=>s.key==='departments').overrides,1);
 const finding=report.findings.find(f=>f.id===accepted.review.overrides[0].findingId);
 assert.equal(finding.overridden,true);
 assert.equal(finding.overrideReason,'Customer confirmed these hours are intentionally not specified.');
 const revoked=withoutFindingOverride(accepted,finding.id),after=engineeringReview(revoked);
 assert.equal(after.blockers,1);assert.equal(after.overrides,0);assert.equal(after.summary.complete,8);
});
test('Required fields drive completion, not the manual status; saved metadata follows validation',()=>{
 const p=createProject();assert.equal(engineeringReview(p).summary.complete,8);
 p.requirements.customer.name='Test company';p.requirements.customer.reference='123';
 assert.equal(engineeringReview(p).summary.complete,9);assert.equal(engineeringReview(p).ready,true);
 assert.ok(!engineeringReview(p).findings.some(f=>f.subject==='Consultation status'));
 const next=synchronizeSectionStatuses(p);assert.equal(next.requirements.sections.customer.status,'complete');
 assert.equal(p.requirements.sections.customer.status,'not-started');assert.equal(synchronizeSectionStatuses(next),next);
 const broken=structuredClone(next);broken.requirements.customer.reference='';
 assert.equal(synchronizeSectionStatuses(broken).requirements.sections.customer.status,'awaiting-information');
 assert.equal(engineeringReview(broken).blockers,1);
});
test('Draft flow findings identify the actual field and route and update before save',()=>{
 const p=complete(),{records}=p.requirements,f=makeFlow(records,{name:'Greeting',kind:'prompts'});
 const h=createDraftHistory({...f.doc,entryId:f.entryId}),graph=discoveryGraph(records);
 let findings=draftFlowFindings(f,h.doc,graph);
 assert.ok(findings.some(x=>x.nodeId===f.entryId&&x.field==='prompt'));
 assert.ok(findings.some(x=>x.nodeId===f.entryId&&x.route==='After prompt'));
 h.importDocument(configurePrompt(h.doc,f.entryId,{name:'Greeting',script:'Hello.',audioReference:''}));
 const end=h.add('hangup',300,200);h.connect(f.entryId,end,'After prompt');
 findings=draftFlowFindings(f,h.doc,graph);assert.equal(findings.filter(x=>x.severity==='blocker').length,0);
 h.undo();assert.ok(draftFlowFindings(f,h.doc,graph).some(x=>x.route==='After prompt'));
});
test('Section completion gates and finding override controls are wired into the Discovery UI',()=>{
 const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
 assert.match(js,/synchronizeSectionStatuses\(pruneInactiveOverrides\(candidate\)\)/);
 assert.doesNotMatch(js,/function canCompleteSection/);
 assert.match(js,/function openFindingOverride\(finding\)/);
 assert.match(js,/function revokeFindingOverride\(finding\)/);
 assert.match(js,/Reason for accepting this exception/);
 assert.match(js,/pruneInactiveOverrides/);
});

test('Phone number and port blockers carry stable source-record references for table indicators',()=>{
 const p=complete(),r=p.requirements.records;
 const did={...blankDid(),number:'0855500199',requirement:'port'};
 p.requirements.telephony=putTelephony(p.requirements.telephony,r,'dids',did);
 const port={...blankPort(),name:'Orphan port'};
 p.requirements.telephony=putTelephony(p.requirements.telephony,r,'ports',port);
 const report=engineeringReview(p);
 const didFinding=report.findings.find(f=>f.severity==='blocker'&&f.entityType==='did'&&f.entityId===did.id);
 const portFinding=report.findings.find(f=>f.severity==='blocker'&&f.entityType==='port'&&f.entityId===port.id);
 assert.ok(didFinding);assert.match(didFinding.message,/no associated port/);
 assert.ok(portFinding);assert.match(portFinding.message,/no assigned numbers/);
});

test('Draft and saved flow findings omit optional extension allocation reminders for all virtual components',()=>{
 const p=complete(),{records,telephony}=p.requirements,graph=discoveryGraph(records);
 for(const kind of ['ivrs','ringGroups','pagingGroups','queues']){
  const f=makeFlow(records,{name:kind,kind});
  const draft=draftFlowFindings(f,{...f.doc,entryId:f.entryId},graph);
  assert.ok(!draft.some(x=>x.message.includes('Allocate an extension')),kind);
  assert.ok(draft.some(x=>x.severity==='blocker'&&x.nodeId===f.entryId),kind+' genuine required fields still flagged');
  p.requirements.callFlows=putFlow([],records,telephony,f);
  assert.ok(!engineeringReview(p).findings.some(x=>x.message.includes('Allocate an extension')),kind);
 }
});
