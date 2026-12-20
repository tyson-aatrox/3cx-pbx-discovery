import {renderHandoverDiagram} from './discovery-handover-diagram.js?v=5.1.5';
// Explicit audience allowlists. Reports are standalone, inert HTML; no external assets or scripts.
import {engineeringReview} from './engineering-handoff.js?v=5.3.0';
import {discoveryGraph,refreshReferences,QUEUE_STRATEGIES} from './discovery-flow-model.js?v=4.9.0';
import {blockTypes,slot} from './live-flow-draft-model.js?v=discovery4.8.0';
import {userName,effectiveSite} from './discovery-records.js?v=2.5.0';
import {DAYS} from './discovery-hours.js?v=2.3.0';
import {keyDisplay,keyDestination} from './discovery-blf.js';
import {PORT_TYPE_LABELS} from './discovery-telephony.js?v=3.2.0';
const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const val=v=>v==null||v===''?'Not specified':typeof v==='boolean'?(v?'Yes':'No'):String(v);
const status={'complete':'Complete','in-progress':'In progress','awaiting-information':'Awaiting information','not-started':'Not started'};
const sectionLabels={customer:'Customer details',sites:'Sites',departments:'Departments',users:'Users',handsets:'Handsets',numbers:'Phone numbers',hours:'Operating hours',callFlows:'Call flows',services:'Additional services',actions:'Outstanding actions'};
const reqLabel={unknown:'To be confirmed',port:'Port',retain:'Retain',new:'New'};
const table=(headers,rows,empty='No records documented.')=>rows.length?'<table><thead><tr>'+headers.map(h=>'<th>'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+e(val(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<p class="muted">'+e(empty)+'</p>';
const para=(v)=>'<p>'+e(v)+'</p>';
const section=(title,body)=>'<section><h2>'+e(title)+'</h2>'+body+'</section>';
const fields=rows=>table(['Requirement','Details'],rows);
const strategy=v=>QUEUE_STRATEGIES.find(s=>s.value===v)?.label||(v==='paging'?'Paging':val(v));
const labelNode=n=>n?n.label+(n.number&&n.kind!=='hangup'?' ('+n.number+')':''):'Not assigned';
export function explicitlyDefinedOutputs(n){
 const row=n?.row||{};
 if(n?.kind==='prompts')return [{label:'After prompt',display:'After prompt'}];
 if(n?.kind==='ivrs'){
  const defined=Array.isArray(row.menuOptions)?row.menuOptions.map(o=>({label:'Key '+o.digit,display:'Key '+o.digit+' – '+o.label})): [];
  if(Number.isInteger(row.timeoutSeconds)&&row.timeoutSeconds>0)defined.push({label:'No input',display:'No input ('+row.timeoutSeconds+'s timeout)'});
  if(row.repeatOnInvalid===false)defined.push({label:'Invalid key',display:'Invalid key'});
  return defined;
 }
 // Department, Ring Group and Queue routing conditions are available in the
 // editor, but are not individually defined by discovery component settings.
 return [];
}
const queueFields={ringSeconds:'Ring time (seconds)',maxWaitSeconds:'Maximum wait (seconds)',maxCallers:'Maximum callers',introPrompt:'Introduction prompt',playIntroInFull:'Play introduction in full',musicOnHold:'Music on hold',comfortPromptsEnabled:'Comfort prompts enabled',comfortPromptIntervalSeconds:'Comfort prompt interval (seconds)',announcementMode:'Announcement mode',announcementIntervalSeconds:'Announcement interval (seconds)',wrapUpSeconds:'Wrap-up (seconds)',slaSeconds:'SLA (seconds)',agentAvailabilityNotes:'Agent availability notes',description:'Description'};
const clientFlowModes=[
 {key:'business',title:'Business hours',labels:['Office hours']},
 {key:'afterHours',title:'After hours',labels:['Out of office','Break time']},
 {key:'holidays',title:'Holidays',labels:['Holidays']}
];
function clientFlowDocument(doc,entryId,labels){
 const edges=doc.edges.filter(edge=>{
  const label=slot(edge.label);
  return !['Office hours','Out of office','Break time','Holidays'].includes(label)||labels.includes(label);
 });
 if(!entryId)return {...doc,edges};
 const reachable=new Set([entryId]),pending=[entryId];
 while(pending.length){
  const from=pending.shift();
  for(const edge of edges.filter(item=>item.from===from))if(!reachable.has(edge.to)){reachable.add(edge.to);pending.push(edge.to)}
 }
 return {...doc,nodes:doc.nodes.filter(node=>reachable.has(node.id)),edges:edges.filter(edge=>reachable.has(edge.from)&&reachable.has(edge.to))};
}
export function buildHandover(project,audience){
 if(!['customer','engineering'].includes(audience))throw Error('Select a handover audience.');
 const report=engineeringReview(project);
 if(!report.valid)throw Error('Resolve project validation errors before generating a handover.');
 const internal=audience==='engineering',r=project.requirements,{customer,records,telephony,callFlows,sections}=r;
 const {dids,ports}=telephony,graph=discoveryGraph(records);
 const site=id=>records.sites.find(s=>s.id===id)?.name||'Not assigned',dept=id=>records.departments.find(d=>d.id===id)?.name||'Not assigned',user=id=>{const u=records.users.find(u=>u.id===id);return u?userName(u)+(u.extension?' ('+u.extension+')':''):'Not assigned'};
 const did=id=>dids.find(d=>d.id===id)?.number||'Unallocated new number';
 const mapped=new Map(callFlows.flatMap(f=>f.didIds.map(id=>[id,f.name])));
 const title=internal?'Engineering handover':'Customer solution overview';
 const parts=[];
 parts.push('<header><div class="brand">AATROX COMMUNICATIONS</div><h1>'+e(title)+'</h1><p class="company">'+e(customer.name||'Company not specified')+'</p><p class="meta">Project ticket: '+e(val(customer.reference))+' · Discovery revision '+e(project.revision)+'</p><p class="state">'+(internal?'INTERNAL ENGINEERING DOCUMENT':'FOR CUSTOMER REVIEW')+' · DISCOVERY REQUIREMENTS</p></header>');
 parts.push('<div class="notice">'+e(internal?'Engineering requirements only. Validate against the target PBX and applicable edition before deployment. Deployment is not authorised by this document.':'This document describes the proposed phone system based on discovery. It is for review and confirmation, not evidence that the system has been deployed or accepted.')+'</div>');
 if(internal)parts.push(section('Project identity',fields([['Project ID',project.projectId],['Schema version',project.schemaVersion],['Last saved (UTC)',project.updatedAt],['Engineering handoff',report.ready?(report.overrides?'Ready for engineering review with accepted exceptions':'Ready for engineering review'):'Requires attention'],['Handoff blockers',report.blockers],['Accepted blocker overrides',report.overrides],['Engineering review items',report.reviewItems],['Deployment permitted','No']])));
  if(internal){
   parts.push(section('Customer and scope',fields([['Company',customer.name],['Project ticket',customer.reference],['Site contact',customer.contact],['Site contact number',customer.contactNumber],['Site contact email',customer.contactEmail],['Sites',report.summary.sites],['Departments',report.summary.departments],['Users',report.summary.users],['Handsets',report.summary.handsets],['Phone numbers',report.summary.dids],['Ports',report.summary.ports],['Call flows',report.summary.flows]])));
   parts.push(section('Consultation status',table(['Section','Status'],report.sections.map(s=>[sectionLabels[s.key],status[s.status]]))));
   parts.push(section('Sites',table(['Site','Address','Contact','Notes'],records.sites.map(s=>[s.name,s.address,s.contact,s.notes]))));
  }
 let departments='';
 for(const d of records.departments){
  departments+='<h3>'+e(d.name)+'</h3>'+(internal?fields([['Site',site(d.siteId)],['Time zone',d.officeHours.timezone||'To be confirmed / inherited']]):'');
  departments+=table(['Day','Office hours','Break'],DAYS.map(([key,label])=>{const day=d.officeHours.days[key];return [label,day.status==='open'?day.OfficeStart+' – '+day.OfficeEnd:day.status==='closed'?'Closed':'To be confirmed',day.BreakStart?day.BreakStart+' – '+day.BreakEnd:'None documented']}));
  if(internal&&d.notes)departments+=para(d.notes);
 }
  parts.push(section('Departments and operating hours',departments||para('No departments documented.')));
  if(internal){
   parts.push(section('Users and extensions',table(['User','Extension','Email','Mobile','Department','Site','Notes'],records.users.map(u=>[userName(u),u.extension||'To be allocated',u.email,u.mobile,dept(u.departmentId),site(effectiveSite(records,u)),u.notes]))));
   parts.push(section('Handsets',table(['Make','Model','Qty','Assigned user','Notes'],records.handsets.map(h=>[h.make,h.model,h.quantity,user(h.userId),h.notes]))));
  }else{
   const assignedHandsets=new Map();
   for(const h of records.handsets){
    if(!h.userId)continue;
    const label=[h.make,h.model].filter(Boolean).join(' ')+(h.quantity&&Number(h.quantity)>1?' × '+h.quantity:'');
    assignedHandsets.set(h.userId,[...(assignedHandsets.get(h.userId)||[]),label||'Handset assigned']);
   }
   parts.push(section('Users and assigned handsets',table(['User','Extension','Handset'],records.users.map(u=>[userName(u),u.extension||'To be allocated',(assignedHandsets.get(u.id)||[]).join(', ')||'None assigned']))));
  }
  if(internal)parts.push(section('Phone numbers',table(['Number','Requirement','Main','Outbound caller ID','Call flow','Documented destination','Department','Site','Purpose'],dids.map(d=>[d.number||'To be allocated',reqLabel[d.requirement],d.main,d.outboundCallerId,mapped.get(d.id)||'To be confirmed',d.destination,dept(d.departmentId),site(d.siteId),d.purpose]))));
 let portContent='';
 for(const p of ports){
  portContent+='<h3>'+e(p.name)+'</h3>'+fields([['Numbers',p.didIds.map(did).join(', ')],['Preferred date',p.preferredDate||'To be confirmed'],['Method',p.method==='unknown'?'To be confirmed':p.method],...(internal?[['Port type',PORT_TYPE_LABELS[p.type]],['Provider',p.provider],['Account number',p.accountNumber],['Account holder',p.accountHolder],['Service address',p.serviceAddress],['Dependencies',p.dependencies]]:[])]);
 }
  if(internal&&r.blf.templates.length){
  const content=r.blf.templates.map(t=>section(t.name,para((t.make==='Softclient'?'Softclient Only':t.make+' '+t.model)+' · Assigned to: '+(r.blf.assignments.filter(a=>a.templateId===t.id).map(a=>user(a.userId)).join(', ')||'None'))+table(['Key','Type','Display','Destination'],t.keys.map((k,i)=>[i+1,k.type,keyDisplay(k,records),keyDestination(k,records)])))).join('');
  parts.push(section('BLF templates',content));
 }
  if(internal)parts.push(section('Porting requirements',portContent||para('No ports documented.')));
 let flows='';
  for(const [index,f] of callFlows.entries()){
  const doc=refreshReferences(f.doc,graph),nodes=new Map(doc.nodes.map(n=>[n.id,n]));
   if(!internal){
    for(const mode of clientFlowModes){
     const modeDoc=clientFlowDocument(doc,f.entryId,mode.labels);
     flows+='<h3>'+e(f.name)+' · '+e(mode.title)+'</h3>'+renderHandoverDiagram(modeDoc,{entryId:f.entryId,index:index*10+clientFlowModes.indexOf(mode)});
    }
    continue;
   }
   flows+='<h3>'+e(f.name)+'</h3>'+fields([['Inbound numbers',f.didIds.map(did).join(', ')||'Not assigned'],['Entry point',labelNode(nodes.get(f.entryId))]]);
   flows+=renderHandoverDiagram(doc,{entryId:f.entryId,index});
  flows+=table(['From','Outcome','Destination'],doc.edges.map(edge=>[labelNode(nodes.get(edge.from)),edge.label,labelNode(nodes.get(edge.to))]),'No routes documented.');
  for(const n of doc.nodes){
   const row=n.row,details=[['Type',blockTypes[n.kind]||n.kind]];
   if(n.number&&n.kind!=='hangup')details.push(['Extension',n.number]);
   if(n.kind==='ivrs'&&Array.isArray(row.menuOptions)){
    details.push(['Greeting',row.welcomePrompt],['Menu options',row.menuOptions.map(o=>o.digit+' – '+o.label).join('\n')]);
    if(internal)details.push(['Repeat on invalid input',row.repeatOnInvalid],['Timeout (seconds)',row.timeoutSeconds],['Description',row.description]);
   }
   if(n.kind==='prompts'){
    details.push(['Announcement wording',row.script||'To be confirmed']);
    if(internal)details.push(['Existing audio reference',row.audioReference]);
   }
   if(['ringGroups','pagingGroups','queues'].includes(n.kind)&&Array.isArray(row.memberIds)){
    details.push(['Members',row.memberIds.map(user).join(', ')],['Department',dept(row.departmentId)]);
    if(internal){details.push(['Strategy',strategy(row.strategy)]);if(n.kind==='queues'){for(const [key,label] of Object.entries(queueFields))details.push([label,row[key]])}else details.push(['Ring duration (seconds)',row.ringSeconds]);}
    else if(n.kind==='queues'&&row.introPrompt)details.push(['Introduction announcement',row.introPrompt]);
   }
   if(internal){
    if(['ivrs','ringGroups','pagingGroups','queues','prompts'].includes(n.kind)&&Object.keys(row).length===0)details.push(['Settings','Legacy placeholder – confirm requirements']);
    const missing=explicitlyDefinedOutputs(n).filter(out=>!doc.edges.some(edge=>edge.from===n.id&&slot(edge.label)===out.label)).map(out=>out.display);if(missing.length)details.push(['Unassigned outputs',missing.join(', ')]);
   }
   flows+='<h4>'+e(labelNode(n))+'</h4>'+fields(details);
  }
 }
  if(!internal){
   const groups=new Map();
   for(const f of callFlows){
    const doc=refreshReferences(f.doc,graph);
    for(const n of doc.nodes){
     if(!['queues','ringGroups'].includes(n.kind))continue;
     const key=n.kind+':'+n.label+':'+(n.number||'');
     if(!groups.has(key))groups.set(key,{type:n.kind==='queues'?'Queue':'Ring group',name:labelNode(n),members:Array.isArray(n.row?.memberIds)?n.row.memberIds.map(user):[]});
    }
   }
   parts.push(section('Call flow diagrams',flows||para('No call flows documented.')));
   parts.push(section('Queue and ring group members',table(['Type','Name','Users'],[...groups.values()].map(g=>[g.type,g.name,g.members.filter(Boolean).join(', ')||'No users documented.']),'No queues or ring groups documented.')));
  }else parts.push(section('Call flow requirements',flows||para('No call flows documented.')));
 if(internal){
  parts.push(section('Consultation notes',table(['Section','Notes'],Object.entries(sections).filter(([,s])=>s.notes.trim()).map(([k,s])=>[sectionLabels[k],s.notes]),'No consultation notes documented.')));
  parts.push(section('Engineering findings',table(['Type','Section','Subject','Requirement','Disposition'],report.findings.map(f=>[f.severity==='blocker'?(f.overridden?'Blocker · override accepted':'Blocker'):'Review',sectionLabels[f.section]||f.section,f.subject,f.message,f.overridden?'Accepted exception: '+f.overrideReason+' · '+new Date(f.overrideAt).toISOString():f.severity==='blocker'?'Unresolved':'For engineering confirmation']),'No outstanding findings identified by the discovery review.')));
  parts.push(section('Deployment preparation',para('Use the separate discovery project JSON for machine-readable transfer. Offline and Live configuration mapping is not enabled in this preview. Confirm extensions, carrier requirements, routing, prompts, device provisioning and edition-dependent features before deployment.')));
 }
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+e(title)+'</title><style>*{box-sizing:border-box}body{font:13px/1.5 system-ui,sans-serif;color:#24364c;background:#fff;margin:24px auto;padding:0 20px;max-width:1100px}header{border-bottom:3px solid #F46D35;padding-bottom:16px}.brand{font-weight:800;letter-spacing:1px;color:#c2410c;font-size:12px}h1{font-size:28px;margin:8px 0 4px;color:#172b46}.company{font-size:17px;font-weight:600;margin:0}.meta,.muted{color:#64748b}.state{font-size:11px;font-weight:700;letter-spacing:.5px;color:#475569}.notice{padding:12px;background:#fff7ed;border-left:3px solid #F46D35;margin:16px 0}h2{font-size:17px;color:#172b46;border-bottom:1px solid #dce3ec;padding-bottom:6px;margin:22px 0 10px}h3{font-size:15px;margin:16px 0 8px}h4{font-size:13px;margin:12px 0 6px}table{border-collapse:collapse;width:100%;margin:8px 0 14px;font-size:12px;table-layout:auto}th,td{padding:7px 8px;text-align:left;vertical-align:top;border:1px solid #e2e8f0;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#f1f5f9;color:#334155}p{white-space:pre-wrap;overflow-wrap:anywhere}footer{border-top:1px solid #dce3ec;margin-top:24px;padding-top:10px;color:#64748b;font-size:11px}.handover-flow-diagram{margin:10px 0 16px;border:1px solid #dce3ec;border-radius:7px;background:#fff;padding:8px}.handover-diagram-scroll{overflow:auto}.handover-diagram{display:block;max-width:100%;height:auto;margin:auto;font-family:system-ui,sans-serif}.handover-flow-diagram figcaption{font-size:11px;color:#64748b;margin:6px 4px 0}.handover-diagram-scroll:focus-visible{outline:2px solid #F46D35}@media print{.handover-flow-diagram{break-inside:avoid}.handover-diagram-scroll{overflow:visible}.handover-diagram{max-width:100%;max-height:220mm}.handover-flow-diagram figcaption{font-size:9pt}}@media print{body{max-width:none;margin:0;padding:0;font-size:10pt}h2,h3,h4{break-after:avoid}tr{break-inside:avoid}thead{display:table-header-group}table{font-size:9pt}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}@page{size:A4;margin:14mm}</style></head><body>'+parts.join('')+'<footer>Aatrox Communications · Discovery revision '+e(project.revision)+' · '+(internal?'Internal engineering use':'Customer review copy')+'</footer></body></html>';
 const slug=(customer.name||'project').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'project';
 const base=slug+'-'+audience+'-handover-r'+project.revision;
 return {html,title,filename:base+'.html',pdfFilename:base+'.pdf'};
}
export function handoverEmailDraft(project,audience){
 if(!['customer','engineering'].includes(audience))throw Error('Select a handover audience.');
 const {customer}=project.requirements,internal=audience==='engineering';
 const company=(customer.name||'Customer').trim()||'Customer';
 const ticket=customer.reference?' · Ticket '+customer.reference:'';
 const label=internal?'Engineering handover':'Customer handover';
 const subject='Aatrox Communications | '+label+' | '+company+ticket;
 const body=(internal
  ?[
   'Hi,',
   '',
   'Please find attached the engineering handover for '+company+'.',
   '',
   'The document contains the technical requirements, porting details, call-flow diagrams and routing, internal consultation notes, and outstanding engineering findings. Please review unresolved blockers and accepted exceptions before deployment.',
   '',
   'Regards,',
   'Aatrox Communications'
  ]
  :[
   'Hi,',
   '',
   'Please find attached the customer handover for '+company+'.',
   '',
   'The document summarises the departments, office hours, users, assigned handsets, call-flow diagrams and queue or ring-group memberships. Please review and confirm the documented requirements before deployment planning proceeds.',
   '',
   'Regards,',
   'Aatrox Communications'
  ]).join(String.fromCharCode(10));
 const slug=(customer.name||'project').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'project';
 return {subject,body,pdfFilename:slug+'-'+audience+'-handover-r'+project.revision+'.pdf'};
}
