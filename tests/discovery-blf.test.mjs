import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,persistDraft} from '../public/project-model.js';
import {blankRecord} from '../public/discovery-records.js';
import {blankTemplate,blankBLF,assignBLF,compatibility,createKey,validateBLF,migrateBLF,layouts,keyDisplay,keyDestination} from '../public/discovery-blf.js';
import {engineeringReview} from '../public/engineering-handoff.js';
import {buildHandover} from '../public/discovery-handover.js';
import {readFileSync} from 'node:fs';
function fixture(){
 const p=createProject(),u={...blankRecord('users'),firstName:'Alex',lastName:'Example',extension:'101'},v={...blankRecord('users'),firstName:'Sam',lastName:'Jones',extension:'102'};
 const h={...blankRecord('handsets'),make:'Yealink',model:'T54W',userId:u.id};
 p.requirements.records.users.push(u,v);p.requirements.records.handsets.push(h);
 const t=blankTemplate('Reception','Yealink','T54W');t.keys[0]={type:'BLF',userId:v.id};
 return {p,u,v,h,t};
}
test('new projects and migrated v17 projects have no BLF assignments, retain mobile and email',()=>{
 const {p}=fixture();assert.deepEqual(p.requirements.blf,blankBLF());
 p.schemaVersion=17;delete p.requirements.blf;p.requirements.customer.contactEmail='test@example.invalid';p.requirements.records.users[0].mobile='0400000000';
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,19);assert.deepEqual(q.requirements.blf,blankBLF());assert.equal(q.requirements.customer.contactEmail,p.requirements.customer.contactEmail);assert.deepEqual(q.requirements.records,p.requirements.records);
});
test('schema v18 legacy BLF keys migrate to explicit 3CX fields without losing settings',()=>{
 const {p,u,v,t}=fixture();p.schemaVersion=18;
 t.keys=[
  {type:'None',label:'',target:''},
  {type:'Line',label:'Line 1',target:''},
  {type:'BLF',label:'Sam',target:v.id},
  {type:'Speed Dial',label:'Sam',target:v.id},
  {type:'Custom Speed Dial',label:'Sam Jones',target:'+61855550100'},
  {type:'Shared Parking',label:'Park',target:'SP1'},
  {type:'Queue Login',label:'Login',target:''},
  {type:'Queue Logout',label:'Logout',target:''},
  {type:'Change Status',label:'Away',target:'Away'}
 ];
 p.requirements.blf.templates=[t];p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,19);
 assert.deepEqual(q.requirements.blf.templates[0].keys.slice(0,9),[
  {type:'None'},{type:'Line'},{type:'BLF',userId:v.id},{type:'Speed Dial',userId:v.id},
  {type:'Custom Speed Dial',number:'+61855550100',firstName:'Sam Jones',lastName:''},
  {type:'Shared Park',slot:'SP1'},{type:'Agent Login/Logout'},{type:'Agent Login/Logout'},{type:'Change Status',status:'Away'}
 ]);assert.equal(q.requirements.blf.templates[0].keys.length,27);
 assert.deepEqual(q.requirements.blf.assignments,[{userId:u.id,templateId:t.id}]);
});
test('template, typed key settings and user-owned assignment survive full project roundtrip',()=>{
 const {p,u,v,t}=fixture();t.keys[0]={type:'BLF',userId:v.id};t.keys[1]={type:'Custom Speed Dial',number:'12345',firstName:'Service',lastName:'Desk'};
 p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 let stored;const next=persistDraft(p,value=>stored=value,{dirty:true});assert.deepEqual(parseProject(stored),next);assert.equal(next.requirements.blf.assignments.length,1);assert.equal(next.handoff.deploymentPermitted,false);
 const b=assignBLF(next.requirements.blf,u.id,'');assert.equal(b.assignments.length,0);assert.equal(b.templates.length,1);
});
test('key types expose only their supported settings and derive display text',()=>{
 const {p,u,v,t}=fixture();
 const keys=[createKey('None'),createKey('Line'),{type:'BLF',userId:v.id},{type:'Speed Dial',userId:v.id},{type:'Custom Speed Dial',number:'1234',firstName:'Jane',lastName:'Doe'},{type:'Shared Park',slot:'SP1'},createKey('Agent Login/Logout'),{type:'Change Status',status:'Away'}];
 t.keys=keys;p.requirements.blf.templates.push(t);
 assert.deepEqual(validateProject(p),[]);
 assert.equal(keyDisplay(keys[2],p.requirements.records),'Sam Jones');
 assert.equal(keyDestination(keys[2],p.requirements.records),'102');
 assert.equal(keyDestination(keys[0],p.requirements.records),'');
 assert.equal(keyDestination(keys[1],p.requirements.records),'');
 assert.equal(keyDestination(keys[6],p.requirements.records),'');
 assert.equal(keyDestination(keys[5],p.requirements.records),'SP1');
 assert.equal(keyDisplay(keys[7],p.requirements.records),'Change Status');
 assert.equal(keyDisplay(keys[4],p.requirements.records),'Jane Doe');
 assert.equal(keyDestination(keys[4],p.requirements.records),'1234');
 assert.deepEqual(validateBLF({templates:[{...t,keys:[{type:'Custom Speed Dial',number:'1234',firstName:'',lastName:''}]}],assignments:[]},p.requirements.records),[]);
 for(const k of keys)assert.ok(!Object.hasOwn(k,'label'));
});
test('invalid key fields, duplicate names, duplicate assignments and dangling references are rejected',()=>{
 const {p,u,v,t}=fixture();p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);assert.deepEqual(validateProject(p),[]);
 p.requirements.blf.assignments.push({userId:u.id,templateId:t.id});assert.ok(validateProject(p).length);p.requirements.blf.assignments.pop();
 p.requirements.blf.templates.push(blankTemplate('reception','Yealink','T53W'));assert.ok(validateProject(p).length);p.requirements.blf.templates.pop();
 t.keys[0]={type:'BLF',userId:'missing'};assert.ok(validateProject(p).length);t.keys[0]={type:'BLF',userId:v.id};
 t.keys[1]={type:'Custom Speed Dial',number:'',firstName:'',lastName:''};assert.ok(validateProject(p).length);t.keys[1]={type:'Custom Speed Dial',number:'1234',firstName:'Service',lastName:''};
});
test('capacity conflict is reported without removing configured keys',()=>{
 const {p,u,t,h}=fixture();t.keys[26]={type:'Shared Park',slot:'SP1'};h.model='T53W';p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 assert.match(compatibility(t,h),/1 configured keys exceed/);assert.ok(engineeringReview(p).findings.some(x=>x.section==='handsets'&&x.severity==='blocker'&&x.message.includes('exceed')));assert.equal(t.keys[26].slot,'SP1');
});
test('T73W layout is model-driven with eight keys per screen and five pages',()=>{
 assert.deepEqual(layouts['Yealink|T73W'],{capacity:40,perPage:8,pages:5,verified:true});
 const t=blankTemplate('Reception','Yealink','T73W');assert.equal(t.keys.length,40);
 const migrated=migrateBLF({templates:[{...t,keys:[{type:'None',label:'',target:''}]}],assignments:[]});
 assert.equal(migrated.templates[0].keys.length,40);
 assert.equal(compatibility(t,{make:'Yealink',model:'T73W'}),'');
});
test('softclient-only and unverified supported handsets remain logical templates',()=>{
 const {p,u}=fixture();const t=blankTemplate('Remote','Softclient','');t.keys.push({type:'Custom Speed Dial',number:'1234',firstName:'Service',lastName:''});p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);assert.deepEqual(validateProject(p),[]);
 const x=blankTemplate('Other','Fanvil','V65');p.requirements.blf.templates.push(x);assert.deepEqual(validateProject(p),[]);assert.equal(compatibility(x,{make:'Fanvil',model:'V65'}),'Layout not yet verified');
});
test('handover exposes template name and derived human-readable destinations, not IDs',()=>{
 const {p,u,v,t}=fixture();p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 for(const audience of ['customer','engineering']){const {html}=buildHandover(p,audience);assert.match(html,/BLF templates/);assert.match(html,/Reception/);assert.match(html,/Sam Jones/);assert.ok(!html.includes(v.id))}
});

