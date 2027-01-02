import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WORKFLOW_PAGES} from '../public/project-model.js';

const html=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
const shellCss=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');

test('Save and Next remain in the step navigation without manual status controls',()=>{
 assert.match(html,/id="back"/);assert.match(html,/id="save"/);assert.doesNotMatch(html,/id="saveMenuToggle"|SAVE AND SET AS/);
 assert.match(html,/id="next"/);
});

test('top action row contains only project-level actions and hides when unused',()=>{
 assert.match(html,/id="projectActions"/);assert.match(html,/id="new"/);assert.match(html,/id="export"/);assert.match(html,/id="import"/);
 assert.match(js,/\$\('projectActions'\)\.hidden=!showProjectActions/);
 assert.match(js,/page==='overview'\|\|page==='review'/);
 assert.match(css,/#projectActions|\.d-actions\[hidden\]/);
});

test('Save Draft uses a white background and dark text beside the orange Next action',()=>{
 assert.match(css,/\.d-step-nav \.d-save-draft[\s\S]*?background:#fff;color:#111827/);assert.match(css,/\.d-save-menu\[hidden\]\{display:none!important\}/);
 assert.match(css,/\.d-step-actions[\s\S]*?gap:8px/);
 assert.match(html,/id="next".*type="primary"/);
});

test('Project actions are in the heading row, right aligned and hidden outside Overview and Review',()=>{
 assert.match(html,/id="heading"/);assert.match(html,/id="projectActions"/);assert.match(html,/id="new"/);assert.match(html,/id="export"/);assert.match(html,/id="import"/);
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

test('Sidebar completion follows the current findings and Save persists derived status',()=>{
 assert.ok(js.includes("synchronizeSectionStatuses(pruneInactiveOverrides(candidate))"));
 assert.ok(js.includes("d-status-indicator"));assert.ok(js.includes("discovery-record-ui.js?v=2.6.0"));
 assert.ok(js.includes("$('save').addEventListener('click',()=>save({updateStatus:false}))"));
 assert.ok(js.includes("if(direction===1){if(!save({updateStatus:false}))return}"));
});

test('Overview hides the complete step bar, retains section controls and only offers a header Save draft for pending changes',()=>{
 assert.match(html,/id="stepNavigation"[^>]*hidden/);
 assert.match(js,/\$\('stepNavigation'\)\.hidden=page==='overview'/);
 assert.match(shellCss,/\.discovery-step-navigation\[hidden\]\s*\{ display:none!important; \}/);
 assert.match(js,/\$\('saveOverviewDraft'\)\.hidden=page!=='overview'\|\|!dirty/);
 assert.match(html,/id="saveOverviewDraft" hidden/);
 assert.match(html,/document\.getElementById\('save'\)\?\.click\(\)/);
});

test('Import and Export groups all original project transfer actions and invokes the existing handlers',()=>{
 assert.match(html,/id="projectTransferMenu"/);
 assert.match(html,/aria-haspopup="menu" aria-expanded=\{transferOpen\}/);
 assert.match(html,/aria-expanded=\{transferOpen\}/);
 assert.match(html,/menu=\{\{items:transferItems,onClick:/);
 for(const key of ['import','export','downloadCustomerWorkbook','importCustomerWorkbook']){
  assert.ok(html.includes("key:'"+key+"'"));
  assert.ok(html.includes('id="'+key+'"'));
  assert.ok(js.includes("$('"+key+"').addEventListener('click'"));
 }
 assert.match(html,/document\.getElementById\(key\)\?\.click\(\)/);
 assert.ok(!js.includes("['new','import','export','downloadCustomerWorkbook','importCustomerWorkbook']"));
});

test('All sidebar entries, including BLF, have decorative icons and preserve active route semantics',()=>{
 const code=js.slice(js.indexOf('const navIcons='),js.indexOf('function renderNav()'));
 const el=(tag,text,cls)=>({tag,text,cls,children:[],attrs:{},classList:{add(value){this.value=value}},append(...children){this.children.push(...children)},setAttribute(k,v){this.attrs[k]=v}});
 for(const key of [...WORKFLOW_PAGES,'blf']){
  const a=new Function('el','page','key',code+'\nreturn navigationLink(key,key);')(el,key,key);
  assert.equal(a.href,'#'+key);assert.equal(a.attrs['aria-current'],'page');
  assert.equal(a.children[0].attrs['aria-hidden'],'true');
  assert.match(a.children[0].innerHTML,/<svg.*<(?:path|rect|circle)/);
  assert.ok(!a.children[0].innerHTML.includes('undefined'));
  assert.equal(a.children[1].text,key);
 }
 const a=new Function('el','page','key',code+'\nreturn navigationLink(key,key);')(el,'overview','sites');
 assert.equal(a.attrs['aria-current'],undefined);
});

test('Scope number and port shortcuts select the appropriate existing tab, with the call flow leave guard preserved',()=>{
 const code=js.slice(js.indexOf('function hash(){'),js.indexOf("window.addEventListener('hashchange',hash)"));
 function route(value,start,allowLeave=true){
  const location={hash:'#'+value},events=[],flowWorkspace={isOpen:()=>start==='callFlows',leave:()=>allowLeave};
  return new Function('page','location','WORKFLOW_PAGES','flowWorkspace','selectTelephonyView','render','window',code+'\nhash();return page;')(start,location,WORKFLOW_PAGES,flowWorkspace,view=>events.push(view),()=>events.push('render'),{scrollTo:()=>events.push('scroll')});
 }
 assert.equal(route('numbers/dids','overview'),'numbers');
 assert.equal(route('numbers/ports','overview'),'numbers');
 assert.equal(route('numbers/ports','callFlows',false),'callFlows');
 const events=[];
 new Function('page','location','WORKFLOW_PAGES','flowWorkspace','selectTelephonyView','render','window',code+'\nhash();')('overview',{hash:'#numbers/ports'},WORKFLOW_PAGES,{isOpen:()=>false},view=>events.push(view),()=>events.push('render'),{scrollTo:()=>events.push('scroll')});
 assert.deepEqual(events,['ports','render','scroll']);
});
