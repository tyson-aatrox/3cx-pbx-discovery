import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport} from '../public/project-model.js';
import {blankRecord,emptyRecords,upsertRecord} from '../public/discovery-records.js';
import {blankTelephony} from '../public/discovery-telephony.js';
import {makeFlow,putFlow,discoveryGraph,configureUser,userReference,refreshReferences,validateFlows} from '../public/discovery-flow-model.js';
import {createDraftHistory,outputs} from '../public/live-flow-draft-model.js';
import {validateComponents} from '../public/live-flow-component-model.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 let r=emptyRecords();
 r=upsertRecord(r,'users',{...blankRecord('users',id(1)),firstName:'Alex',lastName:'Smith',extension:'101'});
 r=upsertRecord(r,'users',{...blankRecord('users',id(2)),firstName:'Sam',extension:'102'});
 const t=blankTelephony(),g=discoveryGraph(r),f=makeFlow(r,{name:'Reception',kind:'departments'},id(3));
 const h=createDraftHistory(f.doc),user=h.add('users',300,300);h.connect(f.entryId,user,'Office hours');
 return {r,t,g,f,h,user};
}
test('Linking and relinking user preserves node identity, canvas routes and source records',()=>{
 const {g,h,user,r}=fixture(),before=h.doc,records=structuredClone(r);
 const a=configureUser(before,user,id(1),'Ignored','999',g),n=a.nodes.find(x=>x.id===user);
 assert.equal(n.label,'Alex Smith');assert.equal(n.number,'101');assert.equal(userReference(n),id(1));
 assert.deepEqual(a.edges,before.edges);assert.deepEqual(r,records);assert.deepEqual(outputs(n),[]);
 h.importDocument(a);const b=configureUser(h.doc,user,id(2),'','',g);h.importDocument(b);
 assert.equal(b.nodes.find(x=>x.id===user).number,'102');assert.deepEqual(b.edges,before.edges);
 h.undo();assert.deepEqual(h.doc,a);h.redo();assert.deepEqual(h.doc,b);
});
test('Linked user uses record identity for duplicate extensions and refreshes renamed users',()=>{
 const {g,h,user,r,t,f}=fixture(),a=configureUser(h.doc,user,id(1),'','',g);
 assert.doesNotThrow(()=>validateComponents(a,g,new Map(),f.id));
 const updated=upsertRecord(r,'users',{...r.users[0],firstName:'Updated',extension:'103'});
 const refreshed=refreshReferences(a,discoveryGraph(updated));
 assert.equal(refreshed.nodes.find(n=>n.id===user).label,'Updated Smith');
 assert.equal(refreshed.nodes.find(n=>n.id===user).number,'103');
 assert.deepEqual(refreshed.edges,a.edges);
 assert.deepEqual(validateFlows([{...f,doc:a}],updated,t),[]);
});
test('Missing and duplicate user links rejected; placeholders cannot claim existing extension',()=>{
 const {g,h,user,f,r,t}=fixture(),a=configureUser(h.doc,user,id(1),'','',g);
 assert.throws(()=>configureUser(h.doc,user,id(999),'','',g));
 h.importDocument(a);const another=h.add('users',600,300);
 assert.throws(()=>configureUser(h.doc,another,id(1),'','',g),/already linked/);
 const conflict=configureUser(h.doc,another,'','Placeholder','101',g);
 assert.throws(()=>validateComponents(conflict,g,new Map(),f.id),/already belongs/);
 const missing=structuredClone(r);missing.users.shift();
 assert.ok(validateFlows([{...f,doc:a}],missing,t).some(e=>e.includes('linked user no longer exists')));
});
test('Same user can receive calls in multiple flows without duplicate extension identities',()=>{
 const {g,r,t,f,h,user}=fixture();
 const first=configureUser(h.doc,user,id(1),'','',g);
 const b=makeFlow(r,{name:'Other',kind:'departments'},id(4)),second=createDraftHistory(b.doc),other=second.add('users',400,300);
 second.connect(b.entryId,other,'Office hours');
 const next=configureUser(second.doc,other,id(1),'','',g);
 assert.equal(putFlow([{...f,doc:first}],r,t,{...b,doc:next}).length,2);
});
test('Linked and imported representations cannot duplicate a user on one canvas or share an entry across flows',()=>{
 const {g,r,t,f,h,user}=fixture(),linked=configureUser(h.doc,user,id(1),'','',g);
 const direct=makeFlow(r,{name:'Direct',existingId:'user:'+id(1)},id(4));
 const duplicate=structuredClone(linked);duplicate.nodes.push(direct.doc.nodes[0]);
 assert.throws(()=>validateComponents(duplicate,g,new Map(),f.id),/already linked/);
 const entry={...f,entryId:user,doc:linked};
 assert.ok(validateFlows([entry,direct],r,t).some(e=>e.includes('entry object already used')));
});
test('Unlinked user placeholders remain saveable with handoff warnings; v13 migration preserves contact number',()=>{
 const {r,t,f,h,user,g}=fixture(),p=createProject(id(99));
 p.requirements.customer.contactNumber='+61 8 5550 0100';p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[{...f,doc:h.doc}];
 p.schemaVersion=13;delete p.approvals;delete p.requirements.blf;delete p.review;
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements,{...p.requirements,blf:{templates:[],assignments:[]}});
 assert.ok(handoffReport(q).issues.some(e=>e.includes('user not linked')));
 q.requirements.callFlows[0].doc=configureUser(h.doc,user,id(1),'','',g);
 assert.deepEqual(validateProject(q),[]);assert.deepEqual(parseProject(JSON.stringify(q)),q);
});
