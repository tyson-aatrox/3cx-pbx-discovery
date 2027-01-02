import {draftFlowFindings,engineeringReview} from './engineering-handoff.js?v=5.1.44';
import {createFlowDraftEditor} from './discovery-flow-editor.js?v=5.1.44';
import {discoveryGraph,refreshReferences,flowMap,makeFlow,putFlow,PALETTE_KINDS} from './discovery-flow-model.js?v=5.1.44';
import {componentTypes} from './live-flow-component-model.js?v=discovery4.8.0';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function btn(label,fn,cls='d-button'){const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b}
function iconButton(label,path,fn,cls=''){const b=btn('',fn,'d-record-icon '+cls);b.setAttribute('aria-label',label);b.title=label;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',path);svg.append(p);b.append(svg);return b}
const pencil='m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z',trash='M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7';
function field(label,c){const w=el('label',undefined,'d-field');w.append(el('span',label),c);return w}
function select(options,value=''){const s=el('select');for(const [k,label] of options){const o=el('option',label);o.value=k;s.append(o)}s.value=value;return s}
function dialog(title,build,apply){
 const d=el('dialog',undefined,'d-record-dialog d-flow-dialog'),f=el('form'),err=el('p','','d-error'),actions=el('div',undefined,'d-dialog-actions');err.setAttribute('role','alert');
 f.append(el('h2',title));const read=build(f);const save=el('button','Save','d-primary');save.type='submit';actions.append(btn('Cancel',()=>d.close()),save);f.append(err,actions);d.append(f);document.body.append(d);d.addEventListener('close',()=>d.remove());f.addEventListener('submit',e=>{e.preventDefault();try{apply(read());d.close()}catch(e){err.textContent=e.message}});d.showModal();
}
export function createDiscoveryFlowWorkspace(getProject,commit,notify,changed){
 let active=null,query='',page=0;
 const list=$('discoveryFlowList'),header=$('flowInboundHeader');
 const req=()=>getProject().requirements;
 const editor=createFlowDraftEditor((doc,entryId)=>{
  if(!active)throw Error('No active flow');
  const r=req(),next=putFlow(r.callFlows,r.records,r.telephony,{...active,doc,entryId});
  commit(next,{persist:true});
 },()=>{active=null;render();changed()},()=>flowMap(req().callFlows,discoveryGraph(req().records)),(doc,graph)=>active?draftFlowFindings(active,doc,graph,getProject().review.overrides):[]);
 function showHeader(f){
  const r=req(),map=new Map(r.telephony.dids.map(d=>[d.id,d.number||'Not allocated']));
  header.replaceChildren(el('strong',f.name),el('span','Inbound DIDs: '+(f.didIds.map(id=>map.get(id)||'Missing number').join(', ')||'Not yet assigned')));
 }
 function open(f,isNew=false){
  const r=req();active=f;list.hidden=true;header.hidden=false;showHeader(f);
  editor.open(discoveryGraph(r.records),f.entryId,refreshReferences(f.doc,discoveryGraph(r.records)),isNew,f.id);changed();
 }
 function configure(f=null){
  const r=req();
  dialog(f?'Manage call flow':'Create call flow',form=>{
   const name=el('input');name.maxLength=100;name.required=true;name.value=f?.name||'';form.append(field('Call flow name',name));
   if(f){const n=f.doc.nodes.find(n=>n.id===f.entryId);form.append(el('p','Entry point: '+(n?.label||'Not assigned'),'section-note'))}
   const chosen=new Set(f?.didIds||[]),reserved=new Map();
   for(const x of r.callFlows)if(x.id!==f?.id)for(const id of x.didIds)reserved.set(id,x.name);
   const search=el('input');search.type='search';search.placeholder='Search DIDs';search.setAttribute('aria-label','Search DIDs');
   const rows=el('div',undefined,'d-flow-dids'),count=el('p','','section-note');
   const filtered=()=>r.telephony.dids.filter(d=>(d.number+' '+d.destination).toLowerCase().includes(search.value.trim().toLowerCase()));
   function draw(){
    rows.replaceChildren();count.textContent=chosen.size+' selected';
    const ds=filtered();if(!ds.length)rows.append(el('p','No matching DIDs. Numbers may be added later.','section-note'));
    for(const d of ds){const l=el('label'),c=el('input');c.type='checkbox';c.checked=chosen.has(d.id);c.disabled=reserved.has(d.id);c.onchange=()=>{c.checked?chosen.add(d.id):chosen.delete(d.id);count.textContent=chosen.size+' selected'};l.append(c,document.createTextNode((d.number||'Not allocated')+(d.destination?' · '+d.destination:'')+(reserved.has(d.id)?' · Assigned to '+reserved.get(d.id):'')));rows.append(l)}
   }
   const bar=el('div',undefined,'d-flow-did-toolbar');bar.append(search,btn('Select all matching',()=>{for(const d of filtered())if(!reserved.has(d.id))chosen.add(d.id);draw()}),btn('Clear selection',()=>{chosen.clear();draw()}));search.oninput=draw;
   const selection=el('section',undefined,'d-flow-did-selection');selection.append(el('h3','Inbound DIDs'),bar,rows,count);form.append(selection);draw();
   return ()=>{const values={name:name.value.trim(),didIds:[...chosen]};if(f)return {...f,...values};return makeFlow(r.records,values)};
  },next=>{
   const flows=putFlow(r.callFlows,r.records,r.telephony,next);
   if(f){commit(flows);render();changed()}else open(next,true);
  });
 }
 function render(){
  if(editor.isOpen()){list.hidden=true;return}
  list.hidden=false;header.hidden=true;list.replaceChildren();
  const r=req(),report=engineeringReview(getProject()),shell=el('div',undefined,'d-flow-list'),bar=el('div',undefined,'d-record-toolbar'),search=el('input');search.type='search';search.placeholder='Search call flows';search.value=query;search.setAttribute('aria-label','Search call flows');
  bar.append(search,btn('Create call flow',()=>configure(),'d-primary'));shell.append(bar);
  const wrap=el('div',undefined,'d-record-table-wrap'),pager=el('div',undefined,'d-record-pager'),numbers=new Map(r.telephony.dids.map(d=>[d.id,d.number||'Not allocated']));shell.append(wrap,pager);
  function draw(){
   wrap.replaceChildren();pager.replaceChildren();const rows=r.callFlows.filter(f=>[f.name,...f.didIds.map(id=>numbers.get(id)||'')].some(v=>v.toLowerCase().includes(query.toLowerCase())));const pages=Math.max(1,Math.ceil(rows.length/20));page=Math.min(Math.max(0,page),pages-1);
   if(!rows.length)wrap.append(el('p',r.callFlows.length?'No matching call flows.':'No call flows created yet.','d-empty'));
   else{
    const table=el('table',undefined,'d-record-table'),head=el('thead'),hr=el('tr');for(const title of ['Call flow','Entry point','Inbound DIDs','Findings'])hr.append(el('th',title));hr.append(el('th','Actions','d-record-actions'));head.append(hr);table.append(head);const body=el('tbody');
    for(const f of rows.slice(page*20,(page+1)*20)){
     const tr=el('tr'),n=refreshReferences(f.doc,discoveryGraph(r.records)).nodes.find(n=>n.id===f.entryId);for(const v of [f.name,n?.label||'Not assigned',f.didIds.map(id=>numbers.get(id)||'Missing').join(', ')||'Not assigned'])tr.append(el('td',v));
     const findings=report.findings.filter(x=>x.entityId===f.id&&!x.overridden),blockers=findings.filter(x=>x.severity==='blocker').length,reviews=findings.filter(x=>x.severity==='review').length;
     const issues=el('td');const summary=btn(blockers||reviews?[blockers?blockers+' blockers':'',reviews?reviews+' review':''].filter(Boolean).join(' · '):'No outstanding findings',()=>open(f),'d-flow-list-findings');
     summary.dataset.severity=blockers?'blocker':reviews?'review':'clear';issues.append(summary);tr.append(issues);
     const td=el('td',undefined,'d-record-actions'),actions=el('div',undefined,'d-row-actions');
     actions.append(btn('Manage DIDs',()=>configure(f)),iconButton('Edit',pencil,()=>open(f)),iconButton('Delete',trash,()=>{if(!confirm('Delete this call flow? Its DIDs and discovery records will remain.'))return;try{commit(r.callFlows.filter(x=>x.id!==f.id));render();changed()}catch(e){notify(e.message,true)}},'d-delete'));td.append(actions);tr.append(td);body.append(tr);
    }table.append(body);wrap.append(table);
   }
   const prev=btn('Previous',()=>{page--;draw()}),next=btn('Next',()=>{page++;draw()});prev.disabled=page===0;next.disabled=page>=pages-1;pager.append(el('span',rows.length+' of '+r.callFlows.length+' flows'),prev,el('span',(page+1)+' / '+pages),next);
  }
  search.oninput=()=>{query=search.value;page=0;draw()};list.append(shell);draw();
 }
 return {render,openFinding(flowId,nodeId){const f=req().callFlows.find(f=>f.id===flowId);if(!f)return false;if(editor.isOpen()&&!editor.close())return false;open(f);if(nodeId)editor.focusNode(nodeId,true);return true},isOpen:editor.isOpen,leave(){if(!editor.close())return false;active=null;render();return true},reset(){editor.reset();active=null;query='';page=0;render()}};
}
