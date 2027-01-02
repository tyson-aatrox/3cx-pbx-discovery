import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createProject,persistDraft,withSectionStatus,parseProject} from '../public/project-model.js';
const file=n=>readFileSync(new URL('../public/'+n,import.meta.url),'utf8');

test('Visible synthetic-data and development warning banners are removed',()=>{
 for(const page of ['index.html','discovery.html']) {
  const html=file(page);
  assert.ok(!html.includes('d-warning'),page);
  assert.ok(!html.includes('Synthetic data only. Drafts are stored'),page);
  assert.ok(!html.includes('Development environment. Use synthetic data only.'),page);
 }
});
test('Development data guidance remains available behind the project-file information icon',()=>{
 const js=file('discovery.js');
 assert.ok(js.includes("info('Project file','Drafts are stored in this browser only"));
 assert.ok(js.includes('do not enter credentials or real customer information'));
});
test('Neutral dashboard overrides load after both legacy palettes; semantic colours remain',()=>{
 const html=file('discovery.html'),css=file('discovery-finish.css');
 assert.ok(html.indexOf('discovery-finish.css?v=5.1.42')>html.indexOf('pbx-dark-discovery.css?v=5.1.38'));
 for(const term of ['--discovery-surface:#fff','--discovery-surface:#1f2937','--discovery-green:#00843d','--discovery-red:#dc2626','--discovery-green:#48df96','--discovery-red:#ff7078','background:var(--discovery-surface)','background:transparent','color:var(--discovery-text)'])assert.ok(css.includes(term),term);
});
test('Save flow preserves manually chosen statuses and saves all pending requirements',()=>{
 let p=withSectionStatus(createProject(),'callFlows','in-progress');
 p=withSectionStatus(p,'users','not-started');p.requirements.sections.users.notes='Synthetic pending notes';
 let raw;const saved=persistDraft(p,v=>raw=v,{updateStatus:false,current:'callFlows',edited:['users','callFlows'],dirty:true});
 assert.equal(saved.requirements.sections.callFlows.status,'in-progress');
 assert.equal(saved.requirements.sections.users.status,'not-started');
 assert.equal(parseProject(raw).requirements.sections.users.notes,'Synthetic pending notes');
 assert.match(file('discovery.js'),/persistProject\(candidate,\{updateStatus:false,current:'callFlows'/);
});
