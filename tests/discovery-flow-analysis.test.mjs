import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptanceProject} from './fixtures/acceptance-project.mjs';
import {analyzeFlow,periodGraph} from '../public/discovery-flow-analysis.js';
import {engineeringReview} from '../public/engineering-handoff.js';
import {flowHandoffIssues,flowRequirementFindings,discoveryGraph,putFlow,configurePrompt,routeDestination} from '../public/discovery-flow-model.js';
import {createDraftHistory} from '../public/live-flow-draft-model.js';
import {persistDraft,parseProject,withFindingOverride,findingKey} from '../public/project-model.js';
import {customerPeriodGraph} from '../public/discovery-customer-handover.js';
import {readFileSync} from 'node:fs';

const fixture=()=>{const p=acceptanceProject('simple'),r=p.requirements,f=r.callFlows[0];return {p,r,f,h:createDraftHistory(f.doc,f.id),ivr:f.doc.nodes.find(n=>n.kind==='ivrs'),end:f.doc.nodes.find(n=>n.kind==='hangup')}};
const save=({p,r,f,h})=>{r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});let raw;persistDraft(p,v=>raw=v,{dirty:true});return parseProject(raw)};
const findings=p=>engineeringReview(p).findings.filter(f=>f.section==='callFlows');
const remove=(h,e)=>h.disconnect(e.from,e.to,e.label,e.kind);
for(const size of ['simple','medium','complex'])test(size+' valid acceptance flow has no new routing findings',()=>{
 const p=acceptanceProject(size),before=structuredClone(p);
 assert.deepEqual(findings(p),[]);
 assert.deepEqual(p,before);
});
test('Holiday and after-hours overrides behind an office-only IVR are identified, and corrected routes clear the warnings after save/reload',()=>{
 const x=fixture(),{f,h,ivr,end}=x;
 h.connect(ivr.id,end.id,'Holidays');h.connect(ivr.id,end.id,'Out of office');
 const saved=save(x),warnings=findings(saved).filter(f=>f.message.includes('cannot be reached'));
 assert.equal(warnings.length,2);assert.ok(warnings.every(w=>w.entityId===f.id&&w.nodeId===ivr.id&&w.severity==='review'));
 assert.ok(warnings.some(w=>w.message.includes('holidays')));assert.ok(warnings.some(w=>w.message.includes('after hours')));
 assert.ok(!customerPeriodGraph(h.doc,f.entryId,'Holidays').nodes.some(n=>n.id===ivr.id));
 for(const e of h.doc.edges.filter(e=>e.from===ivr.id&&['Holidays','Out of office'].includes(e.label)))remove(h,e);
 remove(h,h.doc.edges.find(e=>e.from===f.entryId&&e.label==='Holidays'));h.connect(f.entryId,end.id,'Holidays');
 const fixed=save(x);assert.ok(!findings(fixed).some(w=>w.message.includes('cannot be reached')));
 assert.deepEqual(customerPeriodGraph(fixed.requirements.callFlows[0].doc,f.entryId,'Holidays').nodes.map(n=>n.id),[f.entryId,end.id]);
});
test('An IVR holiday override works when the Department sends holidays to that IVR',()=>{
 const x=fixture(),{h,f,ivr,end}=x;
 remove(h,h.doc.edges.find(e=>e.from===f.entryId&&e.label==='Holidays'));
 h.connect(f.entryId,ivr.id,'Holidays');h.connect(ivr.id,end.id,'Holidays');
 const saved=save(x);assert.ok(!findings(saved).some(w=>w.message.includes('cannot be reached')));
 assert.deepEqual(periodGraph(h.doc,f.entryId,'Holidays'),customerPeriodGraph(h.doc,f.entryId,'Holidays'));
 assert.deepEqual(periodGraph(h.doc,f.entryId,'Holidays').nodes.map(n=>n.id),[f.entryId,ivr.id,end.id]);
});
test('All missing department destinations default to End Call without changing saved routes',()=>{
 const x=fixture(),{h,f,r}=x;
 for(const e of h.doc.edges.filter(e=>e.from===f.entryId))remove(h,e);
 const saved=save(x),flow=saved.requirements.callFlows[0],node=flow.doc.nodes.find(n=>n.id===f.entryId);
 assert.ok(!findings(saved).some(w=>w.severity==='blocker'));
 for(const period of ['Office hours','Out of office','Break time','Holidays']){
  assert.deepEqual(routeDestination(flow.doc,node,period),{label:'End Call',defaulted:true});
  const graph=periodGraph(flow.doc,flow.entryId,period);
  assert.deepEqual(graph.nodes.map(n=>n.kind),['departments','hangup']);
  assert.equal(graph.edges.length,1);assert.equal(graph.edges[0].defaulted,true);
 }
 assert.equal(flow.doc.edges.filter(e=>e.from===f.entryId).length,0);
 assert.ok(!flow.doc.nodes.some(n=>n.defaulted));
});
test('IVR and answering group fallbacks are valid, overrideable, and restored on disconnect',()=>{
 const x=fixture(),{h,f,ivr,end}=x;
 const queue=h.doc.nodes.find(n=>n.kind==='queues'),ring=h.doc.nodes.find(n=>n.kind==='ringGroups');
 const pairs=[[ivr,'No input','End Call'],[ivr,'Invalid input','Repeat Prompt'],[queue,'No answer / overflow','End Call'],[ring,'No answer','End Call']];
 for(const [node,label] of pairs)remove(h,h.doc.edges.find(e=>e.from===node.id&&e.label===label));
 const saved=save(x),flow=saved.requirements.callFlows[0];
 assert.equal(findings(saved).filter(w=>w.severity==='blocker').length,0);
 const graph=periodGraph(flow.doc,f.entryId,'Office hours');
 for(const [node,label,destination] of pairs){
  assert.deepEqual(routeDestination(flow.doc,node,label),{label:destination,defaulted:true});
  const edge=graph.edges.find(e=>e.from===node.id&&e.label===label);
  assert.ok(edge.defaulted);assert.equal(graph.nodes.find(n=>n.id===edge.to).label,destination);
 }
 assert.ok(!findings(saved).some(w=>w.message.includes('Possible routing loop')));
 h.connect(ivr.id,end.id,'Invalid input');
 assert.deepEqual(routeDestination(h.doc,ivr,'Invalid input'),{label:end.label,defaulted:false});
 assert.equal(periodGraph(h.doc,f.entryId,'Office hours').edges.find(e=>e.from===ivr.id&&e.label==='Invalid input').to,end.id);
 h.undo();assert.equal(routeDestination(h.doc,ivr,'Invalid input').label,'Repeat Prompt');
 h.redo();assert.equal(routeDestination(h.doc,ivr,'Invalid input').defaulted,false);
 remove(h,h.doc.edges.find(e=>e.from===ivr.id&&e.label==='Invalid input'));
 assert.equal(routeDestination(h.doc,ivr,'Invalid input').defaulted,true);
});
test('Existing incomplete menu blockers retain original keys and become navigable without duplication',()=>{
 const x=fixture(),{h,ivr}=x;remove(h,h.doc.edges.find(e=>e.from===ivr.id&&e.label==='Key 1'));
 const p=save(x),requirements=flowRequirementFindings(p.requirements.callFlows),strings=flowHandoffIssues(p.requirements.callFlows);
 assert.deepEqual(requirements.map(f=>f.message),strings);
 const problems=findings(p).filter(w=>w.message.includes('option 1 has no destination'));
 assert.equal(problems.length,1);const w=problems[0];
 assert.equal(w.nodeId,ivr.id);assert.equal(w.id,findingKey({severity:'blocker',section:'callFlows',subject:'Call flow requirements',message:w.message}));
 const overridden=withFindingOverride(p,w,'Customer will confirm later.');assert.ok(findings(overridden).find(f=>f.id===w.id).overridden);
});
test('Disconnected components have source links and removing them clears their findings',()=>{
 const x=fixture(),id=x.h.add('hangup',500,700);const p=save(x);
 assert.ok(findings(p).some(f=>f.nodeId===id&&f.message.includes('not reachable')));
 x.h.remove(id);assert.ok(!findings(save(x)).some(f=>f.nodeId===id));
});
test('A menu loop with an exit is a review item, not a blocker',()=>{
 const x=fixture(),{h,ivr}=x,queue=h.doc.nodes.find(n=>n.kind==='queues');
 remove(h,h.doc.edges.find(e=>e.from===queue.id&&e.label==='No answer / overflow'));h.connect(queue.id,ivr.id,'No answer / overflow');
 const warnings=findings(save(x)).filter(f=>f.message.includes('Possible routing loop'));
 assert.equal(warnings.length,1);assert.equal(warnings[0].severity,'review');assert.match(warnings[0].message,/business hours.*route leaves the loop/);
});
test('Closed prompt loops terminate analysis and flag missing escape routes',()=>{
 const x=fixture(),{h,f}=x,a=h.add('prompts',600,600),b=h.add('prompts',900,600);
 for(const [id,name] of [[a,'First message'],[b,'Second message']])h.importDocument(configurePrompt(h.doc,id,{name,script:'Message',audioReference:''}));
 remove(h,h.doc.edges.find(e=>e.from===f.entryId&&e.label==='Holidays'));
 h.connect(f.entryId,a,'Holidays');h.connect(a,b,'After prompt');h.connect(b,a,'After prompt');
 const loops=findings(save(x)).filter(w=>w.message.includes('Possible routing loop'));
 assert.equal(loops.length,1);assert.match(loops[0].message,/holidays.*No documented route leaves/);
});
test('Mutually exclusive time-condition edges cannot produce a runtime loop',()=>{
 const doc={nodes:[{id:'a',kind:'ivrs',label:'A'},{id:'b',kind:'ivrs',label:'B'},{id:'end',kind:'hangup',label:'End Call'}],edges:[{from:'a',to:'b',label:'Holidays'},{from:'b',to:'a',label:'Out of office'},{from:'a',to:'end',label:'No input'},{from:'b',to:'end',label:'No input'}]};
 const result=analyzeFlow({id:'test',name:'Test',entryId:'a'},doc,{});
 assert.ok(!result.some(w=>w.message.includes('Possible routing loop')));
 assert.ok(result.some(w=>w.nodeId==='b'&&w.message.includes('cannot be reached')));
});
test('Membership edges never make a block reachable as a call destination',()=>{
 const doc={nodes:[{id:'a',kind:'queues',label:'Queue'},{id:'b',kind:'users',label:'Member'}],edges:[{from:'a',to:'b',kind:'membership',label:'Member'}]};
 const g=periodGraph(doc,'a','Holidays');assert.deepEqual(g.nodes.map(n=>n.kind),['queues','hangup']);assert.ok(!g.nodes.some(n=>n.id==='b'));
 assert.ok(analyzeFlow({id:'f',name:'Flow',entryId:'a'},doc,{}).some(f=>f.nodeId==='b'&&f.message.includes('not reachable')));
});
test('Finding navigation opens the relevant saved flow and centers the selected component',()=>{
 const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
 assert.match(read('discovery.js'),/flowWorkspace.openFinding\(finding.entityId,finding.nodeId\)/);
 assert.match(read('discovery-flow-workspace.js'),/open\(f\);if\(nodeId\)editor.focusNode\(nodeId,true\)/);
 assert.match(read('discovery-flow-editor.js'),/function focusNode\(id,edit=false\)/);
});
