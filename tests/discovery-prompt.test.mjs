import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport,persistDraft} from '../public/project-model.js';
import {makeFlow,configurePrompt,validPromptSettings,putFlow} from '../public/discovery-flow-model.js';
import {createDraftHistory,defaultPromptSettings,outputs} from '../public/live-flow-draft-model.js';
function fixture(){
 const p=createProject(),r=p.requirements.records,t=p.requirements.telephony;
 const f=makeFlow(r,{name:'Main announcement',kind:'prompts'});
 const h=createDraftHistory(f.doc),end=h.add('hangup',300,200);
 h.connect(f.entryId,end,'After prompt');
 return {p,r,t,f,h,end};
}
test('Prompt defaults, no extension and stable After prompt routing',()=>{
 const {f,h}=fixture();
 assert.deepEqual(f.doc.nodes[0].row,defaultPromptSettings());
 assert.equal(f.doc.nodes[0].number,'');
 assert.deepEqual(outputs(f.doc.nodes[0]),['After prompt']);
 const other=h.add('prompts',500,200);
 assert.deepEqual(h.doc.nodes.find(n=>n.id===other).row,defaultPromptSettings());
});
test('Prompt edits preserve routes, line breaks and undo history; complete draft persists',()=>{
 const {p,r,t,f,h}=fixture(),before=h.doc;
 const settings={name:'Welcome',script:'Welcome to our office.\nPlease hold.',audioReference:'welcome.wav'};
 const after=configurePrompt(before,f.entryId,settings);
 assert.deepEqual(after.edges,before.edges);
 assert.deepEqual(after.nodes[0].row,{script:settings.script,audioReference:settings.audioReference});
 assert.equal(after.nodes[0].label,'Welcome');assert.equal(after.nodes[0].number,'');
 h.importDocument(after);h.undo();assert.deepEqual(h.doc,before);h.redo();assert.deepEqual(h.doc,after);
 p.requirements.callFlows=putFlow([],r,t,{...f,doc:after});
 let stored;const saved=persistDraft(p,raw=>stored=raw,{dirty:true,current:'callFlows',updateStatus:true});
 assert.deepEqual(parseProject(stored),saved);
 assert.deepEqual(handoffReport(saved).issues,[]);
});
test('Prompt validation rejects malformed fields and unknown properties',()=>{
 const {f,h,p}=fixture(),data={name:'Welcome',script:'Hello',audioReference:''};
 for(const patch of [{name:' '},{name:'a'.repeat(101)},{script:'a'.repeat(2001)},{audioReference:'a'.repeat(501)},{script:42},{audioReference:null}]){
  assert.throws(()=>configurePrompt(h.doc,f.entryId,{...data,...patch}));
 }
 assert.equal(validPromptSettings({...defaultPromptSettings(),password:'x'}),false);
 const doc=configurePrompt(h.doc,f.entryId,data);doc.nodes[0].row.unknown='x';
 p.requirements.callFlows=[{...f,doc}];assert.ok(validateProject(p).length);
});
test('Incomplete prompts may be saved, with missing script/audio and continuation warnings',()=>{
 const {p,f}=fixture();p.requirements.callFlows=[f];
 assert.deepEqual(validateProject(p),[]);
 const issues=handoffReport(p).issues;
 assert.ok(issues.some(s=>s.includes('announcement wording or audio reference not documented')));
 assert.ok(issues.some(s=>s.includes('after-prompt destination not assigned')));
});
test('Existing audio reference alone satisfies announcement documentation',()=>{
 const {p,f,h}=fixture();
 p.requirements.callFlows=[{...f,doc:configurePrompt(h.doc,f.entryId,{name:'Announcement',script:'',audioReference:'existing.wav'})}];
 assert.deepEqual(handoffReport(p).issues,[]);
});
test('v14 prompt placeholders migrate without changing routes or contact number',()=>{
 const {p,f,h}=fixture();p.schemaVersion=14;delete p.approvals;delete p.requirements.blf;delete p.review;p.requirements.customer.contactNumber='000 123';
 const doc=h.doc;doc.nodes[0].row={};p.requirements.callFlows=[{...f,doc}];
 const q=parseProject(JSON.stringify(p));
 assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements,{...p.requirements,blf:{templates:[],assignments:[]}});
});
