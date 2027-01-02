import {compatibility} from './discovery-blf.js';
// Derived review only. This does not translate or authorise deployment.
import {handoffReport,WORKFLOW_SECTIONS,findingKey} from './project-model.js?v=5.1.43';
import {userName,effectiveSite} from './discovery-records.js?v=2.6.0';
import {PALETTE_KINDS,refreshReferences,discoveryGraph,flowRequirementFindings} from './discovery-flow-model.js?v=5.1.43';
import {analyzeFlow} from './discovery-flow-analysis.js?v=5.1.43';
export function engineeringReview(project){
 const base=handoffReport(project),findings=[];
 const add=(severity,section,subject,message,entityType='',entityId='')=>findings.push({severity,section,subject,message,...(entityType?{entityType,entityId}:{})});
 const result=(summary={},sections=[])=>{
  const overrideMap=new Map((Array.isArray(project.review?.overrides)?project.review.overrides:[]).map(item=>[item.findingId,item]));
  const reviewed=findings.map(f=>{
   const id=findingKey(f),override=overrideMap.get(id);
   return {...f,id,overridden:!!override,overrideReason:override?.reason||'',overrideAt:override?.createdAt||''};
  });
  const active=reviewed.filter(f=>f.severity==='blocker'&&!f.overridden);
  const accepted=reviewed.filter(f=>f.severity==='blocker'&&f.overridden);
  const complete=base.valid?WORKFLOW_SECTIONS.filter(key=>!active.some(f=>f.section===key)).length:0;
  const reviewedSections=sections.map(row=>{
   const group=reviewed.filter(f=>f.section===row.key);
   const blockers=group.filter(f=>f.severity==='blocker'&&!f.overridden).length;
   const overrides=group.filter(f=>f.severity==='blocker'&&f.overridden).length;
   const reviewItems=group.filter(f=>f.severity==='review').length;
   return {...row,status:blockers?'awaiting-information':'complete',blockers,overrides,reviewItems};
  });
  return {valid:base.valid,ready:base.valid&&active.length===0,blockers:active.length,overrides:accepted.length,totalBlockers:active.length+accepted.length,reviewItems:reviewed.filter(f=>f.severity==='review').length,findings:reviewed,summary:{...summary,complete},sections:reviewedSections,offline:base.offline,live:base.live,deploymentPermitted:false};
 };
 if(!base.valid){for(const e of base.errors)add('blocker','review','Project format',e);return result()}
 const {customer,records,telephony,callFlows,sections}=project.requirements;
 const {dids,ports}=telephony;
 const complete=WORKFLOW_SECTIONS.filter(k=>sections[k].status==='complete').length;
 const summary={complete,totalSections:WORKFLOW_SECTIONS.length,sites:records.sites.length,departments:records.departments.length,users:records.users.length,handsets:records.handsets.reduce((n,h)=>n+h.quantity,0),dids:dids.length,ports:ports.length,flows:callFlows.length,blocks:callFlows.reduce((n,f)=>n+f.doc.nodes.length,0)};
 for(const [key,label] of [['name','Company Name'],['reference','Project Ticket #']])if(!customer[key].trim())add('blocker','customer',label,'Not provided.');
 for(const [key,label] of [['contact','Site Contact Name'],['contactNumber','Site Contact Number']])if(!customer[key].trim())add('review','customer',label,'Confirm the site contact before cutover.');
 for(const s of records.sites)if(!s.address.trim())add('review','sites',s.name,'Site address not documented.');
 for(const d of records.departments){
  if(!d.officeHours.timezone)add('review','departments',d.name,'Confirm the intended time zone or inherited PBX time zone.');
  if(Object.values(d.officeHours.days).some(day=>day.status==='unknown'))add('blocker','departments',d.name,'Office hours are not confirmed for every day.');
 }
 for(const u of records.users){
  const name=userName(u);
  if(!u.extension)add('review','users',name,'Allocate an extension during engineering.');
  if(!u.email.trim())add('review','users',name,'Confirm whether an email address is required.');
  if(!u.departmentId)add('review','users',name,'Confirm department assignment.');
  if(!effectiveSite(records,u)&&records.sites.length>1)add('review','users',name,'Confirm site assignment.');
 }
 for(const h of records.handsets){
  if([h.make,h.model].some(v=>/^(tbd|unknown|not specified)$/i.test(v.trim())))add('review','handsets',h.make+' '+h.model,'Confirm make and model before provisioning.');
  if(!h.userId)add('review','handsets',h.make+' '+h.model,'Confirm allocation or spare stock (quantity '+h.quantity+').');
 }
 for(const assignment of project.requirements.blf.assignments){
  const template=project.requirements.blf.templates.find(t=>t.id===assignment.templateId),u=records.users.find(u=>u.id===assignment.userId);
  for(const h of records.handsets.filter(h=>h.userId===u.id)){const problem=compatibility(template,h);if(problem)add(problem.includes('exceed')?'blocker':'review','handsets',userName(u)+' · '+h.make+' '+h.model,problem+' for BLF template '+template.name+'.')}
 }
 const ported=new Set(ports.flatMap(p=>p.didIds)),routed=new Set(callFlows.flatMap(f=>f.didIds));
 for(const d of dids){
  const name=d.number||'Unallocated new number';
  if(d.requirement==='unknown')add('blocker','numbers',name,'Confirm Port, Retain or New requirement.','did',d.id);
  if(d.requirement==='port'&&!ported.has(d.id))add('blocker','numbers',name,'Number marked Port has no associated port.','did',d.id);
  if(!d.number)add('review','numbers',name,'Allocate number during engineering.','did',d.id);
  if(!routed.has(d.id))add('review','numbers',name,d.destination.trim()?'Confirm structured routing for documented destination: '+d.destination:'Confirm inbound destination or outbound-only use.','did',d.id);
 }
 for(const p of ports){
  if(!p.didIds.length)add('blocker','numbers',p.name,'Port has no assigned numbers.','port',p.id);
  for(const [key,label] of [['provider','Current provider'],['accountNumber','Account number'],['accountHolder','Account holder'],['serviceAddress','Service address']])if(!p[key].trim())add('review','numbers',p.name,label+' not documented; confirm carrier requirements.','port',p.id);
  if(p.type==='unknown')add('review','numbers',p.name,'Confirm port type.','port',p.id);
  if(p.method==='unknown')add('review','numbers',p.name,'Confirm porting method.','port',p.id);
  if(!p.preferredDate)add('review','numbers',p.name,'Confirm preferred port date.','port',p.id);
 }
 findings.push(...callFlowFindings(callFlows,discoveryGraph(records)));
 if(sections.actions.notes.trim())add('review','actions','Outstanding actions','Review the documented actions and confirm ownership before deployment.');
 return result(summary,WORKFLOW_SECTIONS.map(key=>({key,status:sections[key].status,blockers:findings.filter(f=>f.section===key&&f.severity==='blocker').length,reviewItems:findings.filter(f=>f.section===key&&f.severity==='review').length})));
}
// Use exactly the same findings for the saved report and the editable draft.
export function callFlowFindings(callFlows,graph){
 const findings=[];
 for(const issue of flowRequirementFindings(callFlows))findings.push({severity:'blocker',section:'callFlows',subject:'Call flow requirements',message:issue.message,entityType:'flow',entityId:issue.flowId,nodeId:issue.nodeId,field:issue.field,route:issue.route});

 for(const f of callFlows){
  const doc=refreshReferences(f.doc,graph),nodes=doc.nodes;
  findings.push(...analyzeFlow(f,doc,graph));
  for(const n of nodes){
   const subject=f.name+' · '+n.label;
   if(!n.imported&&['ivrs','ringGroups','pagingGroups','queues'].includes(n.kind)&&!n.number)findings.push({severity:'review',section:'callFlows',subject,message:'Allocate an extension during engineering.',entityType:'flow',entityId:f.id,nodeId:n.id});
   if(!PALETTE_KINDS.includes(n.kind))findings.push({severity:'review',section:'callFlows',subject,message:'Legacy component requires explicit deployment mapping.',entityType:'flow',entityId:f.id,nodeId:n.id});
  }
 }
 return findings;
}
export function draftFlowFindings(flow,doc,graph,overrides=[]){
 const accepted=new Set(overrides.map(o=>o.findingId));
 return callFlowFindings([{...flow,entryId:doc.entryId,doc}],graph)
  .map(f=>({...f,id:findingKey(f),overridden:accepted.has(findingKey(f))}));
}
// Persist derived status in the existing schema for downstream Builder intake.
export function synchronizeSectionStatuses(project){
 const report=engineeringReview(project);
 if(!report.valid)return project;
 const sections={...project.requirements.sections};
 let changed=false;
 for(const row of report.sections)if(sections[row.key].status!==row.status){
  sections[row.key]={...sections[row.key],status:row.status};changed=true;
 }
 return changed?{...project,requirements:{...project.requirements,sections}}:project;
}
export function filterFindings(findings,{severity='all',section='all',search='',page=1,pageSize=15}={}){
 const q=search.trim().toLowerCase();
 const matching=findings.filter(f=>(severity==='all'||f.severity===severity)&&(section==='all'||f.section===section)&&(!q||[f.subject,f.message,f.section,f.overrideReason].some(v=>(v||'').toLowerCase().includes(q))));
 const pages=Math.max(1,Math.ceil(matching.length/pageSize)),current=Math.max(1,Math.min(pages,Math.floor(Number(page)||1)));
 return {rows:matching.slice((current-1)*pageSize,current*pageSize),total:matching.length,pages,page:current};
}
