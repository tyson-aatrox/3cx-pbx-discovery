import test from 'node:test';
import assert from 'node:assert/strict';
import {blankRecord,emptyRecords,upsertRecord,addHandsets,bulkDeleteUsers,copySitesToDepartments,importUsersCsv,updateUsers,parseCsv} from '../public/discovery-records.js';
import {blankHours,validateHours} from '../public/discovery-hours.js';
import {createProject,parseProject} from '../public/project-model.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('v2 migration preserves departments, users, notes and grouped handsets; hours unknown',()=>{let p=createProject(id(1));p.schemaVersion=2;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;delete p.requirements.callFlows;delete p.requirements.telephony;const dept=blankRecord('departments',id(2));delete dept.officeHours;dept.name='Sales';p.requirements.records.departments.push(dept);p.requirements.records.handsets.push({...blankRecord('handsets',id(3)),make:'Yealink',model:'T54W',quantity:5});p.requirements.sections.hours.notes='Old hours note';const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.records.departments[0].officeHours,blankHours());assert.equal(q.requirements.records.handsets[0].quantity,5);assert.equal(q.requirements.sections.hours.notes,'Old hours note')});
test('five handsets are created as independent records with an assigned user for each',()=>{let r=emptyRecords();for(let n=1;n<=5;n++)r=upsertRecord(r,'users',{...blankRecord('users',id(n)),firstName:'User '+n});let n=10;const userIds=r.users.map(u=>u.id);const s=addHandsets(r,{...blankRecord('handsets',id(99)),make:'Yealink',model:'T54W'},5,()=>id(n++),userIds);assert.equal(s.handsets.length,5);assert.equal(new Set(s.handsets.map(x=>x.id)).size,5);assert.ok(s.handsets.every(x=>x.quantity===1&&userIds.includes(x.userId)));assert.equal(r.handsets.length,0);assert.throws(()=>addHandsets(r,{...blankRecord('handsets',id(99)),make:'Yealink',model:'T54W'},5,()=>id(n++)),/Select an assigned user/)});
test('CSV quoted fields BOM reordered optional columns and atomic validation',()=>{const r=emptyRecords();let n=1;const s=importUsersCsv(r,'\uFEFFLast name,First name,Extension\r\n"Doe, Jr",Alex,101\r\nDoe,Sam,102',{},()=>id(n++));assert.equal(s.users[0].lastName,'Doe, Jr');assert.equal(s.users.length,2);assert.throws(()=>importUsersCsv(s,'First name,Last name,Extension\nA,B,101',{},()=>id(n++)),/duplicate/);assert.throws(()=>parseCsv('First name,Last name\n"A,B'));assert.equal(s.users.length,2)});
test('legacy unknown hours and new default schedule; valid per department break range',()=>{const a=blankHours();assert.deepEqual(validateHours(a),[]);a.timezone='Australia/Perth';a.days.monday={status:'open',OfficeStart:'09:00',OfficeEnd:'17:00',BreakStart:'12:00',BreakEnd:'13:00'};assert.deepEqual(validateHours(a),[]);let r=upsertRecord(emptyRecords(),'departments',{...blankRecord('departments',id(1)),name:'Sales',officeHours:a});r=upsertRecord(r,'departments',{...blankRecord('departments',id(2)),name:'Support'});assert.equal(r.departments[1].officeHours.days.monday.status,'open');a.days.monday.BreakEnd='18:00';assert.ok(validateHours(a).length);assert.equal(r.departments[0].officeHours.days.monday.BreakEnd,'13:00')});
test('closed and unknown day reject nonempty times; invalid timezone rejected',()=>{const h=blankHours();h.days.monday.OfficeStart='09:00';h.timezone='Invalid/Zone';assert.equal(validateHours(h).length,2)});
test('bulk user updates atomic and preserve identities',()=>{let r=emptyRecords();r=upsertRecord(r,'users',{...blankRecord('users',id(1)),firstName:'A',extension:'101'});r=upsertRecord(r,'users',{...blankRecord('users',id(2)),firstName:'B',extension:'102'});const s=updateUsers(r,[{...r.users[0],firstName:'C'}]);assert.equal(s.users[0].firstName,'C');assert.equal(r.users[0].firstName,'A');assert.throws(()=>updateUsers(r,[{...r.users[0],extension:'102'}]),/duplicate/)});

test('Copy from Sites creates only missing site-linked departments with matching names',()=>{
 let r=emptyRecords();
 r=upsertRecord(r,'sites',{...blankRecord('sites',id(1)),name:'Perth'});
 r=upsertRecord(r,'sites',{...blankRecord('sites',id(2)),name:'Sydney'});
 r=upsertRecord(r,'departments',{...blankRecord('departments',id(3)),name:'Sales',siteId:id(1)});
 let n=10;const result=copySitesToDepartments(r,()=>id(n++));
 assert.equal(result.created,2);assert.equal(result.records.departments.length,3);
 assert.equal(result.records.departments[1].name,'Perth');assert.equal(result.records.departments[1].siteId,id(1));
 assert.equal(result.records.departments[2].name,'Sydney');assert.equal(result.records.departments[2].siteId,id(2));
 assert.equal(copySitesToDepartments(result.records).created,0);assert.equal(r.departments.length,1);
});
test('Bulk delete users removes selected users atomically and protects handset assignments',()=>{
 let r=emptyRecords();
 for(let n=1;n<=3;n++)r=upsertRecord(r,'users',{...blankRecord('users',id(n)),firstName:'User '+n});
 const result=bulkDeleteUsers(r,[id(1),id(3)]);
 assert.deepEqual(result.users.map(u=>u.id),[id(2)]);assert.equal(r.users.length,3);
 r=upsertRecord(r,'handsets',{...blankRecord('handsets',id(4)),make:'Yealink',model:'T54W',userId:id(1)});
 assert.throws(()=>bulkDeleteUsers(r,[id(1)]),/selected users record does not exist/);
 assert.equal(r.users.length,3);
});
test('A new handset cannot be added or edited without an assigned user',()=>{
 const r=emptyRecords(),user={...blankRecord('users',id(1)),firstName:'Alex'};
 const withUser=upsertRecord(r,'users',user);
 assert.throws(()=>upsertRecord(withUser,'handsets',{...blankRecord('handsets',id(2)),make:'Yealink',model:'T54W'}),/assigned user is required/);
 const saved=upsertRecord(withUser,'handsets',{...blankRecord('handsets',id(2)),make:'Yealink',model:'T54W',userId:id(1)});
 assert.equal(saved.handsets[0].userId,id(1));
 assert.throws(()=>upsertRecord(saved,'handsets',{...saved.handsets[0],userId:''}),/assigned user is required/);
});
