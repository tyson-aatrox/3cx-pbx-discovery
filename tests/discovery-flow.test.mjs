import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport} from '../public/project-model.js';
import {blankRecord,emptyRecords,upsertRecord,deleteRecord} from '../public/discovery-records.js';
import {blankTelephony,blankDid,putTelephony,removeTelephony} from '../public/discovery-telephony.js';
import {makeFlow,putFlow,discoveryGraph,refreshReferences,flowMap,validateFlows,configureDigitalReceptionist} from '../public/discovery-flow-model.js';
import {createDraftHistory,connectionOptions,freeOutputs,draftBounds,outputs} from '../public/live-flow-draft-model.js';
import {componentLibrary,importBranch} from '../public/live-flow-component-model.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 let r=emptyRecords();r=upsertRecord(r,'departments',{...blankRecord('departments',id(1)),name:'Reception'});r=upsertRecord(r,'users',{...blankRecord('users',id(2)),firstName:'Alex',extension:'101',departmentId:id(1)});
 let t=putTelephony(blankTelephony(),r,'dids',{...blankDid(id(3)),number:'0855500100',requirement:'port'});t=putTelephony(t,r,'dids',{...blankDid(id(4)),requirement:'new'});
 return {r,t};
}
test('v5 project migration retains existing records, DIDs, ports and call flow consultation notes',()=>{
 const p=createProject(id(99));const {r,t}=fixture();p.schemaVersion=5;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;delete p.requirements.callFlows;p.requirements.records=r;p.requirements.telephony=t;p.requirements.sections.callFlows.notes='Legacy note';
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.records,r);assert.deepEqual(q.requirements.telephony,t);assert.deepEqual(q.requirements.callFlows,[]);assert.equal(q.requirements.sections.callFlows.notes,'Legacy note');
});
test('existing discovery department and user are actual Live Builder library components',()=>{
 const {r}=fixture(),g=discoveryGraph(r),entries=componentLibrary(g,new Map(),'');
 assert.equal(entries.length,2);assert.equal(g.nodes.get('user:'+id(2)).number,'101');assert.equal(g.nodes.get('department:'+id(1)).label,'Reception');
 const f=makeFlow(r,{name:'Main',existingId:'department:'+id(1),didIds:[id(3)]},id(10));
 assert.equal(f.doc.nodes[0].imported,true);assert.equal(f.entryId,'department:'+id(1));assert.ok(freeOutputs(f.doc,f.entryId).includes('Break time'));
});
test('shared editor supports adding, moving, connecting, disconnecting, undo and redo',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',existingId:'department:'+id(1),didIds:[id(3)]},id(10)),g=discoveryGraph(r);
 const h=createDraftHistory(f.doc,id(10));const ivr=h.add('ivrs',300,200);h.edit(ivr,'Main menu','200');h.move(ivr,340,210);
 const entry=componentLibrary(g,new Map(),f.id).find(x=>x.id==='user:'+id(2));const imported=importBranch(h.doc,entry,340,400);h.importDocument(imported.doc);
 assert.ok(connectionOptions(h.doc,f.entryId,ivr).includes('Office hours'));
 h.connect(f.entryId,ivr,'Office hours');h.connect(ivr,entry.id,'Key 1');
 assert.throws(()=>h.connect(ivr,entry.id,'Key 1'),/already/);
 h.disconnect(ivr,entry.id,'Key 1','route');assert.equal(h.doc.edges.length,1);h.undo();assert.equal(h.doc.edges.length,2);h.redo();assert.equal(h.doc.edges.length,1);h.undo();
 const next=putFlow([],r,t,{...f,doc:h.doc});assert.equal(next[0].doc.nodes.find(n=>n.id===ivr).x,340);assert.equal(next[0].doc.edges.length,2);assert.ok(draftBounds(h.doc).width>0);
});
test('saved project roundtrip with flow, unallocated DID and no provisioning configuration',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const f=makeFlow(r,{name:'New office',kind:'ringGroups',didIds:[id(4)]},id(11));
 p.requirements.callFlows=putFlow([],r,t,f);assert.deepEqual(parseProject(JSON.stringify(p)),p);assert.equal(handoffReport(p).live.ready,false);assert.ok(Object.values(p.configuration).every(x=>!x.length));
});
test('DIDs and entry objects reserved across flows; missing references blocked',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',existingId:'department:'+id(1),didIds:[id(3)]},id(10)),flows=putFlow([],r,t,f);
 assert.throws(()=>putFlow(flows,r,t,makeFlow(r,{name:'Other',kind:'queues',didIds:[id(3)]},id(11))),/DID already assigned/);
 assert.throws(()=>putFlow(flows,r,t,makeFlow(r,{name:'Other',existingId:f.entryId,didIds:[]},id(11))),/entry object already used/);
 assert.ok(validateFlows(flows,r,removeTelephony(t,r,'dids',[id(3)])).some(e=>e.includes('DID no longer exists')));
 let clean=upsertRecord(r,'users',{...r.users[0],departmentId:''});clean=deleteRecord(clean,'departments',id(1));assert.ok(validateFlows(flows,clean,t).some(e=>e.includes('component no longer exists')));
});
test('renamed discovery component is refreshed without altering saved coordinates or reference',()=>{
 const {r}=fixture(),f=makeFlow(r,{name:'Main',existingId:'department:'+id(1)},id(10)),next=upsertRecord(r,'departments',{...r.departments[0],name:'New reception'});
 const d=refreshReferences(f.doc,discoveryGraph(next));assert.equal(d.nodes[0].label,'New reception');assert.equal(d.nodes[0].id,f.entryId);assert.equal(d.nodes[0].x,f.doc.nodes[0].x);
});
test('invalid graph connections, unknown properties and non-finite positions rejected',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',kind:'ivrs'},id(10));
 const h=createDraftHistory(f.doc,id(10)),dest=h.add('external',300,200);h.connect(f.entryId,dest,'Key 1');let bad={...f,doc:h.doc};
 bad.doc.edges[0].label='Invalid invented route';assert.ok(validateFlows([bad],r,t).length);
 bad={...f,doc:h.doc};bad.doc.nodes[0].row.password='secret';assert.ok(validateFlows([bad],r,t).length);
 bad={...f,doc:h.doc};bad.doc.nodes[0].x=Infinity;assert.ok(validateFlows([bad],r,t).length);
});
test('saved flow component reuse works across independent flows',()=>{
 const {r,t}=fixture(),a=makeFlow(r,{name:'Main',kind:'ivrs',didIds:[id(3)]},id(10)),h=createDraftHistory(a.doc,id(10)),n=h.add('hangup',400,300);h.connect(a.entryId,n,'Key 1');
 const first=putFlow([],r,t,{...a,doc:h.doc}),b=makeFlow(r,{name:'Other',kind:'ringGroups',didIds:[id(4)]},id(11)),entry=componentLibrary(discoveryGraph(r),flowMap(first),b.id).find(e=>e.id===n);
 const doc=importBranch(b.doc,entry,300,300).doc;assert.equal(putFlow(first,r,t,{...b,doc}).length,2);
});

