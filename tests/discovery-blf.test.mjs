import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,persistDraft} from '../public/project-model.js';
import {blankRecord} from '../public/discovery-records.js';
import {blankTemplate,blankBLF,assignBLF,compatibility} from '../public/discovery-blf.js';
import {engineeringReview} from '../public/engineering-handoff.js';
import {buildHandover} from '../public/discovery-handover.js';
function fixture(){
 const p=createProject(),u={...blankRecord('users'),firstName:'Alex',extension:'101'},v={...blankRecord('users'),firstName:'Sam',extension:'102'};
 const h={...blankRecord('handsets'),make:'Yealink',model:'T54W',userId:u.id};
 p.requirements.records.users.push(u,v);p.requirements.records.handsets.push(h);
 const t=blankTemplate('Reception','Yealink','T54W');t.keys[0]={type:'BLF',label:'Sam',target:v.id};
 return {p,u,v,h,t};
}
test('new projects and migrated v17 projects have no BLF assignments, retain mobile and email',()=>{
 const {p}=fixture();assert.deepEqual(p.requirements.blf,blankBLF());
 p.schemaVersion=17;delete p.requirements.blf;p.requirements.customer.contactEmail='test@example.invalid';p.requirements.records.users[0].mobile='0400000000';
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,18);assert.deepEqual(q.requirements.blf,blankBLF());assert.equal(q.requirements.customer.contactEmail,p.requirements.customer.contactEmail);assert.deepEqual(q.requirements.records,p.requirements.records);
});
test('template, user-owned assignment and key target survive full project roundtrip',()=>{
 const {p,u,t}=fixture();p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 let stored;const next=persistDraft(p,value=>stored=value,{dirty:true});assert.deepEqual(parseProject(stored),next);assert.equal(next.requirements.blf.assignments.length,1);assert.equal(next.handoff.deploymentPermitted,false);
 const b=assignBLF(next.requirements.blf,u.id,'');assert.equal(b.assignments.length,0);assert.equal(b.templates.length,1);
});
test('duplicate names, duplicate assignments and dangling references are rejected',()=>{
 const {p,u,v,t}=fixture();p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);assert.deepEqual(validateProject(p),[]);
 p.requirements.blf.assignments.push({userId:u.id,templateId:t.id});assert.ok(validateProject(p).length);p.requirements.blf.assignments.pop();
 p.requirements.blf.templates.push(blankTemplate('reception','Yealink','T53W'));assert.ok(validateProject(p).length);p.requirements.blf.templates.pop();
 p.requirements.records.users=p.requirements.records.users.filter(x=>x.id!==v.id);assert.ok(validateProject(p).some(x=>x.includes('destination')));
});
test('capacity conflict is reported without removing configured keys',()=>{
 const {p,u,t,h}=fixture();t.keys[26]={type:'Shared Parking',label:'Park',target:'SP1'};h.model='T53W';p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 assert.match(compatibility(t,h),/1 configured keys exceed/);assert.ok(engineeringReview(p).findings.some(x=>x.section==='handsets'&&x.severity==='blocker'&&x.message.includes('exceed')));assert.equal(t.keys[26].target,'SP1');
});
test('softclient-only and unverified supported handsets remain logical templates',()=>{
 const {p,u}=fixture();const t=blankTemplate('Remote','Softclient','');t.keys.push({type:'Custom Speed Dial',label:'Service',target:'1234'});p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);assert.deepEqual(validateProject(p),[]);
 const x=blankTemplate('Other','Fanvil','V65');p.requirements.blf.templates.push(x);assert.deepEqual(validateProject(p),[]);assert.equal(compatibility(x,{make:'Fanvil',model:'V65'}),'Layout not yet verified');
});
test('handover exposes template name and human-readable targets, not IDs',()=>{
 const {p,u,v,t}=fixture();p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 for(const audience of ['customer','engineering']){const {html}=buildHandover(p,audience);assert.match(html,/BLF templates/);assert.match(html,/Reception/);assert.match(html,/Sam/);assert.ok(!html.includes(v.id))}
});
