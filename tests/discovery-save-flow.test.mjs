import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createProject,parseProject,persistDraft} from '../public/project-model.js';
import {makeFlow,putFlow} from '../public/discovery-flow-model.js';
function fixture(){
 const original=createProject(),p=structuredClone(original);
 p.requirements.customer.name='Synthetic company';p.requirements.customer.contactNumber='000 123';
 p.requirements.sections.users.notes='Pending consultation notes';
 p.requirements.sections.departments.status='complete';
 const f=makeFlow(p.requirements.records,{name:'Reception',kind:'departments'});
 const callFlows=putFlow(p.requirements.callFlows,p.requirements.records,p.requirements.telephony,f);
 const candidate={...p,requirements:{...p.requirements,callFlows}};
 return {original,p,candidate,f};
}
test('Save flow persists the entire project and advances the revision once',()=>{
 const {original,p,candidate,f}=fixture();
 let stored=JSON.stringify(original),writes=0;
 const next=persistDraft(candidate,raw=>{stored=raw;writes++},{updateStatus:true,current:'callFlows',edited:['users','callFlows'],dirty:true});
 const restored=parseProject(stored);
 assert.deepEqual(restored,next);assert.equal(writes,1);
 assert.equal(next.revision,p.revision+1);
 assert.deepEqual(restored.requirements.callFlows,[f]);
 assert.equal(restored.requirements.customer.contactNumber,'000 123');
 assert.equal(restored.requirements.customer.name,'Synthetic company');
 assert.equal(restored.requirements.sections.users.notes,'Pending consultation notes');
 assert.equal(restored.requirements.sections.users.status,'awaiting-information');
 assert.equal(restored.requirements.sections.callFlows.status,'awaiting-information');
 assert.equal(restored.requirements.sections.departments.status,'complete');
 assert.equal(restored.requirements.sections.sites.status,'not-started');
 assert.equal(p.requirements.callFlows.length,0);assert.equal(p.revision,original.revision);
});
test('Storage failure throws without mutating the source project and a retry saves successfully',()=>{
 const {p,candidate}=fixture(),before=structuredClone(candidate);
 let stored=JSON.stringify(p);
 assert.throws(()=>persistDraft(candidate,()=>{throw Error('Quota exceeded')},{updateStatus:true,current:'callFlows',dirty:true}),/Quota exceeded/);
 assert.deepEqual(candidate,before);assert.deepEqual(parseProject(stored),p);
 const saved=persistDraft(candidate,raw=>{stored=raw},{updateStatus:true,current:'callFlows',dirty:true});
 assert.deepEqual(parseProject(stored),saved);assert.equal(saved.revision,p.revision+1);
});
test('Invalid drafts never reach storage and unchanged valid saves do not increment revision',()=>{
 const {p,candidate}=fixture();const invalid=structuredClone(candidate);invalid.requirements.customer.contactNumber=123;
 let writes=0;assert.throws(()=>persistDraft(invalid,()=>writes++,{dirty:true}));
 assert.equal(writes,0);
 const saved=persistDraft(p,()=>writes++);assert.equal(saved.revision,p.revision);assert.equal(writes,1);
});
test('Canvas save explicitly requests whole draft persistence before the editor closes',()=>{
 const source=f=>readFileSync(new URL('../public/'+f,import.meta.url),'utf8');
 assert.match(source('discovery-flow-workspace.js'),/commit\(next,\{persist:true\}\)/);
 assert.match(source('discovery.js'),/persistProject\(candidate,\{updateStatus:false,current:'callFlows',edited:\[\.\.\.editedSections,'callFlows'\],changed:true,redraw:false/);
 assert.match(source('discovery.js'),/const next=persistDraft\(candidate,serialized=>localStorage.setItem\(KEY,serialized\)[^\n]*\n project=next;dirty=false;editedSections.clear\(\)/);
 assert.match(source('discovery-flow-editor.js'),/onSave\(doc,entryId\);close\(true\);onClose\(\)/);
});
