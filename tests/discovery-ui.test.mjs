import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../public/discovery.html',import.meta.url),'utf8');
const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');

test('Save and its status dropdown are in the step navigation immediately before Next',()=>{
 const nav=html.match(/<nav class="d-step-nav"[\s\S]*?<\/nav>/)?.[0];
 assert.ok(nav,'step navigation exists');
 assert.match(nav,/<button id="back"[^>]*>Back<\/button>/);
 assert.match(nav,/<button id="save"[^>]*>Save<\/button>/);
 assert.match(nav,/id="saveMenuToggle"/);assert.match(nav,/SAVE AND SET AS/);
 for(const status of ['not-started','in-progress','awaiting-information','complete'])assert.match(nav,new RegExp('data-save-status="'+status+'"'));
 assert.match(nav,/<button id="next"[^>]*>Next<\/button>/);
 assert.equal((html.match(/id="save"/g)||[]).length,1);
});

test('top action row contains only project-level actions and hides when unused',()=>{
 const row=html.match(/<div id="projectActions"[\s\S]*?<\/div>/)?.[0];
 assert.ok(row);
 assert.match(row,/id="new"/);assert.match(row,/id="export"/);assert.match(row,/id="import"/);
 assert.doesNotMatch(row,/id="save"/);
 assert.match(js,/\$\('projectActions'\)\.hidden=!showProjectActions/);
 assert.match(js,/page==='overview'\|\|page==='review'/);
 assert.match(css,/#projectActions|\.d-actions\[hidden\]/);
});

test('Save Draft uses a white background and dark text beside the orange Next action',()=>{
 assert.match(css,/\.d-step-nav \.d-save-draft[\s\S]*?background:#fff;color:#111827/);assert.match(css,/\.d-save-menu\[hidden\]\{display:none!important\}/);
 assert.match(css,/\.d-step-actions[\s\S]*?gap:8px/);
 assert.match(html,/<button id="next" type="button" class="d-primary">Next<\/button>/);
});

test('Project actions are in the heading row, right aligned and hidden outside Overview and Review',()=>{
 const header=html.match(/<div class="d-header d-project-header">[\s\S]*?<div id="projectActions" class="d-actions">[\s\S]*?<\/div><\/div>/)?.[0];
 assert.ok(header);assert.match(header,/id="heading"[\s\S]*?id="new"[\s\S]*?id="export"[\s\S]*?id="import"/);
 assert.equal((html.match(/id="projectActions"/g)||[]).length,1);
 assert.match(css,/\.d-project-header\{display:flex;align-items:center;justify-content:space-between/);
 assert.match(css,/\.d-project-header #projectActions\[hidden\]\{display:none!important\}/);
 assert.match(js,/classList.toggle\('d-review-content',page==='overview'\)/);
});
test('Review density overrides do not alter other consultation content; empty notices collapse',()=>{
 assert.match(css,/\.d-panel\.d-review-content\{padding:10px/);
 assert.match(css,/\.d-review-content \.d-handoff-kpis \.d-handoff-metric\{min-height:106px/);
 assert.match(css,/\.d-project-header-active~#notice:empty\{display:none\}/);
 assert.match(css,/\.d-review-content \.d-record-table th,\.d-review-content \.d-record-table td\{padding:6px 9px\}/);
});

test('Sidebar status changes persist immediately and explicit save status choices apply to the current section',()=>{
 assert.ok(js.includes("persistProject(candidate,{updateStatus:false,current:null,edited:[...editedSections],changed:dirty||candidate!==project,redraw:false,message:'Stage status saved.'"));
 assert.ok(js.includes("function saveAndSetAs(value)"));assert.ok(js.includes("discovery-record-ui.js?v=2.5.4"));
 assert.ok(js.includes("withSectionStatus(project,page,value)"));
 assert.ok(js.includes("$('save').addEventListener('click',()=>save({updateStatus:false}))"));
 assert.ok(js.includes("data-save-status"));
 assert.ok(js.includes("if(direction===1){if(!save({updateStatus:false}))return}"));
});
