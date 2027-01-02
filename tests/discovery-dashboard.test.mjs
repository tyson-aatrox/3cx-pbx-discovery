import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createProject,STATUSES,WORKFLOW_SECTIONS} from '../public/project-model.js';
import {blankRecord} from '../public/discovery-records.js';
import {engineeringReview,filterFindings} from '../public/engineering-handoff.js';
const source=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
const finishCss=readFileSync(new URL('../public/discovery-finish.css',import.meta.url),'utf8');
const shellCss=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
const body=source.slice(source.indexOf('function renderEngineeringReview(c){'),source.indexOf('function render(){renderNav();'));
class Element{
 constructor(tag,text,cls){this.tag=tag;this.textContent=text??'';this.className=cls||'';this.children=[];this.dataset={};this.attributes={};this.style={setProperty:(k,v)=>this.style[k]=v};this.value='';}
 append(...children){this.children.push(...children);if(this.tag==='select'&&this.children.length===children.length)this.value=this.children[0].value;}
 replaceChildren(...children){this.children=children;}
 setAttribute(k,v){this.attributes[k]=v;}
}
function render(project){
 const root=new Element('div');
 const labels=Object.fromEntries(WORKFLOW_SECTIONS.map(k=>[k,k]));
 const statusLabels=Object.fromEntries(STATUSES.map(k=>[k,k]));
 const el=(...args)=>new Element(...args);
 const info=(title,help)=>el('h2',title);
 new Function('project','engineeringReview','filterFindings','WORKFLOW_SECTIONS','STATUSES','labels','statusLabels','el','info','root',body+'\nrenderEngineeringReview(root);')(project,engineeringReview,filterFindings,WORKFLOW_SECTIONS,STATUSES,labels,statusLabels,el,info,root);
 const all=[];function walk(n){all.push(n);n.children.forEach(walk)}walk(root);
 const find=cls=>all.filter(n=>n.className.split(' ').includes(cls));
 return {all,find};
}
test('Dashboard uses real completion, blocker, review and scope counts',()=>{
 const p=createProject();
 p.requirements.customer.name='Example';p.requirements.customer.reference='0001';
 p.requirements.sections.customer.status='complete';
 p.requirements.sections.sites.status='in-progress';
 p.requirements.sections.users.status='awaiting-information';
 const r=engineeringReview(p),{find}=render(p),metrics=find('d-handoff-metric');
 assert.equal(metrics.length,11);
 const byLabel=label=>metrics.find(m=>m.children[0].textContent===label);
 assert.equal(find('d-progress-value')[0].textContent,'100%');
 assert.equal(find('d-overview-progress')[0].dataset.tone,'green');
 assert.equal(byLabel('Handoff blockers').children[1].textContent,r.blockers);
 assert.equal(byLabel('Handoff blockers').dataset.tone,'green');
 assert.equal(byLabel('Engineering review items').children[1].textContent,r.reviewItems);
 assert.equal(byLabel('Engineering review items').dataset.tone,'orange');
 assert.equal(byLabel('Accepted overrides').children[1].textContent,r.overrides);
 assert.ok(find('d-handoff-scope')[0].children.every(m=>m.children[1].textContent===0));
 assert.equal(find('d-handoff-gauge')[0].attributes['aria-valuenow'],'100');
 assert.equal(find('d-handoff-status').length,0);
 assert.equal(find('d-handoff-status-strip').length,0);
 assert.equal(find('d-status-donut').length,0);
 assert.equal(find('d-handoff-section-status').length,9);
 assert.equal(find('d-findings-section').length,9);
});
test('Complete valid projects show green metrics and zero issues without enabling deployment',()=>{
 const p=createProject();
 p.requirements.customer={name:'Example',reference:'0001',contact:'Contact',contactNumber:'000 123'};
 for(const key of WORKFLOW_SECTIONS)p.requirements.sections[key].status='complete';
 const {find,all}=render(p);
 const metrics=find('d-handoff-kpis')[0].children;
 assert.deepEqual(metrics.map(m=>m.dataset.tone),['green','orange','blue']);
 assert.equal(find('d-progress-value')[0].textContent,'100%');
 assert.ok(metrics.every(m=>m.children[1].textContent===0));
 assert.equal(find('d-handoff-status').length,0);
 assert.equal(find('d-handoff-status-strip').length,0);
 assert.equal(all.some(n=>String(n.textContent).includes('Deployment permitted: No')),false);
 assert.equal(find('d-findings-section').length,9);
 assert.equal(find('d-findings-empty').length,9);
});
test('Dashboard renders invalid projects without misleading scope or deployment readiness',()=>{
 const p=createProject();p.handoff.deploymentPermitted=true;
 const {find}=render(p);
 assert.equal(engineeringReview(p).ready,false);
 assert.equal(find('d-handoff-status').length,0);
 assert.equal(find('d-handoff-scope').length,0);
 assert.equal(find('d-handoff-kpis')[0].children[0].dataset.tone,'red');
});
test('Dashboard retains responsive layout, accessible visual indicators and flat controls',()=>{
 assert.match(shellCss,/\.d-handoff-kpis \{ grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(shellCss,/@media \(max-width:440px\).*\.d-handoff-kpis \{ grid-template-columns:1fr/);
 assert.match(css,/\.d-handoff-dashboard button\{box-shadow:none!important\}/);
 assert.match(body,/gauge.setAttribute\('role','progressbar'\)/);
});

test('Findings by section consolidates section review and outstanding requirements into expandable groups',()=>{
 const p=createProject();
 p.requirements.customer.name='Example';p.requirements.customer.reference='0001';
 p.requirements.sections.customer.status='complete';
 p.requirements.sections.sites.status='in-progress';
 p.requirements.sections.users.status='awaiting-information';
 const report=engineeringReview(p),{find,all}=render(p);
 const groups=find('d-findings-section');
 assert.equal(groups.length,9);
 assert.equal(groups[0].dataset.section,'customer');
 assert.equal(groups[0].children[0].className,'d-findings-section-summary');
 assert.equal(groups[0].children[0].children[0].textContent,'customer');
 assert.equal(groups[0].children[0].children[1].textContent,'complete');
 assert.equal(find('d-findings-item').length,report.findings.length);
 assert.equal(find('d-findings-open-section').length,9);
 assert.equal(find('d-handoff-section-status').length,9);
 assert.equal(find('d-handoff-findings').length,0);
 assert.equal(all.filter(n=>n.textContent==='Section review').length,0);
 assert.equal(all.filter(n=>n.textContent==='Outstanding requirements').length,0);
 assert.equal(find('d-findings-section-counts')[0].textContent,report.sections[0].blockers+' blockers · '+report.sections[0].reviewItems+' review items');
 assert.ok(find('d-findings-section-track').every(n=>n.children.length===2));
});
test('Consultation progress uses green and the duplicate consultation-status widget is absent',()=>{
 const p=createProject();
 p.requirements.customer={name:'Example',reference:'0001',contact:'Contact',contactNumber:'000 123'};
 for(const key of WORKFLOW_SECTIONS)p.requirements.sections[key].status='complete';
 const {find}=render(p);
 assert.equal(find('d-overview-progress')[0].dataset.tone,'green');
 assert.equal(find('d-handoff-kpis')[0].children[1].dataset.tone,'orange');
 assert.equal(find('d-status-donut').length,0);
 assert.equal(find('d-handoff-status-strip').length,0);
 assert.equal(find('d-findings-section').length,9);
});

test('Brighter dashboard palette is consistent across metrics, charts and warning states',()=>{
 for(const colour of ['#00843d','#00b86b','#dc2626','#ef4444','#F46D35','#f59e0b'])assert.ok(css.includes(colour),colour);
 assert.ok(css.includes('var(--metric-fill,var(--metric))'));
 assert.ok(css.includes('.d-warning::before'));
 assert.ok(css.includes('.d-findings-section-bar[data-severity=review]{background:#F46D35}'));
 assert.ok(css.includes('.d-handoff-dashboard [data-tone=orange]{--metric:#F46D35'));
 assert.ok(finishCss.includes('color:#F46D35'));
 assert.ok(finishCss.includes('background:#F46D35'));
});

test('Redundant consultation status and attention banner are not rendered',()=>{
 const {find,all}=render(createProject());
 assert.equal(find('d-handoff-status').length,0);
 assert.equal(find('d-status-donut').length,0);
 assert.equal(find('d-handoff-status-strip').length,0);
 assert.equal(all.some(n=>String(n.textContent).includes('Consultation requires attention')),false);
 assert.equal(all.some(n=>String(n.textContent).includes('Deployment permitted: No')),false);
});


test('Findings rows use compact spacing, matching severity/title typography and inline muted descriptions',()=>{
 assert.ok(finishCss.includes('.d-review-content .d-findings-section-summary{padding:8px 10px;min-height:42px}'));
 assert.ok(finishCss.includes('.d-review-content .d-findings-item{padding:6px 0}'));
 assert.ok(finishCss.includes('.d-review-content .d-findings-item-heading strong,'));
 assert.ok(finishCss.includes('.d-review-content .d-findings-item-heading .d-handoff-type{'));
 assert.ok(finishCss.includes('font-size:12px;'));
 assert.ok(finishCss.includes('font-weight:650;'));
 assert.ok(finishCss.includes('padding:0;'));
 assert.ok(finishCss.includes('.d-review-content .d-findings-description{'));
 assert.ok(finishCss.includes('flex:1 1 300px;'));
 assert.ok(finishCss.includes('font-weight:400;'));
 assert.ok(finishCss.includes('color:var(--discovery-muted);'));
});
test('Project Scope uses neutral surfaces and preserves category colors in the icons and values',()=>{
 const {find}=render(createProject());
 assert.deepEqual(find('d-handoff-scope')[0].children.map(m=>m.dataset.tone),['blue','blue','teal','teal','violet','violet','orange','orange']);
 assert.match(shellCss,/\.d-handoff-metric \{[^}]*background:var\(--discovery-surface\)/);
 assert.match(shellCss,/\.d-handoff-scope \.d-metric-icon \{[^}]*background:var\(--metric-bg\); color:var\(--metric\)/);
 assert.match(shellCss,/\.d-metric-value \{ color:var\(--metric\)/);
});


test('Overview removes deployment compatibility and renders each finding description inline with its severity and title',()=>{
 const {find,all}=render(createProject());
 assert.equal(find('d-handoff-compatibility').length,0);
 assert.equal(all.some(n=>n.textContent==='Deployment compatibility'),false);
 const items=find('d-findings-item');
 const descriptions=find('d-findings-description');
 assert.ok(items.length>0);
 assert.equal(descriptions.length,items.length);
 for(const item of items){
  assert.equal(item.children.length,1);
  const heading=item.children[0];
  assert.equal(heading.className,'d-findings-item-heading');
  const identity=heading.children.find(n=>n.className==='d-findings-label');
  assert.ok(identity);
  assert.ok(identity.children.some(n=>n.className==='d-handoff-type'));
  assert.ok(identity.children.some(n=>n.tag==='strong'));
  assert.ok(heading.children.some(n=>n.className==='d-findings-description'));
  if(identity.children.some(n=>n.className==='d-handoff-type'&&n.dataset.severity==='blocker')&&!identity.children.some(n=>n.tag==='strong'&&n.textContent==='Consultation status'))
   assert.ok(heading.children.some(n=>n.className==='d-findings-actions'&&n.children.some(b=>b.className==='d-findings-override-button')));
 }
});
test('Project Scope cards center labels and values and use responsive 8/4/2 column layouts',()=>{
 assert.match(shellCss,/\.d-handoff-metric \{[^}]*align-items:center;[^}]*text-align:center/);
 for(const count of [8,4,2])assert.ok(shellCss.includes(`grid-template-columns:repeat(${count},minmax(0,1fr))`));
 assert.match(shellCss,/\.d-handoff-scope \.d-metric-icon \{ position:static; order:-1/);
});
test('Every project scope card is a real link to its destination, without turning handoff counts into links',()=>{
 const {find}=render(createProject());
 const links=find('d-handoff-scope')[0].children;
 assert.deepEqual(links.map(m=>[m.tag,m.href]),[
  ['a','#sites'],['a','#departments'],['a','#users'],['a','#handsets'],
  ['a','#numbers/dids'],['a','#numbers/ports'],['a','#callFlows'],['a','#callFlows']
 ]);
 assert.ok(links.every(m=>m.className.includes('d-scope-link')&&m.children[2].attributes['aria-hidden']==='true'));
 assert.ok(find('d-handoff-kpis')[0].children.every(m=>m.tag==='div'&&!m.href));
 assert.match(shellCss,/\.d-scope-link:focus-visible/);
});

test('Finding descriptions align beneath the section header middle column and wrap on narrow screens',()=>{
 assert.ok(finishCss.includes('grid-template-columns:minmax(0,38%) minmax(0,1fr) auto;'));
 assert.ok(finishCss.includes('.d-review-content .d-findings-label{'));
 assert.ok(finishCss.includes('text-align:left;'));
 assert.ok(finishCss.includes('@media(max-width:850px)'));
 assert.ok(finishCss.includes('grid-column:1/-1;'));
 assert.ok(finishCss.includes('.d-review-content .d-findings-override-button{'));
});

test('Consultation percentage excludes sections with unresolved handoff blockers',()=>{
 const p=createProject();p.requirements.customer={name:'Example',reference:'001',contact:'',contactNumber:''};
 for(const key of WORKFLOW_SECTIONS)p.requirements.sections[key].status='complete';
 const dept={...blankRecord('departments'),name:'Reception'};
 for(const day of Object.values(dept.officeHours.days))Object.assign(day,{status:'unknown',OfficeStart:'',OfficeEnd:'',BreakStart:'',BreakEnd:''});
 p.requirements.records.departments=[dept];
 const report=engineeringReview(p),{find}=render(p);
 assert.equal(report.blockers,1);
 assert.equal(report.summary.complete,8);
 assert.equal(find('d-progress-value')[0].textContent,'89%');
 assert.equal(find('d-handoff-gauge')[0].attributes['aria-valuenow'],'89');
 assert.equal(report.sections.find(s=>s.key==='departments').status,'awaiting-information');
});
