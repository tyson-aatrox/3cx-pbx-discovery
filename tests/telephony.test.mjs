import test from 'node:test';
import assert from 'node:assert/strict';
import {blankTelephony,blankDid,blankPort,numberKey,validateTelephony,putTelephony,removeTelephony,bulkEditDids,expandNumberRange,parseNumberList,addNumbers} from '../public/discovery-telephony.js';
import {createProject,parseProject,validateProject,handoffReport} from '../public/project-model.js';
import {blankRecord,emptyRecords,upsertRecord,deleteRecord} from '../public/discovery-records.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const fixtures=()=>{
 let r=emptyRecords();r=upsertRecord(r,'sites',{...blankRecord('sites',id(1)),name:'Perth'});r=upsertRecord(r,'sites',{...blankRecord('sites',id(2)),name:'Sydney'});
 r=upsertRecord(r,'departments',{...blankRecord('departments',id(3)),name:'Sales',siteId:id(1)});
 let t=blankTelephony();t=putTelephony(t,r,'dids',{...blankDid(id(4)),number:'08 5550 0100',requirement:'port',siteId:id(1),departmentId:id(3),purpose:'Sales',main:true,outboundCallerId:true});
 t=putTelephony(t,r,'dids',{...blankDid(id(5)),number:'08 5550 0101',requirement:'retain'});
 return {r,t};
};
test('v3 migration preserves complete customer, records, statuses and legacy notes',()=>{
 const p=createProject(id(99));p.schemaVersion=3;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;delete p.requirements.callFlows;delete p.requirements.telephony;const {r}=fixtures();p.requirements.records=r;p.requirements.sections.numbers.notes='Customer to confirm numbers';p.requirements.sections.departments.status='complete';p.revision=7;
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,19);assert.deepEqual(q.requirements.records,r);assert.deepEqual(q.requirements.sections,p.requirements.sections);assert.equal(q.revision,7);assert.equal(q.projectId,p.projectId);assert.deepEqual(q.requirements.telephony,blankTelephony());
});
test('national and international AU numbers compare canonically, national format stored',()=>{
 assert.equal(numberKey('+61 (8) 5550-0100'),'0855500100');assert.equal(numberKey('0061 8 5550 0100'),'0855500100');assert.equal(numberKey('08 5550 0100'),'0855500100');
 assert.equal(numberKey('+61 1300 123 456'),'1300123456');assert.equal(numberKey('1800 123 456'),'1800123456');assert.equal(numberKey('+64 9 555 0100'),'+6495550100');
 for(const value of ['','123','08555','+610855500100','++61855500100','08 5550 0100 ext 3'])assert.throws(()=>numberKey(value));
 const {r,t}=fixtures();assert.equal(t.dids[0].number,'0855500100');
 assert.throws(()=>putTelephony(t,r,'dids',{...blankDid(id(6)),number:'+61 8 5550 0100',requirement:'retain'}),/duplicate/);
});
test('new unallocated requests are distinct, empty existing number rejected',()=>{
 const {r,t}=fixtures();let n=putTelephony(t,r,'dids',{...blankDid(id(6)),requirement:'new',purpose:'New reception'});
 n=putTelephony(n,r,'dids',{...blankDid(id(7)),requirement:'new'});assert.equal(n.dids.length,4);
 assert.throws(()=>putTelephony(t,r,'dids',{...blankDid(id(6)),requirement:'port'}),/unallocated/);
});
test('number ranges preserve leading zeros, accept mixed equivalent formats, cap at 250',()=>{
 assert.deepEqual(expandNumberRange('08 5550 0100','+61855500102'),['0855500100','0855500101','0855500102']);
 assert.throws(()=>expandNumberRange('0855500200','0855500100'));assert.throws(()=>expandNumberRange('0855500000','0855501000'));assert.throws(()=>expandNumberRange('0855500100','1300123456'));
});
test('CSV and pasted lists support BOM and quotes, reject missing or invalid numbers',()=>{
 assert.deepEqual(parseNumberList('\uFEFFName,Phone number\r\n"Sales, Perth","08 5550 0100"\r\nSupport,0855500101'),['08 5550 0100','0855500101']);
 assert.deepEqual(parseNumberList('0855500100\n0855500101'),['0855500100','0855500101']);
 assert.throws(()=>parseNumberList('Name,Phone number\nSales,\nSupport,0855500101'));assert.throws(()=>parseNumberList('Name,Number\n"x,0855500101'));assert.throws(()=>parseNumberList('0855500100,0855500101'));
});
test('batch add is atomic and duplicate detection covers aliases and existing rows',()=>{
 const {r,t}=fixtures();let n=10;const result=addNumbers(t,r,['0855500102','0855500103'],{requirement:'port',siteId:id(1)},()=>id(n++));
 assert.equal(result.dids.length,4);assert.equal(result.dids[2].siteId,id(1));assert.throws(()=>addNumbers(t,r,['0855500102','+61855500100'],{},()=>id(n++)),/duplicate/);assert.equal(t.dids.length,2);
 assert.throws(()=>addNumbers(t,r,['0855500102','+61855500102'],{},()=>id(n++)),/duplicate/);
});
test('site and department references are independent; deletion blocked by project validation',()=>{
 const {r,t}=fixtures();assert.equal(putTelephony(t,r,'dids',{...t.dids[0],siteId:id(2)}).dids[0].siteId,id(2));
 assert.throws(()=>putTelephony(t,r,'dids',{...t.dids[0],departmentId:id(50)}),/does not exist/);
 const p=createProject(id(99));p.requirements.records=deleteRecord(r,'departments',id(3));p.requirements.telephony=t;assert.ok(validateProject(p).some(e=>e.includes('department does not exist')));
});
test('porting groups retain account, schedule and dependencies; only port numbers can be assigned once',()=>{
 const {r,t}=fixtures();const group={...blankPort(id(6)),name:'Group A',provider:'Example carrier',accountNumber:'SYNTHETIC-001',accountHolder:'Example company',serviceAddress:'Synthetic address',preferredDate:'2027-01-15',method:'staged',dependencies:'Check fax and internet',didIds:[id(4)]};
 const result=putTelephony(t,r,'ports',group);assert.deepEqual(result.ports[0],group);
 assert.throws(()=>putTelephony(result,r,'ports',{...blankPort(id(7)),name:'Group B',didIds:[id(4)]}),/already assigned/);
 assert.throws(()=>putTelephony(result,r,'ports',{...group,didIds:[id(5)]}),/marked Port/);
 assert.throws(()=>putTelephony(result,r,'ports',{...group,didIds:[id(4),id(4)]}),/already assigned/);
 assert.throws(()=>putTelephony(result,r,'ports',{...group,preferredDate:'2027-02-30'}),/invalid details/);
 assert.throws(()=>removeTelephony(result,r,'dids',[id(4)]),/marked Port/);
 assert.throws(()=>putTelephony(result,r,'dids',{...t.dids[0],requirement:'retain'}),/marked Port/);
 const cleared=removeTelephony(result,r,'ports',[id(6)]);assert.equal(cleared.dids.length,2);assert.equal(removeTelephony(cleared,r,'dids',[id(4)]).dids.length,1);
});
test('empty porting group is allowed while gathering info and assigned group may be edited',()=>{
 const {r,t}=fixtures();let result=putTelephony(t,r,'ports',{...blankPort(id(6)),name:'Awaiting info'});
 result=putTelephony(result,r,'ports',{...result.ports[0],didIds:[id(4)]});assert.equal(result.ports[0].didIds.length,1);
 result=putTelephony(result,r,'ports',{...result.ports[0],didIds:[]});assert.equal(result.ports[0].didIds.length,0);
});
test('strict schema roundtrip, no SIP trunks or provisioning credentials and no live deployment',()=>{
 const {r,t}=fixtures();const p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 assert.deepEqual(parseProject(JSON.stringify(p)),p);assert.equal(handoffReport(p).offline.ready,false);assert.equal(handoffReport(p).live.ready,false);
 p.requirements.telephony.dids[0].password='secret';assert.throws(()=>parseProject(JSON.stringify(p)));
 delete p.requirements.telephony.dids[0].password;p.requirements.telephony.trunks=[];assert.throws(()=>parseProject(JSON.stringify(p)));
});

