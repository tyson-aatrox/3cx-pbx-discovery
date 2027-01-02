// Customer approval is an operator-recorded confirmation, not an e-signature.
// Full validated schema-19 snapshots preserve the exact approved requirements.
import {builderProject,revise,APPROVAL_LIMIT,validateProject} from './project-model.js?v=5.1.43';
import {engineeringReview} from './engineering-handoff.js?v=5.1.43';
import {discoveryGraph,refreshReferences} from './discovery-flow-model.js?v=5.1.43';
import {groupOpeningHours,customerPeriodGraph,branchesFor} from './discovery-customer-handover.js?v=5.1.43';
import {hasApplicableBreak} from './discovery-flow-analysis.js?v=5.1.43';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const sorted=items=>[...items].sort((a,b)=>String(JSON.stringify(canonical(a))).localeCompare(JSON.stringify(canonical(b))));
const without=(o,...keys)=>Object.fromEntries(Object.entries(o).filter(([k])=>!keys.includes(k)));
const staffName=u=>[u?.firstName,u?.lastName].filter(Boolean).join(' ').trim()||'Name to be confirmed';
const sectionLabels={customer:'Customer details',sites:'Sites',departments:'Departments',users:'Users',handsets:'Handsets',numbers:'Phone numbers',hours:'Operating hours',callFlows:'Call flows',services:'Additional services',actions:'Outstanding actions'};
const labels={officeHours:'Opening hours',siteId:'Site',departmentId:'Department',userId:'Assigned user',templateId:'BLF template',didIds:'Phone number assignments',entryId:'Starting point',doc:'Components / routes',firstName:'First name',lastName:'Last name',keys:'Programmable keys',status:'Completion status',notes:'Consultation notes',memberIds:'Members'};
const human=k=>labels[k]||k.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase());
const named=(category,id,name,data)=>({key:category+':'+id,category,name,data});
function engineeringItems(p){
 const {customer,records,telephony,callFlows,blf,sections}=p.requirements,items=[];
 items.push(named('Customer details','customer',customer.name||'Customer',customer));
 for(const [k,v] of Object.entries(sections))items.push(named('Consultation',k,sectionLabels[k],without(v,'status')));
 for(const [k,rows] of Object.entries(records))for(const row of rows){
  const title=k==='users'?staffName(row):k==='handsets'?row.make+' '+row.model:row.name;
  items.push(named(sectionLabels[k],row.id,title,without(row,'id')));
 }
 for(const d of telephony.dids)items.push(named('Phone numbers',d.id,d.number||'New number request',without(d,'id')));
 for(const port of telephony.ports)items.push(named('Ports',port.id,port.name,{...without(port,'id'),didIds:sorted(port.didIds)}));
 for(const f of callFlows){
  const doc=f.doc;
  items.push(named('Call flows',f.id,f.name,{...without(f,'id','doc','didIds'),didIds:sorted(f.didIds),doc:{...doc,nodes:sorted(doc.nodes.map(n=>without(n,'x','y','w','h'))),edges:sorted(doc.edges)}}));
 }
 for(const t of blf.templates)items.push(named('BLF templates',t.id,t.name,without(t,'id')));
 for(const a of blf.assignments)items.push(named('BLF assignments',a.userId,staffName(records.users.find(u=>u.id===a.userId)),a));
 for(const o of p.review.overrides)items.push(named('Accepted exceptions',o.findingId,o.subject,o));
 return items;
}
// Customer comparison uses only explicit customer-facing fields. It does not
// serialize internal notes, contact details, numbers, IDs, settings, or evidence.
function customerItems(p){
 const {customer,records,callFlows}=p.requirements,graph=discoveryGraph(records),items=[];
 items.push(named('Customer details','name','Company',{Company:customer.name||'Not specified'}));
 for(const d of records.departments){
  const g=groupOpeningHours([d])[0];
  items.push(named('Departments & opening hours',d.id,d.name,{'Department':d.name,'Time zone':g.timezone||'To be confirmed','Opening hours':g.office.map(o=>o.days+': '+o.hours),'Breaks':g.breaks.map(o=>o.days+': '+o.hours)}));
 }
 const assigned=new Map();
 for(const h of records.handsets)if(h.userId){
  const phones=assigned.get(h.userId)||[];phones.push([h.make,h.model].filter(Boolean).join(' ')+(h.quantity>1?' × '+h.quantity:''));assigned.set(h.userId,phones);
 }
 for(const u of records.users)items.push(named('Staff & phones',u.id,staffName(u),{'Staff member':staffName(u),'Assigned phones':sorted(assigned.get(u.id)||[])}));
 const groups=new Map(),users=new Map(records.users.map(u=>[u.id,u]));
 const periodLabels={'Office hours':'Business hours','Out of office':'After hours','Holidays':'Public holidays','Break time':'Break time'};
 const name=n=>n?.kind==='hangup'?'Call ends':n?.kind==='repeatPrompt'?'Repeat greeting':n?.label||'To be confirmed';
 for(const f of callFlows){
  const doc=refreshReferences(f.doc,graph),byId=new Map(doc.nodes.map(n=>[n.id,n]));
  items.push(named('Call flows',f.id,f.name,{'Call flow':f.name,'Starting point':name(byId.get(f.entryId))}));
  for(const [period,label] of Object.entries(periodLabels)){
   const route=customerPeriodGraph(doc,f.entryId,period);
   if(period==='Break time'&&!hasApplicableBreak(route,graph))continue;
   const effectiveNodes=new Map(route.nodes.map(n=>[n.id,n]));
   for(const n of route.nodes){
    const branches=branchesFor(n,route);
    if(!branches.length)continue;
    const descriptions=branches.flatMap(b=>b.conditions.map(c=>c+' → '+name(effectiveNodes.get(b.to))));
    items.push(named('Call flows',JSON.stringify([f.id,period,n.id]),f.name+' · '+label+' · '+name(n),{'Destination':sorted(descriptions)}));
   }
  }
  for(const n of doc.nodes)if(['queues','ringGroups'].includes(n.kind)){
   if(!groups.has(n.id))groups.set(n.id,{name:n.label,flows:[],members:sorted((n.row?.memberIds||[]).map(id=>staffName(users.get(id))))});
   const g=groups.get(n.id);if(!g.flows.includes(f.name))g.flows.push(f.name);
  }
 }
 for(const [id,g] of groups)items.push(named('Call answering groups',id,g.name+' · '+g.flows.join(', '),{'Group name':g.name,'Staff members':g.members,'Call flows':sorted(g.flows)}));
 return items;
}
function compareItems(before,after,customer=false){
 const old=new Map(before.map(x=>[x.key,x])),next=new Map(after.map(x=>[x.key,x])),changes=[];
 for(const key of new Set([...old.keys(),...next.keys()])){
  const a=old.get(key),b=next.get(key);
  if(a&&b&&equal(a.data,b.data))continue;
  const fields=[...new Set([...Object.keys(a?.data||{}),...Object.keys(b?.data||{})])].filter(k=>!equal(a?.data[k],b?.data[k]));
  const details=customer?fields.map(k=>({field:k,before:a?.data[k],after:b?.data[k]})):fields.map(human);
  changes.push({category:(b||a).category,name:(b||a).name,type:!a?'Added':!b?'Removed':'Changed',details});
 }
 return changes;
}
export function compareApproval(project,approval){
 if(!approval)return {customer:[],engineering:[],changed:false};
 const engineering=compareItems(engineeringItems(approval.snapshot),engineeringItems(project));
 const customer=compareItems(customerItems(approval.snapshot),customerItems(project),true);
 return {customer,engineering,changed:engineering.length>0||customer.length>0};
}
export function approvalStatus(project){
 const latest=project.approvals?.at(-1);
 if(!latest)return {state:'pending',latest:null};
 const comparison=compareApproval(project,latest);
 return {state:latest.withdrawal?'withdrawn':comparison.changed?'changed':'approved',latest,comparison};
}
export function recordApproval(project,{approver,approvalDate,recordedBy,reference,confirmed},{now=new Date().toISOString(),id=crypto.randomUUID()}={}){
 const errors=validateProject(project);if(errors.length)throw Error(errors.join('; '));
 if(!confirmed)throw Error('Confirm that this exact saved revision was approved by the customer.');
 if(!engineeringReview(project).ready)throw Error('Resolve or accept the outstanding blockers and complete the consultation before recording approval.');
 if(project.approvals.length>=APPROVAL_LIMIT)throw Error('Approval history is full. Export the project to preserve the audit history before arranging an archive.');
 if(approvalStatus(project).state==='approved')throw Error('The current requirements are already approved.');
 const snapshot=builderProject(project);
 const entry={id,approver:String(approver??'').trim(),approvalDate,recordedBy:String(recordedBy??'').trim(),reference:String(reference??'').trim(),recordedAt:now,snapshot,withdrawal:null};
 if(!entry.approver||!entry.recordedBy||!entry.reference||!entry.approvalDate)throw Error('Enter the approver, approval date, recorded by and evidence reference.');
 return revise({...project,approvals:[...project.approvals,entry]},now);
}
export function withdrawApproval(project,{recordedBy,reason},{now=new Date().toISOString()}={}){
 const latest=project.approvals?.at(-1);
 if(!latest||latest.withdrawal)throw Error('No active approval to withdraw.');
 const withdrawal={recordedBy:String(recordedBy??'').trim(),reason:String(reason??'').trim(),recordedAt:now};
 if(!withdrawal.recordedBy||!withdrawal.reason)throw Error('Enter your name and the reason for withdrawing approval.');
 return revise({...project,approvals:[...project.approvals.slice(0,-1),{...latest,withdrawal}]},now);
}
export function approvedRequirements(project,approvalId){
 const errors=validateProject(project);if(errors.length)throw Error(errors.join('; '));
 const latest=project.approvals.at(-1);
 if(!latest||latest.id!==approvalId||latest.withdrawal)throw Error('Select the latest active approval for engineering export.');
 const snapshot=structuredClone(latest.snapshot);
 const check={...snapshot,schemaVersion:20,approvals:[]};
 if(!engineeringReview(check).ready)throw Error('The approved snapshot contains unresolved requirements. Review the approval before exporting.');
 return snapshot;
}
export const displayValue=v=>v===undefined?'—':Array.isArray(v)?(v.length?v.join('\n'):'None'):String(v||'Not specified');
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function buildCustomerChanges(project,approval){
 if(!approval)throw Error('No approved revision selected.');
 const changes=compareApproval(project,approval).customer,groups=new Map();
 for(const c of changes){if(!groups.has(c.category))groups.set(c.category,[]);groups.get(c.category).push(c)}
 const rows=[...groups].map(([category,items])=>'<section><h2>'+esc(category)+'</h2>'+items.map(c=>'<article><h3>'+esc(c.name)+' <span class="'+c.type.toLowerCase()+'">'+esc(c.type)+'</span></h3><table><thead><tr><th>Item</th><th>Approved</th><th>Proposed</th></tr></thead><tbody>'+c.details.map(d=>'<tr><th>'+esc(d.field)+'</th><td>'+esc(displayValue(d.before))+'</td><td>'+esc(displayValue(d.after))+'</td></tr>').join('')+'</tbody></table></article>').join('')+'</section>').join('');
 const name=project.requirements.customer.name||'Customer',slug=name.replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'project',filename=slug+'-changes-r'+approval.snapshot.revision+'-to-r'+project.revision;
 const css='*{box-sizing:border-box}body{font:15px/1.45 system-ui,sans-serif;color:#183149;max-width:980px;margin:0 auto;padding:32px}header{border-bottom:2px solid #ed7836;padding-bottom:18px}header strong{color:#ed7836;font-size:13px;letter-spacing:1px}h1{font-size:30px;margin:8px 0}h2{font-size:20px;border-bottom:1px solid #dde4ea;padding-bottom:8px}h3{font-size:15px;margin:0 0 9px;overflow-wrap:anywhere}article{border:1px solid #dde4ea;border-radius:8px;padding:13px;margin-bottom:10px;break-inside:avoid}table{border-collapse:collapse;width:100%;table-layout:fixed}td,th{border-top:1px solid #e9edf2;padding:8px;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}thead{background:#f5f7fa}th:first-child{width:23%}h3 span{font-size:12px;font-weight:600;margin-left:8px}.added{color:#137c43}.removed{color:#b42318}.changed{color:#ad5e06}p{overflow-wrap:anywhere}@page{size:A4;margin:14mm}@media print{body{padding:0;max-width:none;font-size:10pt}h1{font-size:24pt}article{break-inside:avoid}h2{break-after:avoid}}@media(max-width:540px){body{padding:16px}td,th{padding:5px;font-size:12px}}';
 return {title:'Proposed changes to your phone system',filename:filename+'.html',pdfFilename:filename+'.pdf',html:'<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Proposed changes to your phone system</title><style>'+css+'</style></head><body><header><strong>AATROX COMMUNICATIONS</strong><h1>Proposed changes to your phone system</h1><p>'+esc(name)+' · Approved revision '+approval.snapshot.revision+' compared with revision '+project.revision+'</p></header><p>Please review the changes below. This comparison covers customer-facing requirements only; it does not authorise deployment.</p>'+ (rows||'<p>No changes to the customer-facing requirements.</p>')+'</body></html>'};
}
