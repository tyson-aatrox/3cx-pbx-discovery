// Customer-facing, offline, print-ready report. Never render the engineering
// canvas coordinates, raw configuration settings, internal notes or IDs here.
import {DAYS} from './discovery-hours.js?v=2.3.0';
import {discoveryGraph,refreshReferences} from './discovery-flow-model.js?v=5.1.42';
import {slot} from './live-flow-draft-model.js?v=discovery4.8.0';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const muted=t=>'<p class="muted">'+esc(t)+'</p>';
const section=(title,content)=>'<section><h2>'+esc(title)+'</h2>'+content+'</section>';
const staffName=u=>[u?.firstName,u?.lastName].filter(Boolean).join(' ').trim()||'Name to be confirmed';
const friendlyTime=v=>{const [h,m]=v.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+' '+(h<12?'am':'pm')};
const friendlyRange=(a,b)=>friendlyTime(a)+' – '+friendlyTime(b);
const daySignature=d=>JSON.stringify([d.status,d.OfficeStart,d.OfficeEnd,d.BreakStart,d.BreakEnd]);
const scheduleSignature=h=>JSON.stringify([h.timezone,...DAYS.map(([k])=>daySignature(h.days[k]))]);
const daySpan=indices=>{
 const spans=[];
 for(const i of indices){if(spans.length&&spans.at(-1).at(-1)===i-1)spans.at(-1).push(i);else spans.push([i])}
 return spans.map(s=>s.length===1?DAYS[s[0]][1]:DAYS[s[0]][1]+' – '+DAYS[s.at(-1)][1]).join(', ');
};
const timezones={'Australia/Perth':'Perth time','Australia/Sydney':'Sydney time','Australia/Melbourne':'Melbourne time','Australia/Brisbane':'Brisbane time','Australia/Adelaide':'Adelaide time','Australia/Darwin':'Darwin time','Australia/Hobart':'Hobart time','Australia/Eucla':'Eucla time','Australia/Broken_Hill':'Broken Hill time','Australia/Lord_Howe':'Lord Howe time','Australia/Lindeman':'Lindeman time','Pacific/Auckland':'Auckland time','Pacific/Chatham':'Chatham Islands time',UTC:'UTC'};
export function groupOpeningHours(departments){
 const schedules=new Map();
 for(const d of departments){
  const key=scheduleSignature(d.officeHours);
  if(!schedules.has(key))schedules.set(key,{names:[],schedule:d.officeHours});
  schedules.get(key).names.push(d.name);
 }
 return [...schedules.values()].map(({names,schedule})=>{
  const office=new Map(),breaks=new Map();
  for(const [i,[key]] of DAYS.entries()){
   const d=schedule.days[key],k=JSON.stringify([d.status,d.OfficeStart,d.OfficeEnd]);
   if(!office.has(k))office.set(k,{day:d,indices:[]});
   office.get(k).indices.push(i);
   if(d.status==='open'&&d.BreakStart&&d.BreakEnd){
    const bk=JSON.stringify([d.BreakStart,d.BreakEnd]);
    if(!breaks.has(bk))breaks.set(bk,{day:d,indices:[]});
    breaks.get(bk).indices.push(i);
   }
  }
  return {names,timezone:schedule.timezone,office:[...office.values()].map(({day,indices})=>({days:daySpan(indices),hours:day.status==='open'?friendlyRange(day.OfficeStart,day.OfficeEnd):day.status==='closed'?'Closed':'To be confirmed',status:day.status})),breaks:[...breaks.values()].map(({day,indices})=>({days:daySpan(indices),hours:friendlyRange(day.BreakStart,day.BreakEnd)}))};
 });
}
function hoursSection(records){
 const groups=groupOpeningHours(records.departments);
 return section('Departments & opening hours',groups.length?groups.map(g=>'<article class="schedule"><h3>'+g.names.map(esc).join(', ')+'</h3>'+(g.timezone?'<p class="zone">'+esc(timezones[g.timezone]||g.timezone.replaceAll('_',' '))+'</p>':'<p class="zone">Time zone to be confirmed</p>')+'<dl class="schedule-rows">'+g.office.map(r=>'<div><dt>'+esc(r.days)+'</dt><dd class="'+r.status+'">'+esc(r.hours)+'</dd></div>').join('')+g.breaks.map(r=>'<div class="break"><dt>Break · '+esc(r.days)+'</dt><dd>'+esc(r.hours)+'</dd></div>').join('')+'</dl></article>').join(''):muted('No departments have been documented yet.'));
}
function staffSection(records){
 const assigned=new Map();
 for(const h of records.handsets){
  if(!h.userId)continue;
  const label=[h.make,h.model].filter(Boolean).join(' ')||'Phone model to be confirmed';
  if(!assigned.has(h.userId))assigned.set(h.userId,[]);
  assigned.get(h.userId).push(label+(Number(h.quantity)>1?' × '+h.quantity:''));
 }
 return section('Staff & phones',records.users.length?'<table class="staff"><thead><tr><th scope="col">Staff member</th><th scope="col">Assigned phone</th></tr></thead><tbody>'+records.users.map(u=>'<tr><td>'+esc(staffName(u))+'</td><td>'+(assigned.has(u.id)?assigned.get(u.id).map(esc).join('<br>'):'<span class="muted">—</span>')+'</td></tr>').join('')+'</tbody></table>':muted('No staff have been documented yet.'));
}
import {FLOW_PERIODS,periodGraph as customerPeriodGraph} from './discovery-flow-analysis.js?v=5.1.42';
export {customerPeriodGraph};
const periods=new Set(FLOW_PERIODS);
const labels={'Office hours':'During business hours','Out of office':'Outside business hours','Break time':'During a break','Holidays':'On a holiday','After prompt':'After the message','No input':'No option selected','Invalid input':'Unavailable option selected','Invalid key':'Unavailable option selected','No answer':'Nobody answers','No answer / overflow':'Nobody answers / group unavailable','Inbound rule':'Incoming call','DID route':'Incoming call'};
export function customerRouteLabel(node,edge){
 const label=slot(edge.label),option=label.startsWith('Key ')?node.row?.menuOptions?.find(o=>'Key '+o.digit===label):null;
 return label.startsWith('Key ')?'Press '+label.slice(4)+(option?' · '+option.label:''):labels[label]||label;
}
const types={departments:'Department',ivrs:'Welcome menu',ringGroups:'Call answering group',queues:'Call answering group',pagingGroups:'Announcement group',users:'Staff member',prompts:'Recorded message',voicemail:'Voicemail',external:'Forward call to',hangup:'Call ends',trunks:'Incoming call',dids:'Incoming call',rules:'Incoming call'};
const nodeName=n=>n.kind==='hangup'?'Call ends':n.label;
const nodeSubtitle=n=>n.kind==='hangup'?'':types[n.kind]||'Call destination';
const nodeClass=n=>n.kind==='hangup'?'end':n.kind==='prompts'||n.kind==='ivrs'?'message':n.kind==='queues'||n.kind==='ringGroups'||n.kind==='users'?'answer':'neutral';
export function branchesFor(n,graph){
 const grouped=new Map();
 for(const edge of graph.edges.filter(e=>e.from===n.id)){
  if(!grouped.has(edge.to))grouped.set(edge.to,[]);
  grouped.get(edge.to).push(customerRouteLabel(n,edge));
 }
 const result=[...grouped].map(([to,conditions])=>({to,conditions}));
 // Only show expressly configured options that have no connection; don't invent
 // implicit PBX behaviour, and don't show keypad omissions for closed routes.
 const connected=new Set(graph.edges.filter(e=>e.from===n.id).map(e=>slot(e.label)));
 if(n.kind==='ivrs'&&![...connected].some(label=>periods.has(label))&&Array.isArray(n.row?.menuOptions)){
  for(const option of n.row.menuOptions)if(!connected.has('Key '+option.digit))result.push({to:'',conditions:['Press '+option.digit+' · '+option.label]});
  if(Number.isInteger(n.row.timeoutSeconds)&&n.row.timeoutSeconds>0&&!connected.has('No input'))result.push({to:'',conditions:['No option selected']});
  if(n.row.repeatOnInvalid===false&&!connected.has('Invalid input')&&!connected.has('Invalid key'))result.push({to:'',conditions:['Unavailable option selected']});
 }
 if(!result.length&&['departments','prompts','ivrs','rules','dids','trunks'].includes(n.kind))result.push({to:'',conditions:['Next step']});
 return result;
}
const conditions=b=>'<div class="condition">'+b.conditions.map(esc).join('<br>')+'</div>';
const incoming='<div class="incoming">Incoming call</div><div class="stem" aria-hidden="true"></div>';
const missing='<div class="flow-node pending">To be confirmed</div>';
function renderGraph(graph){
 if(!graph.entryId)return muted('No starting point has been documented.');
 const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
 const branchMap=new Map(graph.nodes.map(n=>[n.id,branchesFor(n,graph)]));
 const nameCounts=new Map();
 for(const n of graph.nodes)if(n.kind!=='hangup')nameCounts.set(nodeName(n),(nameCounts.get(nodeName(n))||0)+1);
 const refs=new Map(graph.nodes.map((n,i)=>[n.id,'Step '+(i+1)]));
 const refNeeded=n=>nameCounts.get(nodeName(n))>1;
 const block=(n,showRef=false)=>'<div class="flow-node '+nodeClass(n)+'">'+(showRef?'<span class="step-ref">'+refs.get(n.id)+'</span>':'')+'<strong>'+esc(nodeName(n))+'</strong>'+(nodeSubtitle(n)&&nodeSubtitle(n)!==nodeName(n)?'<span>'+esc(nodeSubtitle(n))+'</span>':'')+'</div>';
 // Tree layout for small diagrams. Shared terminal cards can be repeated;
 // complex graphs use linked steps instead of crossing lines or tiny text.
 let count=0,wide=false;
 const used=new Set();
 function inspect(id,depth,path){
  if(!id)return 1;
  if(path.has(id)||depth>5||++count>12){wide=true;return 1}
  const bs=branchMap.get(id)||[];
  if(used.has(id)&&bs.length){wide=true;return 1}
  if(refNeeded(nodes.get(id)))wide=true;
  used.add(id);
  if(!bs.length)return 1;
  const next=new Set(path).add(id);
  return bs.reduce((sum,b)=>sum+inspect(b.to,depth+1,next),0);
 }
 const leaves=inspect(graph.entryId,0,new Set());
 if(!wide&&leaves<=3){
  function tree(id){
   if(!id)return missing;
   const n=nodes.get(id),bs=branchMap.get(id);
   return block(n)+(bs.length?'<div class="tree-branches '+(bs.length>1?'branched':'single')+'">'+bs.map(b=>'<div class="tree-branch">'+conditions(b)+'<div class="stem" aria-hidden="true"></div>'+tree(b.to)+'</div>').join('')+'</div>':'');
  }
  return '<div class="flow-tree">'+incoming+tree(graph.entryId)+'</div>';
 }
 // Print-safe linked steps: each vertex appears once, every outgoing branch
 // shows its real destination by name and reference, including cycles.
 return '<div class="route-map">'+incoming+'<p class="route-help">Follow the named steps and their destinations.</p>'+graph.nodes.filter((n,i)=>i===0||(branchMap.get(n.id)||[]).length).map(n=>{
  const bs=branchMap.get(n.id);
  return '<article class="route-step">'+block(n,true)+(bs.length?'<div class="route-destinations">'+bs.map(b=>{
   const target=b.to?nodes.get(b.to):null,continues=target&&(branchMap.get(target.id)||[]).length;
   return '<div class="route-destination">'+conditions(b)+'<span class="route-arrow" aria-hidden="true">↓</span>'+(target?'<div class="flow-node '+nodeClass(target)+'">'+(continues?'<span class="step-ref">'+refs.get(target.id)+'</span>':'')+'<strong>'+esc(nodeName(target))+'</strong>'+(continues?'<span>Continue at '+refs.get(target.id)+'</span>':nodeSubtitle(target)?'<span>'+esc(nodeSubtitle(target))+'</span>':'')+'</div>':missing)+'</div>';
  }).join('')+'</div>':'')+'</article>';
 }).join('')+'</div>';
}
const graphKey=g=>JSON.stringify([g.nodes.map(n=>n.id).sort(),g.edges.map(e=>JSON.stringify([e.from,e.to,periods.has(slot(e.label))?'period':e.label])).sort()]);
const linear=g=>g.nodes.length<=5&&g.nodes.every(n=>branchesFor(n,g).length<=1);
const mergePeriodEdges=(a,b)=>({...a,edges:[...new Map([...a.edges,...b.edges].map(e=>[JSON.stringify([e.from,e.to,e.label]),e])).values()]});
function flowSection(flows,graph){
 return section('How incoming calls are answered',flows.length?flows.map(f=>{
  const doc=refreshReferences(f.doc,graph),business=customerPeriodGraph(doc,f.entryId,'Office hours'),after=customerPeriodGraph(doc,f.entryId,'Out of office'),holiday=customerPeriodGraph(doc,f.entryId,'Holidays'),brk=customerPeriodGraph(doc,f.entryId,'Break time');
  // Only show a separate break diagram if a reachable, expressly documented
  // break connection exists. Never combine different time conditions into one path.
  const hasBreak=brk.edges.some(e=>slot(e.label)==='Break time');
  const separateBreak=hasBreak&&graphKey(brk)!==graphKey(after);
  const afterGraph=hasBreak&&!separateBreak?mergePeriodEdges(after,brk):after;
  const compactPair=!separateBreak&&linear(afterGraph)&&linear(holiday);
  const period=(title,kind,content)=>'<div class="period '+kind+'"><h4>'+title+'</h4>'+content+'</div>';
  return '<article class="call-flow"><h3>'+esc(f.name)+'</h3>'+period('Business hours','business',renderGraph(business))+'<div class="'+(compactPair?'period-pair':'period-stack')+'">'+period('After hours','after',renderGraph(afterGraph)+(separateBreak?'<h5>During a break</h5>'+renderGraph(brk):''))+period('Public holidays','holiday',renderGraph(holiday))+'</div>'+'</article>';
 }).join(''):muted('No incoming call flows have been documented yet.'));
}
function groupSection(flows,graph,records){
 const users=new Map(records.users.map(u=>[u.id,u])),groups=new Map();
 for(const f of flows)for(const n of refreshReferences(f.doc,graph).nodes){
  if(!['queues','ringGroups'].includes(n.kind))continue;
  if(!groups.has(n.id))groups.set(n.id,{name:n.label,flows:[f.name],members:(n.row?.memberIds||[]).map(id=>staffName(users.get(id)))});
  else if(!groups.get(n.id).flows.includes(f.name))groups.get(n.id).flows.push(f.name);
 }
 const counts=new Map();
 for(const g of groups.values())counts.set(g.name,(counts.get(g.name)||0)+1);
 const titles=new Map();
 return section('Call answering groups',groups.size?'<div class="group-list">'+[...groups.values()].map(g=>{
  const label=counts.get(g.name)>1?g.name+' · '+g.flows.join(', '):g.name;
  const occurrence=(titles.get(label)||0)+1;titles.set(label,occurrence);
  const title=occurrence>1?label+' ('+occurrence+')':label;
  return '<article class="group"><header><h3>'+esc(title)+'</h3><span>'+g.members.length+' staff</span></header>'+(g.members.length?'<ul>'+g.members.map(m=>'<li>'+esc(m)+'</li>').join('')+'</ul>':muted('Members to be confirmed.'))+'</article>';
 }).join('')+'</div>':muted('No call answering groups have been documented yet.'));
}
const css=`
*{box-sizing:border-box}body{font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#20334a;background:#fff;max-width:1020px;margin:0 auto;padding:28px 30px 20px}h1,h2,h3,h4,h5,p,dl,dd{margin:0}h1{font-size:36px;line-height:1.12;color:#132b42;letter-spacing:-1px;margin:20px 0 8px;overflow-wrap:anywhere}h2{font-size:23px;line-height:1.25;color:#132b42;margin:0 0 16px;padding-bottom:9px;border-bottom:2px solid #e8edf2}h3{font-size:17px;color:#19344d;line-height:1.35;overflow-wrap:anywhere}h4,h5{font-size:14px;line-height:1.3}h5{margin:16px 0 8px;color:#35556e}p{overflow-wrap:anywhere}.cover{border-bottom:3px solid #f47b38;padding:4px 0 20px}.brand{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:.6px;color:#19344d;font-size:15px}.brand-mark{display:inline-flex;align-items:center;justify-content:center;color:white;background:#eb7335;width:34px;height:34px;border-radius:8px;font-size:22px;font-weight:800}.brand small{display:block;color:#526779;font-size:10px;letter-spacing:1.5px;font-weight:600}.company{font-size:22px;font-weight:650;color:#1f3e59;overflow-wrap:anywhere}.meta{font-size:13px;color:#596c7e;margin-top:6px}.review{margin:16px 0 0;padding:11px 14px;background:#fff5eb;border-left:3px solid #eb7335;border-radius:0 6px 6px 0;font-size:14px;color:#593d2a}.muted,.zone{color:#627386}.zone{font-size:13px;margin-top:3px}main>section{margin:30px 0 0}.schedule{border:1px solid #dae3ea;border-radius:10px;padding:13px 16px;margin:0 0 10px}.schedule-rows{margin-top:9px}.schedule-rows>div{display:flex;gap:15px;justify-content:space-between;align-items:start;border-top:1px solid #e8edf2;padding:6px 0;font-size:14px}.schedule-rows dt{flex:1;color:#4d6073;overflow-wrap:anywhere}.schedule-rows dd{text-align:right;font-weight:650;min-width:0;overflow-wrap:anywhere}.schedule-rows .closed{color:#69798a;font-weight:500}.schedule-rows .unknown{color:#925720}.schedule-rows .break dd{font-weight:500}.staff{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px}.staff th,.staff td{padding:8px 12px;text-align:left;vertical-align:top;overflow-wrap:anywhere}.staff th{background:#eaf0f6;color:#203c57;font-weight:650}.staff td{border-bottom:1px solid #e4eaf0}.staff tbody tr:nth-child(even){background:#f8fafc}.staff th:first-child{width:48%}.call-flow{margin:0 0 18px}.call-flow>h3{font-size:19px;margin-bottom:10px;padding:0 0 5px}.period{border:1px solid #d9e3eb;border-radius:8px;padding:12px;margin-bottom:10px}.period h4{padding:8px 10px;margin:-12px -12px 12px;border-radius:7px 7px 0 0;background:#edf6f1;color:#215d42}.period.after h4{background:#edf3fb;color:#284d72}.period.holiday h4{background:#f4edf8;color:#69477d}.period-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start}.flow-tree,.route-map{max-width:100%;text-align:center}.flow-node,.incoming{max-width:340px;margin:0 auto;padding:8px 10px;border-radius:7px;line-height:1.25;overflow-wrap:anywhere}.incoming{background:#18354d;color:white;font-weight:650;max-width:180px;font-size:14px}.flow-node{background:#f3f7fa;border:1px solid #bfcdd9;font-size:14px;color:#233b50}.flow-node strong{display:block;font-weight:650}.flow-node span{display:block;font-size:12px;color:#52667b;margin-top:3px}.flow-node.message{background:#fff4e9;border-color:#ebc8a7}.flow-node.answer{background:#eef6ff;border-color:#b3cbe2}.flow-node.end{background:#f1f3f5;border-color:#ced5dd}.flow-node.pending{background:#fff8e8;border:1px dashed #b88331;color:#76541c;font-size:13px}.stem{height:16px;width:1px;background:#8a9cad;margin:0 auto;position:relative}.stem:after{content:"";position:absolute;left:-3px;bottom:0;width:6px;height:6px;border-bottom:1px solid #8a9cad;border-right:1px solid #8a9cad;transform:rotate(45deg)}.tree-branches{display:flex;align-items:flex-start;gap:0;justify-content:center;position:relative;padding-top:9px}.tree-branch{flex:1 1 0;min-width:0;position:relative;text-align:center;padding:0 4px}.tree-branches.branched>.tree-branch:before{content:"";position:absolute;top:-5px;left:0;right:0;border-top:1px solid #a8b7c5}.tree-branches.branched>.tree-branch:first-child:before{left:50%}.tree-branches.branched>.tree-branch:last-child:before{right:50%}.tree-branches.branched:before{content:"";position:absolute;height:5px;border-left:1px solid #a8b7c5;left:50%;top:0}.condition{font-size:12px;line-height:1.3;color:#53677c;overflow-wrap:anywhere;margin:0 auto;padding:3px 4px;max-width:100%}.route-help{font-size:12px;color:#627386;margin:5px 0 10px}.route-step{text-align:center;border:1px solid #dce4eb;border-radius:8px;margin:0 0 9px;padding:10px;break-inside:avoid}.route-destinations{display:flex;flex-wrap:wrap;gap:7px;margin-top:7px;align-items:stretch;justify-content:center}.route-destination{flex:1 1 125px;max-width:220px;display:flex;flex-direction:column;align-items:stretch;justify-content:space-between;padding:5px;border-top:1px solid #e2e9ef;min-width:0}.route-destination .flow-node{width:100%;padding:7px}.route-arrow{color:#6b8196;line-height:1.2}.step-ref{font-weight:700!important;color:#234a68!important}.group-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}.group{border:1px solid #dce4eb;border-radius:8px;padding:13px 15px;min-width:0}.group header{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;border-bottom:1px solid #e4eaf0;padding-bottom:7px}.group header span{white-space:nowrap;font-size:12px;color:#627386}.group ul{margin:7px 0 0;padding:0;list-style:none;columns:1}.group li{padding:3px 0;font-size:14px;overflow-wrap:anywhere;break-inside:avoid}.group .muted{margin-top:8px;font-size:14px}footer{margin-top:30px;border-top:1px solid #dce4eb;padding:10px 0;color:#627386;font-size:12px}
@media(max-width:560px){body{padding:18px 14px}h1{font-size:29px}.company{font-size:19px}.group-list,.period-pair{grid-template-columns:1fr}.schedule-rows>div{flex-wrap:wrap;gap:3px}.schedule-rows dd{text-align:left}.tree-branches.branched{display:block}.tree-branches.branched:before,.tree-branches.branched>.tree-branch:before{display:none}.tree-branches.branched>.tree-branch{border-left:2px solid #d8e0e8;margin:4px 0 9px;padding-left:8px}.staff th,.staff td{padding:6px 8px}}
@page{size:A4;margin:13mm 14mm}
@media print{body{max-width:none;margin:0;padding:0;font-size:11pt;line-height:1.38}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}h1{font-size:25pt;margin:12px 0 5px}h2{font-size:17pt;margin-bottom:10px}h3{font-size:12pt}h4,h5{font-size:11pt}h2,h3,h4,h5,.group header{break-after:avoid}main>section{margin-top:20px}.cover{padding-bottom:12px}.review{font-size:10pt;margin-top:10px}.brand{font-size:11pt}.company{font-size:16pt}.meta,.zone{font-size:9pt}.schedule{padding:9px 12px}.schedule-rows>div,.staff,.group li{font-size:10.5pt}.staff th,.staff td{padding:5px 8px}thead{display:table-header-group}tr,.schedule-rows>div,.flow-node,.flow-tree,.route-step,.group li{break-inside:avoid}.tree-branches{gap:0}.tree-branch{padding:0 3px}.flow-node{font-size:10.5pt;padding:5px 7px}.flow-node span,.condition{font-size:9.5pt}.incoming{font-size:10.5pt;padding:5px 8px}.stem{height:13px}.period{padding:8px;margin-bottom:8px}.period-pair{break-inside:avoid;gap:8px}.period h4{margin:-8px -8px 8px;padding:6px 8px}.call-flow>h3{font-size:13pt}.group-list{display:block;columns:2;column-gap:10px}.group{margin:0 0 8px;padding:9px;break-inside:avoid}.group:has(li:nth-child(28)){break-inside:auto;column-span:all}.schedule{break-inside:avoid}.schedule:has(.schedule-rows>div:nth-child(12)){break-inside:auto}footer{margin-top:16px}}
`;
export function buildCustomerHandover(project){
 const {customer,records,callFlows}=project.requirements,graph=discoveryGraph(records),title='Your proposed phone system';
 const content=hoursSection(records)+staffSection(records)+flowSection(callFlows,graph)+groupSection(callFlows,graph,records);
 return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+title+'</title><style>'+css+'</style></head><body><header class="cover"><div class="brand"><span class="brand-mark" aria-hidden="true">A</span><div>AATROX<small>COMMUNICATIONS</small></div></div><h1>'+title+'</h1><p class="company">'+esc(customer.name||'Company not specified')+'</p>'+(customer.reference?'<p class="meta">Project reference: '+esc(customer.reference)+'</p>':'')+'<p class="review">Please review the proposed phone system below and let us know if anything needs to change. This is a proposal for your confirmation, not an installed configuration.</p></header><main>'+content+'</main><footer>Aatrox Communications · Customer review copy · Revision '+esc(project.revision)+'</footer></body></html>';
}
