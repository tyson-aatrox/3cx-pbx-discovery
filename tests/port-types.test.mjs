import test from 'node:test';
import assert from 'node:assert/strict';
import {blankTelephony,blankDid,blankPort,numberKey,putTelephony,addNumbers,expandNumberRange,parseNumberList,PORT_TYPES,PORT_TYPE_LABELS,validateTelephony} from '../public/discovery-telephony.js';
import {createProject,parseProject} from '../public/project-model.js';
import {emptyRecords} from '../public/discovery-records.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('Australian bare E164, plus E164 and national numbers normalise identically',()=>{
 for(const n of ['61855500100','+61855500100','0061855500100','08 5550 0100','61 8 5550 0100'])assert.equal(numberKey(n),'0855500100');
 assert.equal(numberKey('61412345678'),'0412345678');
 assert.equal(numberKey('611300123456'),'1300123456');
 assert.equal(numberKey('+611800123456'),'1800123456');
 assert.equal(numberKey('+6495550100'),'+6495550100');
 assert.throws(()=>numberKey('610855500100'));
});
test('single add, edit, pasted list, CSV and range store canonical values',()=>{
 const r=emptyRecords();let t=putTelephony(blankTelephony(),r,'dids',{...blankDid(id(1)),number:'61855500100',requirement:'port'});
 assert.equal(t.dids[0].number,'0855500100');
 t=putTelephony(t,r,'dids',{...t.dids[0],number:'+61855500101'});assert.equal(t.dids[0].number,'0855500101');
 let n=2;t=addNumbers(t,r,parseNumberList('Phone number\n61855500102\n+61855500103'),{},()=>id(n++));assert.deepEqual(t.dids.map(d=>d.number),['0855500101','0855500102','0855500103']);
 assert.deepEqual(expandNumberRange('61855500104','+61855500106'),['0855500104','0855500105','0855500106']);
 assert.throws(()=>addNumbers(t,r,['61855500101'],{},()=>id(n++)),/duplicate/);
});
test('all five specified port types persist; invalid types rejected',()=>{
 const r=emptyRecords();let t=blankTelephony(),n=1;
 for(const type of PORT_TYPES)t=putTelephony(t,r,'ports',{...blankPort(id(n++)),name:PORT_TYPE_LABELS[type],type});
 assert.equal(t.ports.length,6);assert.deepEqual(t.ports.map(p=>p.type),PORT_TYPES);
 assert.throws(()=>putTelephony(t,r,'ports',{...blankPort(id(n++)),name:'Invalid',type:'cat-b'}),/invalid/);
 const p=createProject(id(99));p.requirements.telephony=t;assert.deepEqual(parseProject(JSON.stringify(p)),p);
});
test('v4 migration preserves port information, IDs, selected numbers and legacy fields without inferring a port type',()=>{
 const p=createProject(id(99));p.schemaVersion=4;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;delete p.requirements.callFlows;const did={...blankDid(id(1)),number:'+61 8 5550 0100',requirement:'port',purpose:'Historical purpose'};
 const port={...blankPort(id(2)),name:'Existing port',provider:'Example provider',accountNumber:'EXAMPLE',didIds:[did.id],method:'staged'};delete port.type;
 p.requirements.telephony={dids:[did],portingGroups:[port]};p.revision=8;p.requirements.sections.numbers.status='complete';
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.equal(q.revision,8);assert.equal(q.requirements.sections.numbers.status,'complete');
 assert.deepEqual(q.requirements.telephony.ports,[{...port,type:'unknown'}]);assert.deepEqual(q.requirements.telephony.dids,[{...did,number:'0855500100'}]);assert.ok(!Object.hasOwn(q.requirements.telephony,'portingGroups'));
});
test('new schema rejects unnormalised stored number and missing port type',()=>{
 const r=emptyRecords(),t=blankTelephony();t.dids.push({...blankDid(id(1)),number:'61855500100'});assert.ok(validateTelephony(t,r).some(e=>e.includes('canonical')));
 t.dids=[];const port={...blankPort(id(2)),name:'Missing type'};delete port.type;t.ports.push(port);assert.ok(validateTelephony(t,r).length);
});
