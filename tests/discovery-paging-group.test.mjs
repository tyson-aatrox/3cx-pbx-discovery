import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport} from '../public/project-model.js';
import {blankRecord,emptyRecords,upsertRecord} from '../public/discovery-records.js';
import {blankTelephony} from '../public/discovery-telephony.js';
import {makeFlow,putFlow,discoveryGraph,configureRingGroup,validRingGroupSettings,validateFlows} from '../public/discovery-flow-model.js';
import {createDraftHistory,defaultRingGroupSettings,outputs} from '../public/live-flow-draft-model.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 let r=emptyRecords();r=upsertRecord(r,'departments',{...blankRecord('departments',id(1)),name:'Warehouse'});
 r=upsertRecord(r,'users',{...blankRecord('users',id(2)),firstName:'Alex',extension:'101',departmentId:id(1)});
 r=upsertRecord(r,'users',{...blankRecord('users',id(3)),firstName:'Sam',extension:'102',departmentId:id(1)});
 const t=blankTelephony(),f=makeFlow(r,{name:'Warehouse',kind:'pagingGroups'},id(4));
 const data={name:'Warehouse paging',number:'250',departmentId:id(1),strategy:'paging',ringSeconds:20,memberIds:[id(2),id(3)]};
 return {r,t,f,data,g:discoveryGraph(r)};
}
test('Paging uses shared Ring Group defaults except fixed strategy',()=>{
 const {f}=fixture();
 assert.deepEqual(f.doc.nodes[0].row,{...defaultRingGroupSettings(),strategy:'paging'});
 const h=createDraftHistory(f.doc),added=h.add('pagingGroups',300,300);
 assert.deepEqual(h.doc.nodes.find(n=>n.id===added).row,defaultRingGroupSettings('pagingGroups'));
 assert.deepEqual(outputs(f.doc.nodes[0]),['No answer','Out of office','Break time','Holidays']);
});
test('Paging uses existing references, preserves routes and supports undo/redo',()=>{
 const {r,t,f,data,g}=fixture(),h=createDraftHistory(f.doc);
 for(const label of outputs(f.doc.nodes[0])){const end=h.add('hangup',300,300);h.connect(f.entryId,end,label);}
 const before=h.doc,after=configureRingGroup(before,f.entryId,data,g);h.importDocument(after);
 assert.deepEqual(after.edges,before.edges);assert.deepEqual(after.nodes[0].row.memberIds,data.memberIds);
 h.undo();assert.deepEqual(h.doc,before);h.redo();assert.deepEqual(h.doc,after);
 const p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=putFlow([],r,t,{...f,doc:h.doc});
 assert.deepEqual(parseProject(JSON.stringify(p)),p);
});
test('Paging rejects alternate strategies, duplicates and unknown references',()=>{
 const {f,data,g}=fixture();
 for(const patch of [{strategy:'ring-all'},{strategy:'prioritised-hunt'},{strategy:'paging-multicast'},{memberIds:[id(2),id(2)]},{memberIds:[id(999)]},{departmentId:id(999)},{ringSeconds:0}])assert.throws(()=>configureRingGroup(f.doc,f.entryId,{...data,...patch},g));
 assert.equal(validRingGroupSettings(defaultRingGroupSettings('pagingGroups')),false);
 assert.equal(validRingGroupSettings(defaultRingGroupSettings(),'pagingGroups'),false);
});
test('Paging membership references remain strictly validated on project load',()=>{
 const {r,t,f,data,g}=fixture(),doc=configureRingGroup(f.doc,f.entryId,data,g),flow={...f,doc};
 const noUser=structuredClone(r);noUser.users=noUser.users.filter(u=>u.id!==id(2));
 assert.ok(validateFlows([flow],noUser,t).some(s=>s.includes('Paging Group member no longer exists')));
 const noDept=structuredClone(r);noDept.departments=[];
 assert.ok(validateFlows([flow],noDept,t).some(s=>s.includes('Paging Group department no longer exists')));
 const invalid=structuredClone(flow);invalid.doc.nodes[0].row.strategy='ring-all';assert.ok(validateFlows([invalid],r,t).length);
});
test('v11 legacy paging placeholder migrates unchanged and can be configured',()=>{
 const {r,t,f,data,g}=fixture(),p=createProject(id(99));f.doc.nodes[0].row={};
 p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[f];p.schemaVersion=11;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.callFlows,[f]);
 q.requirements.callFlows[0].doc=configureRingGroup(f.doc,f.entryId,data,g);assert.deepEqual(validateProject(q),[]);
});
test('Paging review flags missing members and department, not mandatory no-answer routing',()=>{
 const {r,t,f}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[f];
 const issues=handoffReport(p).issues;
 assert.ok(issues.some(s=>s.includes('Paging Group has no members')));
 assert.ok(issues.some(s=>s.includes('Paging Group department not assigned')));
 assert.ok(!issues.some(s=>s.includes('no-answer destination not assigned')));
});
