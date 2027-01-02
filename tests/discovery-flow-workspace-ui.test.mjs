import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const workspace=readFileSync(new URL('../public/discovery-flow-workspace.js',import.meta.url),'utf8');
const flowCss=readFileSync(new URL('../public/discovery-flow.css',import.meta.url),'utf8');
const discoveryCss=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
const discoveryJs=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/discovery.html',import.meta.url),'utf8');

test('Call Flows actions are ordered Manage DIDs, Edit, Delete',()=>{
 const manage=workspace.indexOf("btn('Manage DIDs',()=>configure(f))");
 const edit=workspace.indexOf("iconButton('Edit',pencil,()=>open(f))");
 const del=workspace.indexOf("iconButton('Delete',trash,");
 assert.ok(manage>=0&&edit>manage&&del>edit);
 assert.ok(!workspace.includes("btn('Edit flow'"));
});
test('Call Flows reuses the same pencil and trash SVG paths as Phone Numbers',()=>{
 const telephony=readFileSync(new URL('../public/discovery-telephony-ui.js',import.meta.url),'utf8');
 for(const path of ["m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z","M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"]){
  assert.ok(workspace.includes(path));assert.ok(telephony.includes(path));
 }
 assert.ok(workspace.includes("iconButton('Edit',pencil"));
 assert.ok(workspace.includes("iconButton('Delete',trash"));
 assert.ok(workspace.includes("'d-delete'"));
});
test('Actions header and cells use a fixed-width, right-aligned column',()=>{
 assert.ok(workspace.includes("hr.append(el('th','Actions','d-record-actions'))"));
 assert.ok(workspace.includes("el('td',undefined,'d-record-actions')"));
 assert.ok(flowCss.includes('width:205px;min-width:205px;max-width:205px'));
 assert.ok(flowCss.includes('text-align:right;white-space:nowrap'));
 assert.ok(flowCss.includes('justify-content:flex-end;gap:6px;flex-wrap:nowrap'));
});
test('Icon buttons are centred, 28px, shadow-free and use the shared record-action styling',()=>{
 for(const term of ['.d-record-icon{display:grid;place-items:center;width:28px;height:28px','stroke-linecap:round;stroke-linejoin:round','.d-record-icon.d-delete{color:#c03936}'])assert.ok(discoveryCss.includes(term));
 assert.ok(flowCss.includes('flex:0 0 28px;width:28px;height:28px'));
 assert.ok(flowCss.includes('box-shadow:none'));
});
test('Preview cache references load the updated call-flow workspace and styling',()=>{
 assert.ok(html.includes('Preview 5.1.44'));
 assert.ok(html.includes('discovery-flow.css?v=5.1.38'));
 assert.ok(discoveryJs.includes('discovery-flow-workspace.js?v=5.1.44'));
});

test('React Discovery entry restores specialized flow CSS in both themes',()=>{
 for(const name of ['index.html','discovery.html']){
  const entry=readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
  assert.match(entry,/<body class="pbx-discovery-shell">/);
  assert.ok(entry.includes('pbx-dark-discovery.css?v=5.1.38'));
 }
 for(const selector of ['.live-flow-node','.flow-draft-port','.draft-edge-remove','.flow-node-edit']){
  assert.ok(flowCss.split('{').some(rule=>rule.includes('.pbx-discovery-shell')&&rule.includes(selector)));
 }
 const dark=readFileSync(new URL('../public/pbx-dark-discovery.css',import.meta.url),'utf8');
 assert.ok(dark.includes(':is(.pbx-live-shell,.pbx-discovery-shell) #discoveryFlowMount .flow-node-edit'));
});
test('Call Flows renders its own workspace without an empty generic card',()=>{
 const styles=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 assert.ok(discoveryJs.includes("c.hidden=page==='callFlows'"));
 assert.ok(styles.includes('#content[hidden] { display:none!important; }'));
 assert.ok(styles.includes(' #flowDraftEditor:not([hidden])) > #stepNavigation { display:none!important; }'));
});
