import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport} from '../public/project-model.js';
import {blankRecord,emptyRecords,upsertRecord} from '../public/discovery-records.js';
import {blankTelephony} from '../public/discovery-telephony.js';
import {makeFlow,putFlow,discoveryGraph,configureRingGroup,validRingGroupSettings,validateFlows} from '../public/discovery-flow-model.js';
import {createDraftHistory,defaultRingGroupSettings,outputs} from '../public/live-flow-draft-model.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 let r=emptyRecords();r=upsertRecord(r,'departments',{...blankRecord('departments',id(1)),name:'Reception'});
 r=upsertRecord(r,'users',{...blankRecord('users',id(2)),firstName:'Alex',extension:'101',departmentId:id(1)});
 r=upsertRecord(r,'users',{...blankRecord('users',id(3)),firstName:'Sam',extension:'102',departmentId:id(1)});
 const t=blankTelephony(),f=makeFlow(r,{name:'Reception',kind:'ringGroups'},id(4));
 const data={name:'Reception',number:'200',departmentId:id(1),strategy:'prioritised-hunt',ringSeconds:30,memberIds:[id(2),id(3)]};
 return {r,t,f,data,g:discoveryGraph(r)};
}
test('Ring Group defaults and four stable routing outputs',()=>{
 const {f}=fixture();assert.deepEqual(f.doc.nodes[0].row,defaultRingGroupSettings());
 assert.deepEqual(outputs(f.doc.nodes[0]),['No answer','Out of office','Break time','Holidays']);
 const h=createDraftHistory(f.doc);const n=h.add('ringGroups',300,300);assert.deepEqual(h.doc.nodes.find(x=>x.id===n).row,defaultRingGroupSettings());
});
test('Ring Group configuration references users and department, preserves routes and supports undo',()=>{
 const {r,t,f,data,g}=fixture(),h=createDraftHistory(f.doc),end=h.add('hangup',300,300);h.connect(f.entryId,end,'No answer');
 const before=h.doc,configured=configureRingGroup(before,f.entryId,data,g);h.importDocument(configured);
 assert.deepEqual(configured.edges,before.edges);assert.deepEqual(configured.nodes[0].row.memberIds,[id(2),id(3)]);
 const reordered=configureRingGroup(h.doc,f.entryId,{...data,memberIds:[id(3),id(2)]},g);h.importDocument(reordered);
 const changed=configureRingGroup(h.doc,f.entryId,{...data,strategy:'ring-all',memberIds:[id(3),id(2)]},g);h.importDocument(changed);
 h.undo();assert.deepEqual(h.doc,reordered);h.undo();assert.deepEqual(h.doc,configured);h.redo();h.redo();assert.deepEqual(h.doc,changed);
 const p=createProject(id(9));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=putFlow([],r,t,{...f,doc:h.doc});assert.deepEqual(parseProject(JSON.stringify(p)),p);
});
test('Ring Group invalid references and invalid settings rejected',()=>{
 const {f,data,g}=fixture();
 for(const patch of [{memberIds:[id(2),id(2)]},{memberIds:[id(999)]},{departmentId:id(999)},{strategy:'invalid'},{ringSeconds:0},{ringSeconds:601},{number:'2a'},{name:' '}])assert.throws(()=>configureRingGroup(f.doc,f.entryId,{...data,...patch},g));
});
test('Referenced users and departments cannot disappear from saved Ring Groups',()=>{
 const {r,t,f,data,g}=fixture(),doc=configureRingGroup(f.doc,f.entryId,data,g),flow={...f,doc};
 const noUser=structuredClone(r);noUser.users=noUser.users.filter(u=>u.id!==id(2));assert.ok(validateFlows([flow],noUser,t).some(e=>e.includes('member no longer exists')));
 const noDept=structuredClone(r);noDept.departments=[];assert.ok(validateFlows([flow],noDept,t).some(e=>e.includes('department no longer exists')));
});
test('v9 migration retains legacy Ring Group blocks and all existing routes',()=>{
 const {r,t,f}=fixture(),p=createProject(id(9));f.doc.nodes[0].row={};const h=createDraftHistory(f.doc),end=h.add('hangup',300,300);h.connect(f.entryId,end,'No answer');f.doc=h.doc;
 p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[f];p.schemaVersion=9;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.callFlows,[f]);
});
test('Incomplete Ring Groups can be saved with handoff warnings',()=>{
 const {r,t,f}=fixture(),p=createProject(id(9));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[f];
 assert.deepEqual(validateProject(p),[]);const issues=handoffReport(p).issues;assert.ok(issues.some(s=>s.includes('has no members')));assert.ok(issues.some(s=>s.includes('department not assigned')));assert.ok(!issues.some(s=>s.includes('no-answer destination')));
});
test('Removing membership leaves independently connected destinations intact',()=>{
 const {r,t,f,data,g}=fixture(),h=createDraftHistory(f.doc);
 for(const label of outputs(f.doc.nodes[0])){const end=h.add('hangup',300,300);h.connect(f.entryId,end,label);}
 const configured=configureRingGroup(h.doc,f.entryId,data,g);
 const removed=configureRingGroup(configured,f.entryId,{...data,memberIds:[]},g);
 assert.deepEqual(removed.edges,configured.edges);assert.deepEqual(removed.nodes[0].row.memberIds,[]);
 assert.equal(putFlow([],r,t,{...f,doc:removed}).length,1);
});
test('Strict project validation rejects unknown Ring Group fields',()=>{
 const {r,t,f,data,g}=fixture(),doc=configureRingGroup(f.doc,f.entryId,data,g);
 doc.nodes[0].row.password='not-permitted';
 assert.ok(validateFlows([{...f,doc}],r,t).length);
});
