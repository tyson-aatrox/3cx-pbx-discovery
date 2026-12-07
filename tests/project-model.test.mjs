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
 p.requirements.customer={name:'Example Company',reference:'PRJ-00123',contact:'Site Contact',contactNumber:'+61 8 5550 0100'};
 const q=parseProject(JSON.stringify(revise(p,'2026-12-04T02:01:00.000Z')));
 assert.deepEqual(q.requirements.customer,p.requirements.customer);
 assert.equal(q.schemaVersion,16);
});
test('v12 customer fields migrate without changing existing details, flows or revision',()=>{
 const p=make();p.schemaVersion=12;delete p.review;
 p.requirements.customer={name:'Existing Company',reference:'00042',contact:'Existing Contact'};
 const q=parseProject(JSON.stringify(p));
 assert.deepEqual(q.requirements.customer,{...p.requirements.customer,contactNumber:''});
 assert.equal(q.schemaVersion,16);assert.equal(q.revision,p.revision);
 assert.deepEqual(q.requirements.callFlows,p.requirements.callFlows);
});
test('v13 rejects malformed contact number and unknown customer keys',()=>{
 const p=make();p.requirements.customer.contactNumber=1234;assert.throws(()=>parseProject(JSON.stringify(p)));
 p.requirements.customer.contactNumber='x'.repeat(201);assert.throws(()=>parseProject(JSON.stringify(p)));
 delete p.requirements.customer.contactNumber;assert.throws(()=>parseProject(JSON.stringify(p)));
});

test('v15 projects migrate to v16 with an empty blocker-override collection',()=>{
 const p=make();p.schemaVersion=15;delete p.review;
 const q=parseProject(JSON.stringify(p));
 assert.equal(q.schemaVersion,16);assert.deepEqual(q.review,{overrides:[]});
 assert.equal(q.projectId,p.projectId);assert.equal(q.revision,p.revision);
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
