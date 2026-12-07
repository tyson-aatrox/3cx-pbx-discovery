import test from 'node:test';
import assert from 'node:assert/strict';
import {renderHandoverDiagram} from '../public/discovery-handover-diagram.js';
import {connectorGeometry} from '../public/live-flow-draft-model.js';
const a={id:'draft:a',kind:'ivrs',label:'Reception <script>',number:'800',row:{menuOptions:[{digit:'1',label:'Support & sales'},{digit:'2',label:'Accounts'}]},x:-320,y:-150,w:216,h:70};
const b={id:'draft:b',kind:'users',label:'Sample User',number:'0101',row:{email:'private@example.test'},x:250,y:100,w:216,h:70};
const c={id:'draft:c',kind:'prompts',label:'Closed',number:'',row:{script:'Private text',audioReference:'private.wav'},x:-140,y:-450,w:216,h:70};
const edges=[{from:a.id,to:b.id,label:'Key 1'},{from:a.id,to:b.id,label:'Key 2'},{from:a.id,to:c.id,label:'Out of office'}];
test('Saved positions and parallel connector geometry match the canvas and include backward connections',()=>{
 const doc={nodes:[a,b,c],edges},before=structuredClone(doc);
 const svg=renderHandoverDiagram(doc,{entryId:a.id,index:4});
 assert.match(svg,/viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/);
 const [,left,top,w,h]=svg.match(/viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/).map(Number);
 for(const n of doc.nodes){assert.ok(n.x>=left&&n.y>=top&&n.x+n.w<=left+w&&n.y+n.h<=top+h);assert.ok(svg.includes('x="'+n.x+'" y="'+n.y+'" width="216" height="70"'))}
 const geometry=edges.map((edge,i)=>connectorGeometry(a,edge.to===b.id?b:c,i,i===0?-.5:i===1?.5:0));
 for(const g of geometry){
  assert.ok(svg.includes('d="'+g.path+'"'));
  const coords=g.path.match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi).map(Number);
  for(let i=0;i<coords.length;i+=2)assert.ok(coords[i]>=left&&coords[i]<=left+w&&coords[i+1]>=top&&coords[i+1]<=top+h);
 }
 assert.notEqual(geometry[0].path,geometry[1].path);
 assert.match(svg,/Key 1 · Support &amp; sales/);assert.match(svg,/Key 2 · Accounts/);assert.match(svg,/Out of office/);
 assert.match(svg,/marker-end="url\(#handover-arrow-4\)"/);
 assert.match(svg,/Reception &lt;script&gt;/);assert.doesNotMatch(svg,/<script>|private@example.test|private.wav|Private text/);
 assert.deepEqual(doc,before);
});
test('A single isolated block retains a valid viewBox and long names are escaped and bounded',()=>{
 const n={...a,label:'A very long component name with additional detail '.repeat(2)};
 const svg=renderHandoverDiagram({nodes:[n],edges:[]},{entryId:n.id});
 assert.match(svg,/viewBox="[-\d.]+ [-\d.]+ [\d.]+ [\d.]+"/);
 assert.match(svg,/1 components · 0 routes/);
 assert.match(svg,/…/);
 assert.match(svg,/textLength="190"/);
 assert.ok(svg.includes(n.label));
 assert.doesNotMatch(svg,/class="handover-edge"/);
 assert.match(renderHandoverDiagram({nodes:[],edges:[]}),/No canvas components documented/);
});
