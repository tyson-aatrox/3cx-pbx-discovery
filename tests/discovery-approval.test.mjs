import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptanceProject} from './fixtures/acceptance-project.mjs';
import {createProject,parseProject,validateProject,persistDraft,builderProject,revise,withFindingOverride} from '../public/project-model.js';
import {recordApproval,withdrawApproval,approvalStatus,compareApproval,buildCustomerChanges,approvedRequirements} from '../public/discovery-approval.js';
import {buildHandover} from '../public/discovery-handover.js';
import {engineeringReview} from '../public/engineering-handoff.js';
import {createDraftHistory} from '../public/live-flow-draft-model.js';
import {putFlow} from '../public/discovery-flow-model.js';
import {blankRecord} from '../public/discovery-records.js';
import {readFileSync} from 'node:fs';
const details={approver:'QA Customer',approvalDate:'2027-01-02',recordedBy:'QA Consultant',reference:'QA_PRIVATE_APPROVAL_EMAIL',confirmed:true};
const stamp='2027-01-02T01:00:00.000Z',nextStamp='2027-01-02T02:00:00.000Z',lastStamp='2027-01-02T03:00:00.000Z';
const approve=p=>recordApproval(p,details,{now:stamp});
test('schema 19 project upgrades losslessly, schema 20 starts with no approvals',()=>{
 const p=acceptanceProject('medium'),legacy=builderProject(p),migrated=parseProject(JSON.stringify(legacy));
 assert.equal(legacy.schemaVersion,19);assert.equal(migrated.schemaVersion,20);
 assert.deepEqual(migrated,p);assert.equal(approvalStatus(migrated).state,'pending');
 assert.equal(approvalStatus(createProject()).state,'pending');
});
for(const size of ['simple','medium','complex'])test(size+' approval preserves exact saved snapshot and survives export/import without enabling deployment',()=>{
 const p=acceptanceProject(size),original=structuredClone(p),approved=approve(p),a=approved.approvals[0];
 assert.equal(a.snapshot.revision,p.revision);assert.equal(approved.revision,p.revision+1);
 assert.equal(a.snapshot.schemaVersion,19);assert.deepEqual(a.snapshot,builderProject(original));
 assert.equal(a.approver,details.approver);assert.equal(a.approvalDate,details.approvalDate);assert.equal(a.recordedBy,details.recordedBy);assert.equal(a.reference,details.reference);
 assert.equal(approvalStatus(approved).state,'approved');assert.deepEqual(p,original);
 let raw;const saved=persistDraft(approved,v=>raw=v);
 assert.deepEqual(parseProject(raw),saved);assert.deepEqual(approvedRequirements(saved,a.id),a.snapshot);
 assert.equal(a.snapshot.handoff.deploymentPermitted,false);assert.equal(saved.handoff.deploymentPermitted,false);
 assert.match(buildHandover(saved,'engineering').html,/Approved requirements/);
 assert.doesNotMatch(buildHandover(saved,'customer').html,/QA_PRIVATE_APPROVAL_EMAIL|QA Consultant/);
 assert.deepEqual(validateProject(saved),[]);
});
test('confirmation, evidence, readiness, and real dates are required',()=>{
 const p=acceptanceProject('simple');
 for(const bad of [{confirmed:false},{approver:''},{reference:''},{recordedBy:''},{approvalDate:'2027-02-31'},{approvalDate:'2028-01-01'}])assert.throws(()=>recordApproval(p,{...details,...bad},{now:stamp}));
 const incomplete=structuredClone(p);incomplete.requirements.customer.reference='';
 assert.throws(()=>approve(incomplete),/outstanding blockers/);
 const approved=approve(p);assert.throws(()=>recordApproval(approved,details,{now:nextStamp}),/already approved/);
});
test('snapshot is independent; staff, phones, hours and group changes appear in the customer delta',()=>{
 const p=approve(acceptanceProject('simple')),a=structuredClone(p.approvals[0]),r=p.requirements;
 r.records.users[0].firstName='Renamed';r.records.handsets[0].model='T53W';
 r.records.departments[0].officeHours.days.monday.OfficeStart='08:00';
 const queue=r.callFlows[0].doc.nodes.find(n=>n.kind==='queues');queue.row.memberIds.pop();
 const delta=compareApproval(p,p.approvals[0]);
 assert.equal(approvalStatus(p).state,'changed');assert.deepEqual(p.approvals[0],a);
 for(const category of ['Staff & phones','Departments & opening hours','Call answering groups'])assert.ok(delta.customer.some(c=>c.category===category),category);
 const html=buildCustomerChanges(p,a).html;
 for(const value of ['Renamed','T53W','8:00 am','Call answering groups'])assert.ok(html.includes(value),value);
 assert.doesNotMatch(html,/QA_PRIVATE_|example.invalid|00000000-0000-4000/);
});
test('saved holiday route changes are readable, unreachable overrides do not imply customer execution',()=>{
 const p=approve(acceptanceProject('simple')),r=p.requirements,f=r.callFlows[0],h=createDraftHistory(f.doc,f.id),end=f.doc.nodes.find(n=>n.kind==='hangup'),ivr=f.doc.nodes.find(n=>n.kind==='ivrs');
 h.connect(ivr.id,end.id,'Holidays');r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 let delta=compareApproval(p,p.approvals[0]);assert.equal(delta.engineering.length,1);assert.equal(delta.customer.length,0);
 h.disconnect(ivr.id,end.id,'Holidays','route');const e=h.doc.edges.find(e=>e.from===f.entryId&&e.label==='Holidays');h.disconnect(e.from,e.to,e.label,e.kind);h.connect(f.entryId,end.id,'Holidays');
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 delta=compareApproval(p,p.approvals[0]);assert.ok(delta.customer.some(c=>c.name.includes('Public holidays')));
 const html=buildCustomerChanges(p,p.approvals[0]).html;assert.match(html,/Holiday message 1/);assert.match(html,/Call ends/);
});
test('internal-only changes invalidate the requirements baseline without exposing internal data in the customer summary',()=>{
 const p=approve(acceptanceProject('simple')),r=p.requirements;
 r.records.users[0].email='changed-private@example.invalid';r.records.sites[0].notes='SECRET_PRIVATE_SITE';r.telephony.dids[0].purpose='SECRET_DID';r.blf.templates[0].keys[1]={type:'None'};
 const delta=compareApproval(p,p.approvals[0]);assert.equal(delta.customer.length,0);assert.equal(delta.engineering.length,4);assert.equal(approvalStatus(p).state,'changed');
 assert.doesNotMatch(buildCustomerChanges(p,p.approvals[0]).html,/SECRET|changed-private|QA_PRIVATE/);
});
test('layout and collection ordering do not invalidate approval, but changes to membership order and BLF key positions do',()=>{
 const p=approve(acceptanceProject('simple')),r=p.requirements,f=r.callFlows[0];
 f.doc.nodes[0].x+=200;f.doc.nodes[0].y+=80;f.doc.nodes.reverse();f.doc.edges.reverse();r.records.users.reverse();r.records.handsets.reverse();
 assert.equal(approvalStatus(p).state,'approved');
 const queue=f.doc.nodes.find(n=>n.kind==='queues');queue.row.memberIds.reverse();
 assert.equal(approvalStatus(p).state,'changed');assert.equal(compareApproval(p,p.approvals[0]).customer.length,0);
});
test('added and removed entities are distinguished by stable identity, even when names match',()=>{
 const p=approve(acceptanceProject('simple')),r=p.requirements;
 r.records.users.push({...blankRecord('users'),firstName:'QAUser',lastName:'001'});
 const delta=compareApproval(p,p.approvals[0]);assert.ok(delta.customer.some(c=>c.type==='Added'&&c.name==='QAUser 001'));
 const removed=r.records.users.pop();assert.ok(removed);assert.equal(approvalStatus(p).state,'approved');
 const h=r.records.handsets.pop();assert.ok(h);assert.ok(compareApproval(p,p.approvals[0]).engineering.some(c=>c.type==='Removed'&&c.category==='Handsets'));
});
test('reapproval appends a new baseline, historical approval cannot be exported as current builder handoff',()=>{
 let p=approve(acceptanceProject('simple'));const first=structuredClone(p.approvals[0]);
 p.requirements.records.users[0].firstName='Updated';p=revise(p,nextStamp);
 const second=recordApproval(p,details,{now:lastStamp});assert.equal(second.approvals.length,2);assert.equal(approvalStatus(second).state,'approved');
 assert.deepEqual(second.approvals[0],first);assert.ok(compareApproval(second,first).changed);
 assert.throws(()=>approvedRequirements(second,first.id));assert.deepEqual(approvedRequirements(second,second.approvals[1].id),builderProject(p));
});
test('withdrawal records a reason without deleting the approval and prevents approved export until reapproval',()=>{
 const p=approve(acceptanceProject('simple')),first=structuredClone(p.approvals[0]);
 const withdrawn=withdrawApproval(p,{recordedBy:'QA employee',reason:'Customer withdrew approval'},{now:nextStamp});
 assert.equal(approvalStatus(withdrawn).state,'withdrawn');assert.deepEqual(withdrawn.approvals[0].snapshot,first.snapshot);assert.equal(withdrawn.approvals[0].withdrawal.reason,'Customer withdrew approval');
 assert.throws(()=>approvedRequirements(withdrawn,first.id));assert.throws(()=>withdrawApproval(withdrawn,{recordedBy:'QA',reason:'duplicate'},{now:lastStamp}));
 const reapproved=recordApproval(withdrawn,details,{now:lastStamp});assert.equal(approvalStatus(reapproved).state,'approved');assert.equal(reapproved.approvals.length,2);
});
test('invalid/mismatched nested snapshots, timestamps and extra fields fail import',()=>{
 const p=approve(acceptanceProject('simple'));
 for(const change of [a=>a.snapshot.projectId=crypto.randomUUID(),a=>a.snapshot.revision=p.revision,a=>a.snapshot.schemaVersion=20,a=>a.snapshot.handoff.deploymentPermitted=true,a=>a.snapshot.approvals=[],a=>a.recordedAt='2028-01-01T00:00:00.000Z',a=>a.withdrawal={recordedBy:'QA',reason:'Invalid',recordedAt:'2026-01-01T00:00:00.000Z'}]){
  const bad=structuredClone(p);change(bad.approvals[0]);assert.throws(()=>parseProject(JSON.stringify(bad)));
 }
 const duplicate=structuredClone(p);duplicate.approvals.push(duplicate.approvals[0]);assert.throws(()=>parseProject(JSON.stringify(duplicate)));
});
test('failed approval persistence never mutates the existing draft or stored baseline',()=>{
 const p=acceptanceProject('simple'),before=structuredClone(p),next=approve(p);
 assert.throws(()=>persistDraft(next,()=>{throw Error('storage quota')},{dirty:false}),/storage quota/);
 assert.deepEqual(p,before);assert.equal(approvalStatus(p).state,'pending');
});
test('approved JSON preserves the baseline despite unapproved amendments and never authorises deployment',()=>{
 const p=approve(acceptanceProject('simple')),a=p.approvals[0];p.requirements.records.users[0].firstName='Unapproved';
 const exported=approvedRequirements(p,a.id);assert.notEqual(exported.requirements.records.users[0].firstName,'Unapproved');assert.equal(exported.handoff.deploymentPermitted,false);
 assert.equal(exported.schemaVersion,19);assert.equal(Object.hasOwn(exported,'approvals'),false);assert.equal(engineeringReview(parseProject(JSON.stringify(exported))).ready,true);
});
test('customer change HTML escapes user-provided text and excludes evidence',()=>{
 const p=approve(acceptanceProject('simple'));p.requirements.records.users[0].firstName='<script>alert(1)</script>';
 const report=buildCustomerChanges(p,p.approvals[0]);assert.match(report.html,/&lt;script&gt;/);assert.doesNotMatch(report.html,/<script>|QA_PRIVATE_APPROVAL_EMAIL/);
});
test('approval UI wires review, overview, persistence, historical preview and comparison',()=>{
 const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
 assert.match(read('discovery.js'),/renderApprovalOverview\(c,project\)/);
 assert.match(read('discovery.js'),/renderApprovalPanel\(c,project,report/);
 assert.match(read('discovery.js'),/persistProject\(candidate,\{updateStatus:false,current:null,changed:false,message\}\)/);
 assert.match(read('discovery-approval-ui.js'),/buildCustomerChanges\(saved,selected\)/);
 assert.match(read('discovery-approval-ui.js'),/buildHandover\(parseProject\(JSON.stringify\(selected.snapshot\)\),'customer'\)/);
 assert.match(read('discovery-approval-ui.js'),/button\('Customer Approved',/);
 assert.match(read('discovery-approval-ui.js'),/'Customer Approved',details=>commit\(recordApproval\(project,details\)/);
 assert.doesNotMatch(read('discovery-approval-ui.js'),/['"]Record (?:new )?approval['"]/);
});

test('Customer comparison recognizes an implicit End Call as equivalent to an explicitly connected End Call',()=>{
 const p=approve(acceptanceProject('simple')),r=p.requirements,f=r.callFlows[0],h=createDraftHistory(f.doc,f.id),ivr=f.doc.nodes.find(n=>n.kind==='ivrs');
 const edge=h.doc.edges.find(e=>e.from===ivr.id&&e.label==='No input');
 h.disconnect(edge.from,edge.to,edge.label,edge.kind);
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 const delta=compareApproval(p,p.approvals[0]);
 assert.equal(delta.customer.length,0);assert.equal(delta.engineering.length,1);
 assert.equal(approvalStatus(p).state,'changed');
 assert.ok(p.approvals[0].snapshot.requirements.callFlows[0].doc.edges.some(e=>e.from===ivr.id&&e.label==='No input'));
});
