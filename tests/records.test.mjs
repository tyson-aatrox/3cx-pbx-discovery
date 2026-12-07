import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport} from '../public/project-model.js';
import {blankRecord,emptyRecords,upsertRecord,deleteRecord,bulkUsers,validateRecords} from '../public/discovery-records.js';
const make=()=>createProject('aabbccdd-1234-4123-8123-123456789abc','2026-12-04T02:00:00.000Z');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(type,n,fields)=>({...blankRecord(type,id(n)),...fields});
function fixture(){
 let r=emptyRecords();
 r=upsertRecord(r,'sites',row('sites',1,{name:'Perth'}));
 r=upsertRecord(r,'sites',row('sites',2,{name:'Sydney'}));
 r=upsertRecord(r,'departments',row('departments',3,{name:'Sales',siteId:id(1)}));
 r=upsertRecord(r,'users',row('users',4,{firstName:'Alex',lastName:'Example',extension:'101',departmentId:id(3)}));
 r=upsertRecord(r,'handsets',row('handsets',5,{make:'Yealink',model:'T54W',userId:id(4),siteId:id(1)}));return r;
}
test('version 1 drafts migrate without losing notes, identity or revision',()=>{const p=make();p.schemaVersion=1;delete p.review;delete p.requirements.customer.contactNumber;delete p.requirements.callFlows;delete p.requirements.telephony;delete p.requirements.records;p.revision=7;p.requirements.sections.sites.notes='Old notes';p.requirements.sections.sites.status='complete';const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,16);assert.equal(q.projectId,p.projectId);assert.equal(q.revision,7);assert.deepEqual(q.requirements.sections,p.requirements.sections);assert.deepEqual(q.requirements.records,emptyRecords())});
test('reject invalid old draft and future version',()=>{const p=make();p.schemaVersion=1;delete p.review;delete p.requirements.customer.contactNumber;delete p.requirements.callFlows;delete p.requirements.telephony;delete p.requirements.records;p.handoff.deploymentPermitted=true;assert.throws(()=>parseProject(JSON.stringify(p)));p.schemaVersion=99;assert.throws(()=>parseProject(JSON.stringify(p)))});
test('all structured entities survive round trip without becoming config',()=>{const p=make();p.requirements.records=fixture();const q=parseProject(JSON.stringify(p));assert.deepEqual(q,p);assert.equal(handoffReport(q).live.ready,false);assert.ok(Object.values(q.configuration).every(v=>v.length===0))});
test('record edits preserve identity, original data and relationships',()=>{const r=fixture(),s=upsertRecord(r,'sites',{...r.sites[0],name:'Perth HQ'});assert.equal(s.sites[0].id,r.sites[0].id);assert.equal(r.sites[0].name,'Perth');assert.equal(s.departments[0].siteId,id(1))});
test('required names and duplicate extensions rejected',()=>{const r=fixture();assert.throws(()=>upsertRecord(r,'sites',row('sites',7,{})));assert.throws(()=>upsertRecord(r,'users',row('users',7,{firstName:'Second',extension:'101'})),/duplicate extension/);assert.throws(()=>upsertRecord(r,'users',row('users',7,{firstName:'Second',email:'bad'})),/invalid email/)});
test('invalid references, conflicting sites and dangling deletes rejected',()=>{const r=fixture();assert.throws(()=>upsertRecord(r,'users',row('users',7,{firstName:'Second',siteId:id(2),departmentId:id(3)})),/conflicts/);assert.throws(()=>upsertRecord(r,'departments',row('departments',7,{name:'Missing',siteId:id(99)})),/does not exist/);for(const [type,n] of [['sites',1],['departments',3],['users',4]])assert.throws(()=>deleteRecord(r,type,id(n)));assert.equal(deleteRecord(r,'handsets',id(5)).handsets.length,0)});
test('bulk users atomic, optional email and extension, same default department',()=>{const r=fixture();let n=10;const s=bulkUsers(r,'Amy\tExample\tamy@example.invalid\t102\nSam\tExample',{departmentId:id(3)},()=>id(n++));assert.equal(s.users.length,3);assert.equal(s.users[2].extension,'');assert.equal(s.users[2].departmentId,id(3));assert.throws(()=>bulkUsers(r,'A\tB\t\t103\nC\tD\t\t101',{},()=>id(n++)),/duplicate extension/);assert.equal(r.users.length,1)});
test('handsets are assigned individually and legacy site values do not affect handset allocation',()=>{const r=fixture();assert.throws(()=>upsertRecord(r,'handsets',row('handsets',7,{make:'TBD',model:'TBD',quantity:1})),/assigned user is required/);const s=upsertRecord(r,'handsets',{...r.handsets[0],siteId:id(99)});assert.equal(s.handsets[0].siteId,id(99));assert.throws(()=>upsertRecord(r,'handsets',{...r.handsets[0],quantity:2}),/quantity must be 1/);assert.throws(()=>upsertRecord(r,'handsets',{...r.handsets[0],quantity:0}))});
test('unknown fields including credentials and duplicated IDs rejected',()=>{const r=fixture();assert.throws(()=>upsertRecord(r,'users',{...r.users[0],AuthPassword:'secret'}));assert.throws(()=>upsertRecord(r,'sites',row('sites',4,{name:'duplicate id'})),/duplicate record ID/)});
test('byte limit enforced for multibyte data',()=>{assert.throws(()=>parseProject('é'.repeat(1100000)),/maximum/)});
