import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,progress,draftStatus,adjacentPage,WORKFLOW_SECTIONS,WORKFLOW_PAGES,parseProject,withSectionStatus,persistDraft} from '../public/project-model.js';
test('new draft starts blank and office hours are not a separate progress step',()=>{
 const p=createProject();assert.ok(Object.values(p.requirements.sections).every(s=>s.status==='not-started'));
 assert.equal(progress(p).total,9);assert.equal(progress(p).complete,0);assert.ok(!WORKFLOW_PAGES.includes('hours'));
 for(const k of WORKFLOW_SECTIONS)p.requirements.sections[k].status='complete';assert.equal(progress(p).percent,100);
});
test('save current and edited sections as awaiting, leave unvisited and completed unchanged',()=>{
 const p=createProject();p.requirements.sections.users.status='complete';p.requirements.sections.sites.status='in-progress';
 const q=draftStatus(p,'customer',['sites','users','hours']);
 assert.equal(q.requirements.sections.customer.status,'awaiting-information');assert.equal(q.requirements.sections.sites.status,'awaiting-information');
 assert.equal(q.requirements.sections.users.status,'complete');assert.equal(q.requirements.sections.departments.status,'not-started');assert.equal(q.requirements.sections.hours.status,'not-started');
 assert.equal(p.requirements.sections.customer.status,'not-started');assert.deepEqual(parseProject(JSON.stringify(q)),q);
});
test('overview save with no edited sections does not start consultation',()=>{
 const p=createProject();assert.equal(draftStatus(p,'overview'),p);assert.equal(draftStatus(p,'review'),p);
});
test('navigation traverses each visible step and stops at endpoints',()=>{
 assert.equal(adjacentPage('overview',-1),null);assert.equal(adjacentPage('review',1),null);
 for(let i=0;i<WORKFLOW_PAGES.length-1;i++){assert.equal(adjacentPage(WORKFLOW_PAGES[i],1),WORKFLOW_PAGES[i+1]);assert.equal(adjacentPage(WORKFLOW_PAGES[i+1],-1),WORKFLOW_PAGES[i])}
 assert.equal(adjacentPage('hours',1),null);
});
test('legacy office hours and department notes remain in stored project but do not affect progress',()=>{
 const p=createProject();p.requirements.sections.hours={status:'complete',notes:'Legacy hours'};p.requirements.sections.departments.notes='Legacy department';
 const q=draftStatus(p,'departments');assert.equal(q.requirements.sections.hours.notes,'Legacy hours');assert.equal(q.requirements.sections.departments.notes,'Legacy department');assert.equal(progress(q).complete,0);
});

test('manual sidebar status changes are saved immediately without automatic Awaiting Information override',()=>{
 const p=createProject(),candidate=withSectionStatus(p,'users','in-progress');let stored='',writes=0;
 const saved=persistDraft(candidate,raw=>{stored=raw;writes++},{updateStatus:false,dirty:true});
 assert.equal(writes,1);assert.equal(parseProject(stored).requirements.sections.users.status,'in-progress');
 assert.equal(saved.revision,p.revision+1);assert.equal(saved.requirements.sections.users.status,'in-progress');
});
test('Save and set as updates the active section to each explicit status',()=>{
 const p=createProject();
 for(const status of ['not-started','in-progress','awaiting-information','complete']){
  const candidate=withSectionStatus(p,'departments',status);
  assert.equal(candidate.requirements.sections.departments.status,status);
  assert.equal(parseProject(JSON.stringify(candidate)).requirements.sections.departments.status,status);
 }
 assert.throws(()=>withSectionStatus(p,'overview','complete'));
 assert.throws(()=>withSectionStatus(p,'users','invalid'));
});