test('single Discovery palette has exactly the eight requested types in order',async()=>{
 const {PALETTE_KINDS}=await import('../public/discovery-flow-model.js');
 const {componentTypes}=await import('../public/live-flow-component-model.js');
 assert.deepEqual(PALETTE_KINDS.map(k=>componentTypes[k]),['Department','Digital Receptionist','Ring Group','Paging Group','Call Queue','User','Prompt','End Call']);
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',kind:'departments'},id(20)),h=createDraftHistory(f.doc,id(20));
 for(const [i,kind] of PALETTE_KINDS.entries())h.add(kind,300+i*240,300);
 const next=putFlow([],r,t,{...f,doc:h.doc});assert.equal(next[0].doc.nodes.length,9);
});
test('prompt continuation and paging group destination persist with shared canvas routing',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',kind:'departments'},id(20)),h=createDraftHistory(f.doc,id(20));
 const prompt=h.add('prompts',300,200),page=h.add('pagingGroups',300,400),user=h.add('users',600,400);
 h.edit(prompt,'Welcome','');h.edit(page,'Warehouse paging','250');h.edit(user,'Consultation placeholder','251');
 h.connect(f.entryId,prompt,'Office hours');h.connect(prompt,page,'After prompt');h.connect(f.entryId,user,'Out of office');
 assert.deepEqual(freeOutputs(h.doc,page),['No answer','Out of office','Break time','Holidays']);assert.deepEqual(freeOutputs(h.doc,prompt),[]);
 const p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=putFlow([],r,t,{...f,doc:h.doc});
 assert.deepEqual(parseProject(JSON.stringify(p)),p);
});
test('older voicemail and external blocks remain valid even when not in new palette',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',kind:'ivrs'},id(20)),h=createDraftHistory(f.doc,id(20));
 const vm=h.add('voicemail',300,200),ext=h.add('external',600,200),end=h.add('hangup',900,200);
 h.edit(end,'Old end call','123');h.connect(f.entryId,vm,'Key 1');
 const configured=configureDigitalReceptionist(h.doc,f.entryId,{name:'Main',number:'',description:'',welcomePrompt:'',repeatOnInvalid:true,timeoutSeconds:8,menuOptions:[{digit:'1',label:'Voicemail'},{digit:'2',label:'External'}]});h.importDocument(configured);h.connect(f.entryId,ext,'Key 2');
 assert.equal(putFlow([],r,t,{...f,doc:h.doc}).length,1);
});

