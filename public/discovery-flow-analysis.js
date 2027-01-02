// Shared routing traversal for customer diagrams and engineering diagnostics.
import {slot} from './live-flow-draft-model.js?v=discovery4.8.0';
import {linkedDepartment} from './discovery-flow-model.js?v=5.1.42';
export const FLOW_PERIODS=Object.freeze(['Office hours','Out of office','Break time','Holidays']);
const periods=new Set(FLOW_PERIODS);
const periodNames={'Office hours':'business hours','Out of office':'after hours','Break time':'break time','Holidays':'holidays'};
// Restrict to documented, reachable routes for each individual time condition.
// Never assume that a missing edge means hangup, voicemail, or an implicit route.
export function periodGraph(doc,entryId,period){
 const byId=new Map(doc.nodes.map(n=>[n.id,n]));
 if(!byId.has(entryId))return {entryId:'',nodes:[],edges:[]};
 const outgoing=new Map();
 for(const edge of doc.edges){
  if(!byId.has(edge.from)||!byId.has(edge.to)||edge.kind==='membership')continue;
  if(!outgoing.has(edge.from))outgoing.set(edge.from,[]);
  outgoing.get(edge.from).push(edge);
 }
 const reached=new Set([entryId]),pending=[entryId],edges=[];
 for(let i=0;i<pending.length;i++){
  const candidates=outgoing.get(pending[i])||[];
  // A documented time-condition destination takes priority over the
  // component's ordinary menu, timeout and no-answer routes. Choose it at
  // each reachable component; never mix those routes with its override.
  const timeRoutes=candidates.filter(e=>slot(e.label)===period);
  const selected=timeRoutes.length?timeRoutes:candidates.filter(e=>!periods.has(slot(e.label)));
  for(const edge of selected){
   edges.push(edge);
   if(!reached.has(edge.to)){reached.add(edge.to);pending.push(edge.to)}
  }
 }
 return {entryId,nodes:pending.map(id=>byId.get(id)),edges};
}

// Tarjan's strongly connected components; the validated canvas is bounded
// to 100 blocks. Only selected, reachable edges can create a runtime cycle.
function routingCycles(graph){
 const outgoing=new Map(graph.nodes.map(n=>[n.id,[]]));
 for(const e of graph.edges)outgoing.get(e.from).push(e.to);
 const index=new Map(),low=new Map(),stack=[],onStack=new Set(),cycles=[];
 function visit(id){
  index.set(id,index.size);low.set(id,index.get(id));stack.push(id);onStack.add(id);
  for(const to of outgoing.get(id)){
   if(!index.has(to)){visit(to);low.set(id,Math.min(low.get(id),low.get(to)))}
   else if(onStack.has(to))low.set(id,Math.min(low.get(id),index.get(to)));
  }
  if(index.get(id)!==low.get(id))return;
  const members=[];let next;
  do{next=stack.pop();onStack.delete(next);members.push(next)}while(next!==id);
  if(members.length>1||outgoing.get(id).includes(id)){
   const set=new Set(members);
   cycles.push({ids:members.sort(),hasExit:members.some(id=>outgoing.get(id).some(to=>!set.has(to)))});
  }
 }
 for(const id of outgoing.keys())if(!index.has(id))visit(id);
 return cycles;
}
export function analyzeFlow(flow,doc,referenceGraph){
 const findings=[],byId=new Map(doc.nodes.map(n=>[n.id,n]));
 if(!byId.has(flow.entryId))return findings; // existing entry-point blocker
 const add=(severity,node,message,field='',route='')=>findings.push({severity,section:'callFlows',subject:flow.name+' · '+node.label,message,entityType:'flow',entityId:flow.id,nodeId:node.id,field,route});
 const graphs=new Map(FLOW_PERIODS.map(period=>[period,periodGraph(doc,flow.entryId,period)]));
 const reached=new Set([...graphs.values()].flatMap(g=>g.nodes.map(n=>n.id)));
 const structural=new Set([flow.entryId]),pending=[flow.entryId];
 for(let i=0;i<pending.length;i++)for(const e of doc.edges)if(e.kind!=='membership'&&e.from===pending[i]&&byId.has(e.to)&&!structural.has(e.to)){structural.add(e.to);pending.push(e.to)}
 for(const n of doc.nodes)if(!reached.has(n.id))add('review',n,structural.has(n.id)?'Block is not reachable during any documented time condition. Check the upstream routes.':'Block is not reachable from this flow’s entry point. Confirm intended use.');
 // A downstream override cannot execute if an upstream time gate bypasses it.
 for(const e of doc.edges){
  const period=slot(e.label),g=graphs.get(period);
  if(!g||e.kind==='membership'||g.edges.includes(e)||!byId.has(e.from)||!byId.has(e.to))continue;
  add('review',byId.get(e.from),'The '+periodNames[period]+' route to '+byId.get(e.to).label+' cannot be reached from the entry point. Check upstream routing, especially the Department’s time conditions.');
 }
 // Require explicit destinations on reachable department gates. A break is
 // applicable only for a confirmed configured break.
 for(const [period,g] of graphs)for(const n of g.nodes){
  if(n.kind!=='departments')continue;
  if(period==='Break time'){
   const department=linkedDepartment(n,referenceGraph);
   if(!Object.values(department?.officeHours?.days||{}).some(d=>d.status==='open'&&d.BreakStart&&d.BreakEnd))continue;
  }
  if(!g.edges.some(e=>e.from===n.id&&slot(e.label)===period))add('blocker',n,'No '+periodNames[period]+' destination is documented. Connect the Department’s '+period+' output to the intended destination.','route',period);
 }
 const cycles=new Map();
 for(const [period,g] of graphs)for(const cycle of routingCycles(g)){
  const key=JSON.stringify(cycle.ids);
  if(!cycles.has(key))cycles.set(key,{ids:cycle.ids,periods:[],closed:[]});
  const group=cycles.get(key);group.periods.push(periodNames[period]);if(!cycle.hasExit)group.closed.push(periodNames[period]);
 }
 for(const cycle of cycles.values()){
  const nodes=cycle.ids.map(id=>byId.get(id));
  add('review',nodes[0],'Possible routing loop during '+cycle.periods.join(', ')+': '+nodes.map(n=>n.label).join(', ')+'. '+(cycle.closed.length?'No documented route leaves this group of components during '+cycle.closed.join(', ')+'. Confirm callers can exit or be answered.':'A route leaves the loop; confirm that returning to an earlier component is intentional.'));
 }
 return findings;
}
