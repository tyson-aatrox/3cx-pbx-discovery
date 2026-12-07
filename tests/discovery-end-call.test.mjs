import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport,persistDraft} from '../public/project-model.js';
import {makeFlow,configureEndCall,putFlow,configurePrompt} from '../public/discovery-flow-model.js';
import {createDraftHistory,outputs,canSource,canTarget,connectionOptions,freeOutputs} from '../public/live-flow-draft-model.js';
function fixture(){
 const p=createProject(),r=p.requirements.records,t=p.requirements.telephony;
 const f=makeFlow(r,{name:'Announcement',kind:'prompts'}),h=createDraftHistory(f.doc);
 const end=h.add('hangup',300,200);
 h.importDocument(configurePrompt(h.doc,f.entryId,{name:'Welcome',script:'Goodbye.',audioReference:''}));
 h.connect(f.entryId,end,'After prompt');
 return {p,r,t,f,h,end};
}
test('End Call has no extension or outgoing connector and accepts incoming routes',()=>{
 const {h,end,f}=fixture(),n=h.doc.nodes.find(n=>n.id===end);
 assert.equal(n.label,'End Call');assert.equal(n.number,'');assert.deepEqual(n.row,{});
 assert.deepEqual(outputs(n),[]);assert.equal(canSource(n),false);assert.equal(canTarget(n),true);
 assert.deepEqual(freeOutputs(h.doc,end),[]);assert.deepEqual(connectionOptions(h.doc,end,f.entryId),[]);
 assert.throws(()=>h.connect(end,f.entryId,'After prompt'));
});
test('Optional display name preserves terminal action, coordinates and connections; undo/redo supported',()=>{
 const {h,end}=fixture(),before=h.doc;
 const after=configureEndCall(before,end,'  Close the call  ');
 assert.deepEqual(after.edges,before.edges);
 const n=after.nodes.find(n=>n.id===end);
 assert.deepEqual(n,{...before.nodes.find(n=>n.id===end),label:'Close the call'});
 h.importDocument(after);h.undo();assert.deepEqual(h.doc,before);h.redo();assert.deepEqual(h.doc,after);
 assert.equal(configureEndCall(after,end,' ').nodes.find(n=>n.id===end).label,'End Call');
 assert.throws(()=>configureEndCall(after,end,'x'.repeat(101)));
 assert.throws(()=>configureEndCall(after,end,null));
 assert.throws(()=>configureEndCall(after,after.nodes[0].id,'Invalid'));
});
test('Multiple sources can terminate at one End Call, and multiple End Call blocks are permitted',()=>{
 const {h,end}=fixture(),source=h.add('departments',600,300),other=h.add('hangup',600,500);
 h.connect(source,end,'Office hours');h.connect(source,other,'Out of office');
 assert.equal(h.doc.edges.filter(e=>e.to===end).length,2);
 assert.equal(h.doc.nodes.filter(n=>n.kind==='hangup').length,2);
 const before=h.doc;h.remove(end);assert.ok(!h.doc.edges.some(e=>e.to===end));h.undo();assert.deepEqual(h.doc,before);
});
test('Full draft save and reimport retains named End Call and requires no schema change',()=>{
 const {p,r,t,f,h,end}=fixture();
 const doc=configureEndCall(h.doc,end,'Goodbye');
 p.requirements.callFlows=putFlow([],r,t,{...f,doc});
 let stored;const next=persistDraft(p,v=>stored=v,{dirty:true,current:'callFlows',updateStatus:true});
 assert.equal(next.schemaVersion,16);assert.deepEqual(parseProject(stored),next);
 assert.deepEqual(handoffReport(next).issues,[]);
 const invalid=structuredClone(next);invalid.requirements.callFlows[0].doc.edges.push({from:end,to:f.entryId,label:'After prompt',kind:'route',imported:false});
 assert.ok(validateProject(invalid).length);
});
test('Legacy End Call number is preserved internally without becoming a routing output',()=>{
 const {p,r,t,f,h,end}=fixture();
 h.edit(end,'Old end call','123');
 const doc=configureEndCall(h.doc,end,'Renamed legacy end');
 assert.equal(doc.nodes.find(n=>n.id===end).number,'123');
 p.requirements.callFlows=putFlow([],r,t,{...f,doc});
 assert.deepEqual(parseProject(JSON.stringify(p)),p);
 assert.deepEqual(outputs(doc.nodes.find(n=>n.id===end)),[]);
});