test('BLF editor preview follows the selected handset and only exposes type-specific fields',()=>{
 const ui=readFileSync(new URL('../public/discovery-blf-ui.js',import.meta.url),'utf8');
 assert.match(ui,/layouts\[t\.make\+'\|'\+t\.model\]/);
 assert.doesNotMatch(ui,/Preview layout/);
 assert.doesNotMatch(ui,/field\('Label'/);
 assert.match(ui,/field\('Number',number\)/);
 assert.match(ui,/field\('First name',first\)/);
 assert.match(ui,/field\('Last name',last\)/);
 assert.match(ui,/User to monitor/);
 assert.match(ui,/Shared park slot/);
 assert.match(ui,/Presence status/);
 assert.match(ui,/d-blf-keybank/);
 assert.match(ui,/d-blf-page-nav/);
 assert.match(ui,/d-blf-key-config-three/);
 assert.match(ui,/d-blf-key-label.*solo/);
});

test('BLF editor uses flat, consistent buttons and compact responsive field groups',()=>{
 const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
 const blfCss=css.slice(css.indexOf('/* Preview 5.1.30'));
 assert.match(blfCss,/\.d-blf-dialog button\s*\{[^}]*appearance:none[^}]*box-shadow:none!important/s);
 assert.match(blfCss,/\.d-blf-page\s*\{[^}]*border-radius:5px/s);
 assert.match(blfCss,/\.d-blf-key-config\s*\{[^}]*grid-template-columns:minmax\(130px,\.65fr\)/s);
 assert.match(blfCss,/\.d-blf-key-config-three\s*\{[^}]*repeat\(3,minmax\(0,1fr\)\)/s);
 assert.match(blfCss,/\.d-blf-dialog\s*\{[^}]*max-height:min\(88vh,780px\)/s);
});
