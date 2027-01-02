import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,validateProject,parseProject,revise,progress,handoffReport,withFindingOverride,withoutFindingOverride,findingKey} from '../public/project-model.js';
const make=()=>createProject('aabbccdd-1234-4123-8123-123456789abc','2026-12-04T02:00:00.000Z');
test('blank project and exact round-trip',()=>{const p=make();assert.deepEqual(validateProject(p),[]);assert.deepEqual(parseProject(JSON.stringify(p)),p)});
test('notes, status and revision persist',()=>{const p=make();p.requirements.customer.name='Example';p.requirements.sections.customer={status:'complete',notes:'Synthetic notes'};const next=revise(p,'2026-12-04T02:01:00.000Z');assert.equal(next.revision,2);assert.equal(progress(next).percent,11);assert.deepEqual(parseProject(JSON.stringify(next)),next)});
test('reject future schema and legacy formats',()=>{const p=make();p.schemaVersion=99;assert.throws(()=>parseProject(JSON.stringify(p)));assert.throws(()=>parseProject('{"extensions":[]}'))});
test('reject malformed and oversized imports',()=>{assert.throws(()=>parseProject('{'));assert.throws(()=>parseProject(' '.repeat(2097153)));assert.throws(()=>parseProject('null'))});
test('reject unknown credential properties',()=>{const p=make();p.requirements.customer.password='test';assert.throws(()=>parseProject(JSON.stringify(p)));const q=make();q.configuration.trunks.push({AuthPassword:'test'});assert.throws(()=>parseProject(JSON.stringify(q)))});
test('reject invalid section status or missing fields',()=>{const p=make();p.requirements.sections.customer.status='approved';assert.throws(()=>parseProject(JSON.stringify(p)));delete p.requirements.sections.users;assert.throws(()=>parseProject(JSON.stringify(p)))});
test('handoff always blocked',()=>{const p=make();const report=handoffReport(p);assert.equal(report.offline.ready,false);assert.equal(report.live.ready,false);p.handoff.deploymentPermitted=true;assert.throws(()=>parseProject(JSON.stringify(p)))});
test('reject invalid revision and timestamp',()=>{const p=make();p.revision=0;assert.throws(()=>parseProject(JSON.stringify(p)));p.revision=1;p.updatedAt='bad';assert.throws(()=>parseProject(JSON.stringify(p)))});

test('customer contact number preserves formatting and ticket reference across save and import',()=>{
 const p=make();
 p.requirements.customer={name:'Example Company',reference:'PRJ-00123',contact:'Site Contact',contactNumber:'+61 8 5550 0100',contactEmail:'site@example.com'};
 const q=parseProject(JSON.stringify(revise(p,'2026-12-04T02:01:00.000Z')));
 assert.deepEqual(q.requirements.customer,p.requirements.customer);
 assert.equal(q.schemaVersion,20);
});
test('v12 customer fields migrate without changing existing details, flows or revision',()=>{
 const p=make();p.schemaVersion=12;delete p.approvals;delete p.requirements.blf;delete p.review;
 p.requirements.customer={name:'Existing Company',reference:'00042',contact:'Existing Contact'};
 const q=parseProject(JSON.stringify(p));
 assert.deepEqual(q.requirements.customer,{...p.requirements.customer,contactNumber:'',contactEmail:''});
 assert.equal(q.schemaVersion,20);assert.equal(q.revision,p.revision);
 assert.deepEqual(q.requirements.callFlows,p.requirements.callFlows);
});
test('v17 legacy schema rejects malformed contact details and unknown customer keys',()=>{
 const p=make();p.requirements.customer.contactNumber=1234;assert.throws(()=>parseProject(JSON.stringify(p)));
 p.requirements.customer.contactNumber='x'.repeat(201);assert.throws(()=>parseProject(JSON.stringify(p)));
 p.requirements.customer.contactNumber='';p.requirements.customer.contactEmail='not-an-email';assert.throws(()=>parseProject(JSON.stringify(p)));
 delete p.requirements.customer.contactNumber;assert.throws(()=>parseProject(JSON.stringify(p)));
});

test('v15 projects migrate to v20 with an empty blocker-override collection',()=>{
 const p=make();p.schemaVersion=15;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactEmail;
 const q=parseProject(JSON.stringify(p));
 assert.equal(q.schemaVersion,20);assert.deepEqual(q.review,{overrides:[]});
 assert.equal(q.projectId,p.projectId);assert.equal(q.revision,p.revision);
});
test('v16 projects migrate to v20 while preserving review data and adding optional contact and mobile fields',()=>{
 const p=make();p.schemaVersion=16;delete p.approvals;delete p.requirements.blf;delete p.requirements.customer.contactEmail;
 p.requirements.records.users.push({id:'00000000-0000-4000-8000-000000000001',firstName:'Alex',lastName:'Example',email:'alex@example.com',extension:'101',siteId:'',departmentId:'',notes:''});
 const q=parseProject(JSON.stringify(p));
 assert.equal(q.schemaVersion,20);assert.equal(q.requirements.customer.contactEmail,'');
 assert.equal(q.requirements.records.users[0].mobile,'');assert.deepEqual(q.review,p.review);
});
test('blocker overrides require a valid finding, reason and timestamp and round-trip in project JSON',()=>{
 const p=make(),finding={severity:'blocker',section:'customer',subject:'Company Name',message:'Not provided.'};
 const next=withFindingOverride(p,finding,'Customer confirmed this is not required.','2026-12-06T01:00:00.000Z');
 assert.equal(next.review.overrides.length,1);
 assert.equal(next.review.overrides[0].findingId,findingKey(finding));
 assert.deepEqual(parseProject(JSON.stringify(next)),next);
 assert.deepEqual(withoutFindingOverride(next,findingKey(finding)).review.overrides,[]);
 assert.throws(()=>withFindingOverride(p,finding,'No.'));
 assert.throws(()=>withFindingOverride(p,{...finding,subject:'Consultation status'},'Accepted by project lead.'));
 const invalid=structuredClone(next);invalid.review.overrides[0].reason='';assert.throws(()=>parseProject(JSON.stringify(invalid)));
 const duplicate=structuredClone(next);duplicate.review.overrides.push(duplicate.review.overrides[0]);assert.throws(()=>parseProject(JSON.stringify(duplicate)));
});

test('import errors identify the wrong export, missing fields and newer schemas without relaxing validation',()=>{
 assert.throws(()=>parseProject(JSON.stringify({nodes:[],edges:[]})),/select a JSON project exported from PBX Discovery/);
 const incomplete=make();delete incomplete.handoff;
 assert.throws(()=>parseProject(JSON.stringify(incomplete)),/missing required fields \(handoff\)/);
 const extra=make();extra.secretToken='private-value';
 assert.throws(()=>parseProject(JSON.stringify(extra)),error=>error.message.includes('1 unexpected top-level field')&&!error.message.includes('secretToken')&&!error.message.includes('private-value'));
 const newer=make();newer.schemaVersion=999;
 assert.throws(()=>parseProject(JSON.stringify(newer)),/newer Discovery schema/);
 assert.deepEqual(parseProject(JSON.stringify(make())).schemaVersion,20);
});