test('blank canvas can be created, saved, exported, reopened and assigned DIDs',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const a=makeFlow(r,{name:'Blank reception',didIds:[id(3)]},id(31)),b=makeFlow(r,{name:'Blank sales'},id(32));
 assert.equal(a.entryId,'');assert.deepEqual(a.doc,{nodes:[],edges:[],truncated:false});
 p.requirements.callFlows=putFlow(putFlow([],r,t,a),r,t,b);
 assert.deepEqual(parseProject(JSON.stringify(p)),p);assert.deepEqual(validateProject(p),[]);
 assert.equal(handoffReport(p).valid,true);assert.equal(handoffReport(p).issues.length,2);assert.equal(handoffReport(p).offline.ready,false);
 assert.throws(()=>putFlow(p.requirements.callFlows,r,t,{...b,didIds:[id(3)]}),/DID already assigned/);
});
test('first block becomes entry; entry changes, removal, clear and undo/redo are tracked together',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Blank',didIds:[id(3)]},id(31)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const a=h.add('departments',40,40);assert.equal(h.doc.entryId,a);
 const b=h.add('ivrs',40,200);assert.equal(h.doc.entryId,a);
 h.setEntry(b);assert.equal(h.doc.entryId,b);h.undo();assert.equal(h.doc.entryId,a);h.redo();assert.equal(h.doc.entryId,b);
 h.remove(b);assert.equal(h.doc.entryId,'');h.undo();assert.equal(h.doc.entryId,b);
 h.setEntry('');assert.equal(h.doc.entryId,'');h.add('hangup',40,400);assert.equal(h.doc.entryId,'');
 assert.throws(()=>h.setEntry('missing'),/Choose a block/);h.setEntry(a);
 const {entryId,...doc}=h.doc;assert.equal(putFlow([],r,t,{...f,entryId,doc})[0].entryId,a);
});
test('importing a component onto an empty canvas assigns first entry atomically',()=>{
 const {r}=fixture(),f=makeFlow(r,{name:'Blank'},id(31)),h=createDraftHistory({...f.doc,entryId:''},f.id);
 const entry=componentLibrary(discoveryGraph(r),new Map(),f.id).find(e=>e.id==='department:'+id(1));
 h.importDocument(importBranch(h.doc,entry,40,40).doc);assert.equal(h.doc.entryId,entry.id);
 h.undo();assert.equal(h.doc.entryId,'');assert.equal(h.doc.nodes.length,0);h.redo();assert.equal(h.doc.entryId,entry.id);
 h.remove(entry.id);assert.equal(h.doc.entryId,'');assert.equal(h.doc.nodes.length,0);
});
test('schema v6 migration preserves populated flow and rejects missing legacy entry',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const f=makeFlow(r,{name:'Existing',kind:'ivrs',didIds:[id(3)]},id(31));f.doc.nodes[0].row={};p.requirements.callFlows=[f];p.schemaVersion=6;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.callFlows,[f]);
 p.requirements.callFlows[0].entryId='';assert.throws(()=>parseProject(JSON.stringify(p)),/missing entry/);
});
test('optional entry does not permit dangling assigned entry references',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Blank'},id(31));
 assert.throws(()=>putFlow([],r,t,{...f,entryId:'missing'}),/missing entry/);
});