test('bulk edit atomically updates selected department, site and requirement while preserving other fields',()=>{
 const {r,t}=fixtures(),result=bulkEditDids(t,r,[id(4),id(5)],{departmentId:id(3),requirement:'retain'});
 assert.equal(result.dids.find(d=>d.id===id(4)).departmentId,id(3));
 assert.equal(result.dids.find(d=>d.id===id(4)).siteId,id(1));
 assert.equal(result.dids.find(d=>d.id===id(5)).siteId,'');
 assert.equal(result.dids.find(d=>d.id===id(4)).requirement,'retain');
 assert.equal(result.dids.find(d=>d.id===id(4)).main,true);
 assert.equal(result.dids.find(d=>d.id===id(4)).outboundCallerId,true);
 assert.equal(result.dids.find(d=>d.id===id(4)).purpose,'Sales');
 assert.equal(result.dids.find(d=>d.id===id(5)).requirement,'retain');
 assert.equal(t.dids.find(d=>d.id===id(4)).requirement,'port');
});
test('bulk edit can assign selected DIDs to an existing port and moves them from prior ports',()=>{
 const {r,t}=fixtures(),second=addNumbers(t,r,['0855500102'],{requirement:'port'},()=>id(6));
 const portA=putTelephony(second,r,'ports',{...blankPort(id(7)),name:'Port A',type:'cat-a',didIds:[id(4)]});
 const withB=putTelephony(portA,r,'ports',{...blankPort(id(8)),name:'Port B',type:'cat-c',didIds:[]});
 const result=bulkEditDids(withB,r,[id(4),id(5),id(6)],{requirement:'port',portId:id(8)});
 assert.deepEqual(result.ports.find(p=>p.id===id(7)).didIds,[]);
 assert.deepEqual(result.ports.find(p=>p.id===id(8)).didIds,[id(4),id(5),id(6)]);
 assert.ok(result.dids.filter(d=>[id(4),id(5),id(6)].includes(d.id)).every(d=>d.requirement==='port'));
});
test('bulk edit with Port and blank port selector leaves selected numbers unassigned',()=>{
 const {r,t}=fixtures(),withPort=putTelephony(t,r,'ports',{...blankPort(id(6)),name:'Existing port',didIds:[id(4)]});
 const result=bulkEditDids(withPort,r,[id(4),id(5)],{requirement:'port',portId:''});
 assert.deepEqual(result.ports[0].didIds,[]);
 assert.ok(result.dids.every(d=>d.requirement==='port'));
});
test('bulk edit to Retain, New or Not specified removes old port assignments',()=>{
 const {r,t}=fixtures(),withPort=putTelephony(t,r,'ports',{...blankPort(id(6)),name:'Existing port',didIds:[id(4)]});
 for(const requirement of ['retain','new','unknown']){
  const result=bulkEditDids(withPort,r,[id(4)],{requirement});
  assert.deepEqual(result.ports[0].didIds,[]);
  assert.equal(result.dids.find(d=>d.id===id(4)).requirement,requirement);
 }
});
test('bulk edit with no-change fields preserves existing assignments and supports department-only changes',()=>{
 const {r,t}=fixtures(),withPort=putTelephony(t,r,'ports',{...blankPort(id(6)),name:'Existing port',didIds:[id(4)]});
 const result=bulkEditDids(withPort,r,[id(4)],{departmentId:''});
 assert.equal(result.dids.find(d=>d.id===id(4)).departmentId,'');
 assert.deepEqual(result.ports[0].didIds,[id(4)]);
 assert.equal(result.dids.find(d=>d.id===id(4)).requirement,'port');
});
test('bulk edit validates selection, target port and unallocated new number restrictions atomically',()=>{
 const {r,t}=fixtures(),unallocated=putTelephony(t,r,'dids',{...blankDid(id(6)),requirement:'new'});
 assert.throws(()=>bulkEditDids(t,r,[],{requirement:'port'}),/Select one or more/);
 assert.throws(()=>bulkEditDids(t,r,[id(4),id(4)],{requirement:'port'}),/Select one or more/);
 assert.throws(()=>bulkEditDids(t,r,[id(4)],{requirement:'port',portId:id(99)}),/existing port/);
 assert.throws(()=>bulkEditDids(unallocated,r,[id(6)],{requirement:'port'}),/Add a number first/);
 assert.deepEqual(unallocated.dids.find(d=>d.id===id(6)).requirement,'new');
});
