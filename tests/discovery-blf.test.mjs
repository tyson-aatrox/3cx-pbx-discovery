import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,persistDraft} from '../public/project-model.js';
import {blankRecord} from '../public/discovery-records.js';
import {blankTemplate,blankBLF,assignBLF,compatibility,createKey,validateBLF,migrateBLF,layouts,keyDisplay,keyDestination,removeKey} from '../public/discovery-blf.js';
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
 p.schemaVersion=17;delete p.approvals;delete p.requirements.blf;p.requirements.customer.contactEmail='test@example.invalid';p.requirements.records.users[0].mobile='0400000000';
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.blf,blankBLF());assert.equal(q.requirements.customer.contactEmail,p.requirements.customer.contactEmail);assert.deepEqual(q.requirements.records,p.requirements.records);
});
test('schema v18 legacy BLF keys migrate to explicit 3CX fields without losing settings',()=>{
 const {p,u,v,t}=fixture();p.schemaVersion=18;delete p.approvals;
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
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);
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
test('engineering handover exposes BLF templates while customer handover stays client-focused',()=>{
 const {p,u,v,t}=fixture();p.requirements.blf.templates.push(t);p.requirements.blf=assignBLF(p.requirements.blf,u.id,t.id);
 const engineering=buildHandover(p,'engineering').html;assert.match(engineering,/BLF templates/);assert.match(engineering,/Reception/);assert.match(engineering,/Sam Jones/);assert.ok(!engineering.includes(v.id));
 const customer=buildHandover(p,'customer').html;assert.doesNotMatch(customer,/BLF templates/);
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
 assert.match(ui,/const keyTypeLabel=k=>k\.type==='None'\?'Unassigned':k\.type/);
 assert.match(ui,/keyButtonDetail\(k,records\)/);
 assert.match(ui,/setAttribute\('aria-label','Key '/);
});

test('BLF editor styles target the React shell dialog and provide responsive key and settings panels',()=>{
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 assert.match(css,/html\[data-pbx-theme\] dialog\.d-blf-dialog button\s*\{[^}]*appearance:none!important[^}]*box-shadow:none!important/s);
 assert.match(css,/\.d-blf-editor-panels\s*\{[^}]*grid-template-columns:minmax\(0,1\.5fr\) minmax\(0,1fr\)/s);
 assert.match(css,/html\[data-pbx-theme\] dialog\.d-blf-dialog \.d-blf-key\s*\{[^}]*display:grid[^}]*min-height:60px/s);
 assert.match(css,/\.d-blf-key\.selected\s*\{[^}]*border-color:var\(--aatrox-orange\)/s);
 assert.match(css,/@media \(max-width:760px\) \{ \.d-blf-editor-panels \{ grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/\.d-blf-key-config-three\s*\{[^}]*repeat\(2,minmax\(0,1fr\)\)/s);
});
test('BLF key selection, page navigation and configuration preserve keyboard focus and identify assignments',()=>{
 const ui=readFileSync(new URL('../public/discovery-blf-ui.js',import.meta.url),'utf8');
 assert.match(ui,/setAttribute\('aria-pressed',String\(i===selected\)\)/);
 assert.match(ui,/b\.dataset\.keyType=k\.type/);
 assert.match(ui,/t\.keys\.filter\(k=>k\.type!=='None'\)\.length\+' \/ '\+slots\+' assigned'/);
 assert.match(ui,/while\(capacity&&t\.keys\.length<capacity\)t\.keys\.push\(emptyKey\(\)\)/);
 assert.match(ui,/d\.querySelector\(focus\)\?\.focus\(\{preventScroll:true\}\)/);
 assert.match(ui,/draw\('\.d-blf-type-field select'\)/);
 assert.match(ui,/draw\('\.d-blf-page\.active'\)/);
});
test('removing a physical handset key shifts later keys forward and preserves all 40 positions',()=>{
 const {u,v}=fixture(),t=blankTemplate('Reception','Yealink','T73W');
 t.keys[0]={type:'BLF',userId:v.id};
 t.keys[1]={type:'Speed Dial',userId:u.id};
 t.keys[39]={type:'Shared Park',slot:'SP1'};
 const result=removeKey(t,0);
 assert.equal(result.keys.length,40);
 assert.deepEqual(result.keys[0],{type:'Speed Dial',userId:u.id});
 assert.deepEqual(result.keys[38],{type:'Shared Park',slot:'SP1'});
 assert.deepEqual(result.keys[39],{type:'None'});
 assert.deepEqual(t.keys[0],{type:'BLF',userId:v.id});
});
test('removing a logical BLF key reduces the list but retains one empty entry',()=>{
 const {u,v}=fixture(),t=blankTemplate('Remote','Softclient','');
 t.keys=[{type:'BLF',userId:v.id},{type:'Speed Dial',userId:u.id},{type:'None'}];
 const result=removeKey(t,0);
 assert.equal(result.keys.length,2);
 assert.deepEqual(result.keys[0],{type:'Speed Dial',userId:u.id});
 assert.deepEqual(removeKey({...t,keys:[t.keys[0]]},0).keys,[{type:'None'}]);
 assert.throws(()=>removeKey(t,9),/valid key/);
});
test('BLF editor exposes separate clear and remove actions and restores typography by one point',()=>{
 const ui=readFileSync(new URL('../public/discovery-blf-ui.js',import.meta.url),'utf8');
 const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
 assert.match(ui,/button\('Remove key'/);
 assert.match(ui,/d-blf-workspace/);
 assert.match(ui,/removeKey\(t,selected\)/);
 assert.match(ui,/button\('Clear key'/);
 const blfCss=css.slice(css.indexOf('/* Preview 5.1.32'));
 assert.match(blfCss,/font-size:13px;font-weight:600;line-height:1\.25/);
 assert.match(blfCss,/\.d-blf-key-label\.solo\{grid-column:2;grid-row:1 \/ span 2/);
 assert.match(blfCss,/\.d-blf-workspace \.d-record-table\{font-size:13px\}/);
});

test('BLF dialog overrides theme button shadows in all interaction states',()=>{
 const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
 const rules=css.slice(css.indexOf('/* Strong, late-cascade reset for every BLF dialog button'));
 assert.match(rules,/body\.pbx-live-shell dialog\.d-blf-dialog :is\(button,\.d-button,\.d-primary\)\s*\{[^}]*box-shadow:none!important/s);
 assert.match(rules,/:hover[^]*:active[^]*:focus-visible/s);
 assert.match(rules,/appearance:none!important/);
 assert.match(rules,/filter:none!important/);
 assert.match(rules,/white-space:nowrap/);
});
test('BLF preview button labels use key type and keep the destination separate',()=>{
 const ui=readFileSync(new URL('../public/discovery-blf-ui.js',import.meta.url),'utf8');
 assert.match(ui,/const keyTypeLabel=k=>k\.type==='None'\?'Unassigned':k\.type/);
 assert.match(ui,/function keyButtonDetail\(k,records\)/);
 assert.match(ui,/b\.append\(el\('span',String\(i\+1\)\.padStart\(2,'0'\),'d-blf-key-number'\),el\('strong',label,'d-blf-key-label'/);
 assert.match(ui,/el\('span',destination,'d-blf-key-destination'\)/);
});