test('department settings link existing consultation record without duplicating hours',async()=>{
 const {configureDepartment,linkedDepartment,departmentReference}=await import('../public/discovery-flow-model.js');
 const {r,t}=fixture(),g=discoveryGraph(r),f=makeFlow(r,{name:'Blank'},id(40)),h=createDraftHistory({...f.doc,entryId:''},f.id);
 const n=h.add('departments',40,40),before=h.doc;
 const linked=configureDepartment(before,n,id(1),'Ignored',g);
 assert.equal(linked.nodes[0].label,'Reception');assert.equal(departmentReference(linked.nodes[0]),id(1));
 assert.deepEqual(linked.nodes[0].row,{departmentId:id(1)});
 assert.deepEqual(linkedDepartment(linked.nodes[0],g).officeHours,r.departments[0].officeHours);
 assert.equal(linked.nodes[0].number,'');assert.equal(linked.nodes[0].id,n);
 h.importDocument(linked);assert.equal(h.changes().added,1);
 h.undo();assert.deepEqual(h.doc.nodes[0].row,{});h.redo();
 const {entryId,...doc}=h.doc;const p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 p.requirements.callFlows=putFlow([],r,t,{...f,entryId,doc});assert.deepEqual(parseProject(JSON.stringify(p)),p);
 assert.equal(handoffReport(p).issues.length,0);
});
test('department settings preserve links and routing on rename and update schedule from department record',async()=>{
 const {configureDepartment,linkedDepartment}=await import('../public/discovery-flow-model.js');
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',kind:'departments'},id(40)),h=createDraftHistory(f.doc,f.id),other=h.add('ivrs',300,200);
 h.connect(f.entryId,other,'Office hours');const linked=configureDepartment(h.doc,f.entryId,id(1),'',discoveryGraph(r));
 const old=r.departments[0],changed=structuredClone(old);changed.name='New Reception';changed.officeHours.days.monday.OfficeStart='08:30';
 const next=upsertRecord(r,'departments',changed),updated=refreshReferences(linked,discoveryGraph(next));
 assert.equal(updated.nodes[0].label,'New Reception');assert.equal(linkedDepartment(updated.nodes[0],discoveryGraph(next)).officeHours.days.monday.OfficeStart,'08:30');
 assert.deepEqual(updated.edges,linked.edges);assert.equal(updated.nodes[0].x,linked.nodes[0].x);
 assert.equal(putFlow([],next,t,{...f,doc:updated}).length,1);
});
test('department links cannot dangle or be duplicated on one canvas; unlink is reversible',async()=>{
 const {configureDepartment}=await import('../public/discovery-flow-model.js');
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main',kind:'departments'},id(40)),h=createDraftHistory(f.doc,f.id),second=h.add('departments',300,300);
 const g=discoveryGraph(r),linked=configureDepartment(h.doc,f.entryId,id(1),'',g);
 assert.throws(()=>configureDepartment(linked,second,id(1),'',g),/already linked/);
 assert.throws(()=>configureDepartment(linked,second,id(55),'',g),/Select a department/);
 const bad=structuredClone(linked);bad.nodes.find(n=>n.id===second).row={departmentId:id(1)};
 assert.ok(validateFlows([{...f,doc:bad}],r,t).some(e=>e.includes('already linked')));
 const missing=structuredClone(r);missing.departments=[];
 assert.ok(validateFlows([{...f,doc:linked}],missing,t).some(e=>e.includes('linked department no longer exists')));
 const cleared=configureDepartment(linked,f.entryId,'','Pending department',g);
 assert.deepEqual(cleared.nodes[0].row,{});assert.equal(cleared.nodes[0].label,'Pending department');
});
test('schema v7 flow migration retains unlinked drafts and legacy department references',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const a=makeFlow(r,{name:'Old imported',existingId:'department:'+id(1)},id(40)),b=makeFlow(r,{name:'Old draft',kind:'departments'},id(41));
 p.requirements.callFlows=[a,b];p.schemaVersion=7;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;const q=parseProject(JSON.stringify(p));
 assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.callFlows,p.requirements.callFlows);
 assert.deepEqual(handoffReport(q).issues,['Old draft: Old draft department not linked']);
 const invalid=structuredClone(q);invalid.requirements.callFlows[1].doc.nodes[0].row={departmentId:id(1),secret:'x'};
 assert.ok(validateProject(invalid).length);
});

test('delete block clears inbound and outbound edges and restores all in one undo',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Delete test',kind:'departments'},id(42)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const ivr=h.add('ivrs',300,200),end=h.add('hangup',300,400),other=h.add('prompts',600,200);
 h.connect(f.entryId,ivr,'Office hours');h.connect(ivr,end,'Key 1');h.connect(f.entryId,other,'Out of office');const before=h.doc;
 h.remove(ivr);assert.equal(h.doc.nodes.length,3);assert.equal(h.doc.edges.length,1);assert.equal(h.doc.edges[0].to,other);
 h.undo();assert.deepEqual(h.doc,before);h.redo();assert.equal(h.doc.edges.length,1);
 h.remove(f.entryId);assert.equal(h.doc.entryId,'');assert.equal(h.doc.edges.length,0);
});
test('rounded connector paths retain endpoints for forward, aligned, reverse and parallel routes',async()=>{
 const {connectorGeometry,roundedConnector}=await import('../public/live-flow-draft-model.js');
 const a={x:40,y:40,w:216,h:70};
 for(const [b,lane] of [[{x:400,y:300,w:216,h:70},0],[{x:40,y:300,w:216,h:70},0],[{x:0,y:-100,w:216,h:70},0],[{x:400,y:300,w:216,h:70},1]]){
  const g=connectorGeometry(a,b,0,lane);
  assert.ok(g.path.startsWith('M 148 110'));assert.ok(g.path.endsWith('L '+(b.x+108)+' '+b.y));assert.ok(!/NaN|Infinity/.test(g.path));
  if(b.x!==a.x||lane!==0)assert.ok(g.path.includes(' Q '));
  assert.ok([g.removeX,g.removeY,g.labelX,g.labelY].every(Number.isFinite));
 }
 assert.equal(roundedConnector([[0,0],[0,0],[0,10]]),'M 0 0 L 0 10');
});
test('auto-layout anchors graph in current viewport while preserving zoom and graph identities',async()=>{
 const {topLeftView}=await import('../public/live-flow-draft-model.js');
 const {r}=fixture(),f=makeFlow(r,{name:'Layout',kind:'departments'},id(43)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const n=h.add('prompts',-1400,2000);h.connect(f.entryId,n,'Office hours');const old=h.doc;h.autoLayout();const d=h.doc;
 for(const zoom of [.4,1,1.25,2]){
  const v=topLeftView(d,{zoom,x:-999,y:3000});assert.equal(v.zoom,zoom);
  assert.equal(Math.min(...d.nodes.map(n=>n.x*zoom+v.x)),24);assert.equal(Math.min(...d.nodes.map(n=>n.y*zoom+v.y)),24);
 }
 assert.deepEqual(d.edges,old.edges);assert.equal(d.entryId,old.entryId);h.undo();assert.deepEqual(h.doc,old);
 assert.deepEqual(topLeftView({nodes:[]},{zoom:1,x:20,y:30}),{zoom:1,x:20,y:30});
});

test('Delete shortcut works from canvas and non-editable inspector focus',async()=>{
 const {shouldDeleteSelectedBlock}=await import('../public/live-flow-draft-model.js');
 const base={key:'Delete',selected:'draft:department-1',editing:false,dialogOpen:false};
 assert.equal(shouldDeleteSelectedBlock({...base,editorFocused:true}),true);
 assert.equal(shouldDeleteSelectedBlock({...base,editorFocused:false}),false);
 assert.equal(shouldDeleteSelectedBlock({...base,selected:null,editorFocused:true}),false);
 assert.equal(shouldDeleteSelectedBlock({...base,editing:true,editorFocused:true}),false);
 assert.equal(shouldDeleteSelectedBlock({...base,dialogOpen:true,editorFocused:true}),false);
 assert.equal(shouldDeleteSelectedBlock({...base,key:'Backspace',editorFocused:true}),false);
});
test('Delete shortcut does not hijack department name or dropdown editing',async()=>{
 const {shouldDeleteSelectedBlock}=await import('../public/live-flow-draft-model.js');
 for(const key of ['Delete','Backspace']){
  assert.equal(shouldDeleteSelectedBlock({key,selected:'draft:department-1',editorFocused:true,editing:true}),false);
 }
 assert.equal(shouldDeleteSelectedBlock({key:'Delete',selected:'draft:department-1',editorFocused:true,editing:false}),true);
});

test('new Digital Receptionist blocks have structured defaults and dynamic outputs',async()=>{
 const {outputs,defaultDigitalReceptionistSettings}=await import('../public/live-flow-draft-model.js');
 const {r}=fixture(),f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(80)),n=f.doc.nodes[0];
 assert.deepEqual(n.row,defaultDigitalReceptionistSettings());
 assert.deepEqual(outputs(n),['Key 1','No input','Invalid input','Out of office','Break time','Holidays']);
 const h=createDraftHistory({nodes:[],edges:[],truncated:false,entryId:''},id(81)),added=h.add('ivrs',40,40);
 assert.deepEqual(h.doc.nodes[0].row,defaultDigitalReceptionistSettings());
 assert.equal(h.doc.nodes[0].id,added);
});
test('Digital Receptionist configuration persists prompts, options, timeout and repeat behaviour',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(82));
 const doc=configureDigitalReceptionist(f.doc,f.entryId,{
  name:'Customer service',number:'200',description:'Main customer menu',
  welcomePrompt:'Welcome. Press 1 for Sales or 2 for Support.',
  repeatOnInvalid:false,timeoutSeconds:'12',
  menuOptions:[{digit:'1',label:'Sales'},{digit:'2',label:'Support'},{digit:'0',label:'Reception'}]
 });
 const n=doc.nodes[0];
 assert.equal(n.label,'Customer service');assert.equal(n.number,'200');
 assert.equal(n.row.description,'Main customer menu');assert.equal(n.row.welcomePrompt,'Welcome. Press 1 for Sales or 2 for Support.');
 assert.equal(n.row.repeatOnInvalid,false);assert.equal(n.row.timeoutSeconds,12);
 assert.deepEqual(outputs(n),['Key 1','Key 2','Key 0','No input','Invalid input','Out of office','Break time','Holidays']);
 const p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 p.requirements.callFlows=putFlow([],r,t,{...f,doc});
 assert.deepEqual(parseProject(JSON.stringify(p)),p);
});
test('Digital Receptionist rejects duplicate keys, malformed options and invalid timeouts',()=>{
 const {r}=fixture(),f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(83)),n=f.entryId;
 const base={name:'Main menu',number:'',description:'',welcomePrompt:'',repeatOnInvalid:true,timeoutSeconds:8,menuOptions:[{digit:'1',label:'Sales'}]};
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,menuOptions:[...base.menuOptions,{digit:'1',label:'Support'}]}),/unique|Check/);
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,menuOptions:[{digit:'*',label:'Star'}]}),/Check/);
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,menuOptions:[{digit:'2',label:'   '}]}),/Check/);
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,timeoutSeconds:0}),/Check/);
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,timeoutSeconds:61}),/Check/);
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,number:'20A'}),/digits only/);
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,name:' '}),/name/);
 assert.throws(()=>configureDigitalReceptionist(f.doc,n,{...base,menuOptions:Array.from({length:11},(_,i)=>({digit:String(i%10),label:'Option '+i}))}),/Check/);
});
test('Digital Receptionist menu outputs are independently connectable and available outputs update',async()=>{
 const {outputs,connectionOptions,freeOutputs}=await import('../public/live-flow-draft-model.js');
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(84)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const a=h.add('hangup',300,200),b=h.add('hangup',300,400);
 assert.ok(connectionOptions(h.doc,f.entryId,a).includes('Key 1'));
 h.connect(f.entryId,a,'Key 1');h.connect(f.entryId,b,'No input');
 assert.ok(!freeOutputs(h.doc,f.entryId).includes('Key 1'));
 assert.ok(freeOutputs(h.doc,f.entryId).includes('Invalid input'));
 assert.deepEqual(outputs(h.doc.nodes[0]),['Key 1','No input','Invalid input','Out of office','Break time','Holidays']);
 const {entryId,...doc}=h.doc;assert.equal(putFlow([],r,t,{...f,entryId,doc}).length,1);
});
test('removing a configured menu option removes only its route and undo restores both',()=>{
 const {r}=fixture(),f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(85)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const a=h.add('hangup',300,200),b=h.add('hangup',300,400);
 h.connect(f.entryId,a,'Key 1');h.connect(f.entryId,b,'No input');
 const next=configureDigitalReceptionist(h.doc,f.entryId,{name:'Main menu',number:'',description:'',welcomePrompt:'',repeatOnInvalid:true,timeoutSeconds:8,menuOptions:[{digit:'2',label:'Support'}]});
 assert.equal(next.edges.length,1);assert.equal(next.edges[0].label,'No input');
 h.importDocument(next);h.undo();assert.deepEqual(h.doc.edges.map(e=>e.label),['Key 1','No input']);
 h.redo();assert.deepEqual(h.doc.edges.map(e=>e.label),['No input']);
});
test('changing an IVR key removes the obsolete output connection and exposes the new key',async()=>{
 const {outputs}=await import('../public/live-flow-draft-model.js');
 const {r}=fixture(),f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(86)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const target=h.add('hangup',300,200);h.connect(f.entryId,target,'Key 1');
 const next=configureDigitalReceptionist(h.doc,f.entryId,{name:'Main menu',number:'',description:'',welcomePrompt:'',repeatOnInvalid:true,timeoutSeconds:8,menuOptions:[{digit:'5',label:'Accounts'}]});
 assert.equal(next.edges.length,0);assert.ok(outputs(next.nodes[0]).includes('Key 5'));assert.ok(!outputs(next.nodes[0]).includes('Key 1'));
});
test('handoff review identifies incomplete IVR prompts and unresolved destinations',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(87));
 p.requirements.callFlows=putFlow([],r,t,f);
 const issues=handoffReport(p).issues;
 assert.ok(issues.some(x=>x.includes('welcome prompt not documented')));
 assert.ok(issues.some(x=>x.includes('option 1 has no destination')));
 assert.ok(!issues.some(x=>x.includes('no-input destination not assigned')));
 assert.ok(!issues.some(x=>x.includes('invalid-input destination not assigned')));
});
test('schema v8 projects migrate without rewriting legacy IVR nodes or routes',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const f=makeFlow(r,{name:'Legacy IVR',kind:'ivrs'},id(88));f.doc.nodes[0].row={};
 p.requirements.callFlows=[f];p.schemaVersion=8;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;
 const q=parseProject(JSON.stringify(p));
 assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.callFlows,[f]);
});
test('schema v9 rejects malformed Digital Receptionist settings and accepts legacy empty IVR rows',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(89));p.requirements.callFlows=[f];
 assert.deepEqual(validateProject(p),[]);
 const bad=structuredClone(p);bad.requirements.callFlows[0].doc.nodes[0].row.menuOptions[0].digit='*';
 assert.ok(validateProject(bad).length);
 const extra=structuredClone(p);extra.requirements.callFlows[0].doc.nodes[0].row.adminPassword='secret';
 assert.ok(validateProject(extra).length);
 const legacy=structuredClone(p);legacy.requirements.callFlows[0].doc.nodes[0].row={};
 assert.deepEqual(validateProject(legacy),[]);
});
test('editing an option label or no-input timeout preserves stable route connections',()=>{
 const {r,t}=fixture(),f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(90)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const a=h.add('hangup',300,200),b=h.add('hangup',300,400);
 h.connect(f.entryId,a,'Key 1');h.connect(f.entryId,b,'No input');
 const next=configureDigitalReceptionist(h.doc,f.entryId,{name:'Main menu',number:'',description:'',welcomePrompt:'Welcome',repeatOnInvalid:true,timeoutSeconds:15,menuOptions:[{digit:'1',label:'Customer service'}]});
 assert.deepEqual(next.edges.map(e=>e.label),['Key 1','No input']);
 assert.equal(next.nodes[0].row.timeoutSeconds,15);
 assert.equal(outputs(next.nodes[0]).includes('Key 1'),true);
 const {entryId,...doc}=h.doc;assert.equal(putFlow([],r,t,{...f,entryId,doc}).length,1);
});
test('invalid-input route can be connected and completed IVR routing clears handoff warnings',()=>{
 const {r,t}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;
 const f=makeFlow(r,{name:'Main menu',kind:'ivrs'},id(91)),h=createDraftHistory({...f.doc,entryId:f.entryId},f.id);
 const a=h.add('hangup',300,200),b=h.add('hangup',300,400),c=h.add('hangup',600,400);
 const configured=configureDigitalReceptionist(h.doc,f.entryId,{name:'Main menu',number:'',description:'',welcomePrompt:'Welcome to the business.',repeatOnInvalid:true,timeoutSeconds:8,menuOptions:[{digit:'1',label:'Sales'}]});
 h.importDocument(configured);h.connect(f.entryId,a,'Key 1');h.connect(f.entryId,b,'No input');h.connect(f.entryId,c,'Invalid input');
 const {entryId,...doc}=h.doc;p.requirements.callFlows=putFlow([],r,t,{...f,entryId,doc});
 assert.deepEqual(handoffReport(p).issues,[]);
});
