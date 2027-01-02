import {approvedRequirements} from './discovery-approval.js?v=5.1.43';
import {renderApprovalOverview,renderApprovalPanel} from './discovery-approval-ui.js?v=5.1.43';
import {renderBLF,renderBLFAssignments} from './discovery-blf-ui.js?v=5.1.43';
import {createOnboardingUserReview} from './customer-onboarding-review.js?v=1.0.0';
import {buildHandover,handoverEmailDraft} from './discovery-handover.js?v=5.1.43';
import {engineeringReview,filterFindings,synchronizeSectionStatuses} from './engineering-handoff.js?v=5.1.43';
import {createDiscoveryFlowWorkspace} from './discovery-flow-workspace.js?v=5.1.43';
import {renderTelephony,resetTelephonyViews,selectTelephonyView} from './discovery-telephony-ui.js?v=5.1.43';
import {renderRecords,resetRecordViews} from './discovery-record-ui.js?v=2.6.0';
import {createProject,validateProject,parseProject,persistDraft,builderProject,WORKFLOW_SECTIONS,WORKFLOW_PAGES,adjacentPage,withFindingOverride,withoutFindingOverride} from './project-model.js?v=5.1.43';
import {parseCustomerOnboardingWorkbook,mapCustomerOnboardingData} from './customer-onboarding-import.js?v=1.1.0';
const KEY='aatrox.discovery.preview1.draft';
const labels={customer:'Customer details',sites:'Sites',departments:'Departments',users:'Users',handsets:'Handsets',numbers:'Phone numbers',hours:'Operating hours',callFlows:'Call flows',services:'Additional services',actions:'Outstanding actions'};
const statusLabels={'not-started':'Not started','in-progress':'In progress','awaiting-information':'Awaiting information','complete':'Complete'};
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
let project=createProject(),page='overview',dirty=false;
const editedSections=new Set();
function notice(message,error=false){$('notice').textContent=message;$('notice').className=error?'d-error':''}
try{const raw=localStorage.getItem(KEY);if(raw)project=parseProject(raw)}catch{notice('Stored draft could not be loaded. Import a valid project file to recover it.',true)}
const flowWorkspace=createDiscoveryFlowWorkspace(()=>project,(callFlows,{persist=false}={})=>{
 const candidate={...project,requirements:{...project.requirements,callFlows}};
 if(persist){
  // Save the candidate atomically; do not mutate project, dirty flags or editor until storage succeeds.
  persistProject(candidate,{updateStatus:false,current:'callFlows',edited:[...editedSections,'callFlows'],changed:true,redraw:false,message:'Call flow and draft saved in this browser.'});
 }else{
  parseProject(JSON.stringify(candidate));project=candidate;mark('callFlows');notice('Call flow requirements updated. Save draft to retain changes.');
 }
},notice,()=>render());
function pruneInactiveOverrides(candidate){
 const existing=candidate.review?.overrides||[];
 if(!existing.length)return candidate;
 const currentBlockers=new Set(engineeringReview(candidate).findings.filter(f=>f.severity==='blocker').map(f=>f.id));
 const overrides=existing.filter(item=>currentBlockers.has(item.findingId));
 return overrides.length===existing.length?candidate:{...candidate,review:{...candidate.review,overrides}};
}
function persistProject(candidate,{updateStatus=false,current=page,edited=[...editedSections],changed=dirty,redraw=true,message='Draft saved in this browser.'}={}){
 const original=candidate;
 candidate=synchronizeSectionStatuses(pruneInactiveOverrides(candidate));
 changed=changed||candidate!==original;
 const next=persistDraft(candidate,serialized=>localStorage.setItem(KEY,serialized),{updateStatus,current,edited,dirty:changed});
 project=next;dirty=false;editedSections.clear();
 notice(message+' Revision '+project.revision);
 if(redraw)render();
 return true;
}
function save(options={}){
 try{return persistProject(project,options)}
 catch(e){notice('Save failed: '+e.message,true);return false}
}
function mark(section=page){
 dirty=true;if(WORKFLOW_SECTIONS.includes(section))editedSections.add(section);
 renderNav();
 $('subtitle').textContent=(project.requirements.customer.name||'Untitled project')+' · Unsaved changes';
}
function navigate(direction){
 const target=page==='blf'?(direction===-1?'handsets':'numbers'):adjacentPage(page,direction);if(!target)return;
 if(direction===1){if(!save({updateStatus:false}))return}
 else if(dirty&&!save({updateStatus:false,current:null}))return;
 location.hash=target;window.scrollTo(0,0);
}
function field(container,label,control){const wrap=el('label',undefined,'d-field');wrap.append(el('span',label),control);container.append(wrap)}
function info(title,help){const h=el('h2',title);const d=el('details',undefined,'d-info'),s=el('summary','i');s.setAttribute('aria-label','Help');d.append(s,el('p',help));h.append(d);return h}
const statusIcons={'not-started':'○','in-progress':'◐','awaiting-information':'!','complete':'✓'};
function openFindingOverride(finding){
 const dialog=el('dialog',undefined,'d-record-dialog d-findings-override-dialog');
 dialog.append(el('h2','Accept blocker override'));
 dialog.append(el('p','This records an accepted exception for engineering review. It does not resolve the underlying requirement or enable PBX deployment.','d-findings-override-context'));
 const wrap=el('label',undefined,'d-field'),label=el('span','Reason for accepting this exception *'),reason=el('textarea');
 reason.rows=4;reason.maxLength=2000;reason.required=true;reason.placeholder='Explain why this blocker is being accepted and any agreed follow-up.';
 wrap.append(label,reason);
 const error=el('p','','d-error');error.hidden=true;
 const actions=el('div',undefined,'d-dialog-actions'),cancel=el('button','Cancel','d-button'),accept=el('button','Accept override','d-primary');
 cancel.type=accept.type='button';
 cancel.onclick=()=>dialog.close();
 accept.onclick=()=>{
  const value=reason.value.trim();
  if(value.length<5){error.textContent='Enter a reason of at least 5 characters.';error.hidden=false;reason.focus();return}
  try{
   const candidate=withFindingOverride(project,finding,value);
   persistProject(candidate,{updateStatus:false,current:null,edited:[...editedSections],changed:true,redraw:false,message:'Blocker override recorded.'});
   dialog.close();render();
  }catch(e){error.textContent='Override could not be saved: '+e.message;error.hidden=false}
 };
 actions.append(cancel,accept);dialog.append(wrap,error,actions);
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();reason.focus();
}
function revokeFindingOverride(finding){
 if(!confirm('Revoke this blocker override? The requirement will become an active handoff blocker again.'))return;
 try{
  const candidate=withoutFindingOverride(project,finding.id);
  persistProject(candidate,{updateStatus:false,current:null,edited:[...editedSections],changed:true,redraw:false,message:'Blocker override revoked.'});
  render();
 }catch(e){notice('Override could not be revoked: '+e.message,true)}
}
function openBulkFindingOverride(findings){
 const targets=(findings||[]).filter(f=>f.section==='numbers'&&f.severity==='blocker'&&!f.overridden&&f.subject!=='Consultation status');
 if(!targets.length){notice('There are no outstanding Phone Numbers blockers to override.');return}
 const targetIds=new Set(targets.map(f=>f.id));
 const dialog=el('dialog',undefined,'d-record-dialog d-findings-override-dialog');
 dialog.append(el('h2','Override all Phone Numbers blockers'));
 dialog.append(el('p','You are accepting '+targets.length+' individual blocker exception'+(targets.length===1?'':'s')+' across the Phone Numbers section. Each finding will retain its own audit record. This does not resolve the underlying requirements or enable PBX deployment.','d-findings-override-context'));
 const preview=el('ul',undefined,'d-findings-override-list');
 for(const finding of targets.slice(0,8))preview.append(el('li',finding.subject+' — '+finding.message));
 if(targets.length>8)preview.append(el('li','And '+(targets.length-8)+' more blocker'+(targets.length-8===1?'':'s')+'.'));
 dialog.append(preview);
 const wrap=el('label',undefined,'d-field'),label=el('span','Reason for accepting all exceptions *'),reason=el('textarea');
 reason.rows=4;reason.maxLength=2000;reason.required=true;reason.placeholder='Explain why these phone number blockers are being accepted and any agreed follow-up.';
 wrap.append(label,reason);
 const error=el('p','','d-error');error.hidden=true;
 const actions=el('div',undefined,'d-dialog-actions'),cancel=el('button','Cancel','d-button'),accept=el('button','Accept all overrides','d-primary');
 cancel.type=accept.type='button';cancel.onclick=()=>dialog.close();
 accept.onclick=()=>{
  const value=reason.value.trim();
  if(value.length<5){error.textContent='Enter a reason of at least 5 characters.';error.hidden=false;reason.focus();return}
  try{
   const current=engineeringReview(project).findings.filter(f=>targetIds.has(f.id)&&f.section==='numbers'&&f.severity==='blocker'&&!f.overridden&&f.subject!=='Consultation status');
   if(current.length!==targetIds.size)throw Error('The Phone Numbers findings have changed. Review the current blockers and try again.');
   let candidate=project;
   for(const finding of current)candidate=withFindingOverride(candidate,finding,value);
   persistProject(candidate,{updateStatus:false,current:null,edited:[...editedSections],changed:true,redraw:false,message:current.length+' Phone Numbers blocker overrides recorded.'});
   dialog.close();render();
  }catch(e){error.textContent='Overrides could not be saved: '+e.message;error.hidden=false}
 };
 actions.append(cancel,accept);dialog.append(wrap,error,actions);
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();reason.focus();
}
const navIcons={
 overview:'<path d="M3 19a9 9 0 1 1 18 0H3Z"/><path d="m12 15 4-5M6 13l1 1m10 0 1-1M12 8v1"/>',
 customer:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M5.5 16a3.5 3.5 0 0 1 7 0m2-7h4m-4 4h4"/>',
 sites:'<path d="M4 21V5l8-3 8 3v16M2 21h20M9 8h.01M15 8h.01M9 12h.01M15 12h.01M10 21v-5h4v5"/>',
 departments:'<rect x="8" y="3" width="8" height="5" rx="1"/><rect x="2" y="16" width="8" height="5" rx="1"/><rect x="14" y="16" width="8" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
 handsets:'<path d="M7 3H4a1 1 0 0 0-1 1c0 9 8 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a14 14 0 0 1-7-7l2-2-2-5Z"/>',
 blf:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 numbers:'<path d="M9 3 6 21M18 3l-3 18M3 9h18M2 15h18"/>',
 callFlows:'<rect x="8" y="2" width="8" height="5" rx="1"/><rect x="2" y="17" width="7" height="5" rx="1"/><rect x="15" y="17" width="7" height="5" rx="1"/><path d="M12 7v5M5.5 17v-5h13v5"/>',
 services:'<path d="M9 3h6v5l4 4-2 2-3-3h-4l-3 3-2-2 4-4V3Zm1 8v10m4-10v10M7 21h10"/>',
 actions:'<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 4V2h6v2m-6 9 2 2 4-5m-6 8h6"/>',
 review:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>'
};
function navigationLink(key,label,cls){
 const a=el('a',undefined,cls),icon=el('span',undefined,'d-nav-icon');
 a.href='#'+key;icon.setAttribute('aria-hidden','true');
 icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+navIcons[key]+'</svg>';
 a.append(icon,el('span',label,'d-nav-label'));
 if(page===key){a.classList.add('active');a.setAttribute('aria-current','page')}
 return a;
}
function renderNav(){
 const n=$('nav');n.replaceChildren();
 const effectiveStatuses=new Map(engineeringReview(project).sections.map(row=>[row.key,row.status]));
 for(const key of WORKFLOW_PAGES){
  const a=navigationLink(key,key==='overview'?'Overview':key==='review'?'Review & export':labels[key]);
  if(!WORKFLOW_SECTIONS.includes(key)){n.append(a);continue}
  const status=effectiveStatuses.get(key)||project.requirements.sections[key].status;
  const row=el('div',undefined,'d-nav-row');
  const indicator=el('span',statusIcons[status],'d-status-indicator');
  indicator.dataset.status=status;indicator.setAttribute('aria-label',labels[key]+': '+statusLabels[status]);
  indicator.title=statusLabels[status];
  row.append(a,indicator);n.append(row);if(key==='handsets')n.append(navigationLink('blf','BLF Keys','d-nav-subpage'));
 }
}
function renderEngineeringReview(c){
 const report=engineeringReview(project),summary=report.summary;
 const dashboard=el('div',undefined,'d-handoff-dashboard');c.append(dashboard);c=dashboard;
 const panel=(title,help)=>{const p=el('section',undefined,'d-handoff-panel');p.append(info(title,help));c.append(p);return p};
 const metricIcons={
  'Handoff blockers':'<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v4m0 3h.01"/>',
  'Engineering review items':'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6m-6 4h6m-6 4h4"/>',
  'Accepted overrides':'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  'Sites':'<path d="M4 21V5l8-3 8 3v16M2 21h20M9 8h.01M15 8h.01M9 12h.01M15 12h.01M10 21v-5h4v5"/>',
  'Departments':'<rect x="8" y="3" width="8" height="5" rx="1"/><rect x="2" y="16" width="8" height="5" rx="1"/><rect x="14" y="16" width="8" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
  'Users':'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
  'Handsets':'<path d="M7 3H4a1 1 0 0 0-1 1c0 9 8 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a14 14 0 0 1-7-7l2-2-2-5Z"/>',
  'Phone numbers':'<path d="M9 3 6 21M18 3l-3 18M3 9h18M2 15h18"/>',
  'Ports':'<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',
  'Call flows':'<rect x="8" y="2" width="8" height="5" rx="1"/><rect x="2" y="17" width="7" height="5" rx="1"/><rect x="15" y="17" width="7" height="5" rx="1"/><path d="M12 7v5M5.5 17v-5h13v5"/>',
  'Canvas blocks':'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
 };
 const metric=(label,value,tone,detail,target)=>{
  const card=el(target?'a':'div',undefined,'d-handoff-metric'+(target?' d-scope-link':''));card.dataset.tone=tone;
  if(target)card.href='#'+target;
  card.append(el('span',label,'d-metric-label'),el('strong',value,'d-metric-value'));
  if(detail)card.append(el('span',detail,'d-metric-detail'));
  const icon=el('span',undefined,'d-metric-icon');icon.setAttribute('aria-hidden','true');
  icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+metricIcons[label]+'</svg>';
  card.append(icon);return card;
 };
 const total=WORKFLOW_SECTIONS.length,complete=summary.complete||0,percent=Math.round(100*complete/total);
 if(report.valid){
  c.append(info('Project scope','Counts reflect the current discovery draft. Handsets are counted by quantity.'));
  const grid=el('div',undefined,'d-handoff-scope');
  for(const [key,label,tone,target] of [['sites','Sites','blue','sites'],['departments','Departments','blue','departments'],['users','Users','teal','users'],['handsets','Handsets','teal','handsets'],['dids','Phone numbers','violet','numbers/dids'],['ports','Ports','violet','numbers/ports'],['flows','Call flows','orange','callFlows'],['blocks','Canvas blocks','orange','callFlows']]){
   grid.append(metric(label,summary[key],tone,'',target));
  }
  c.append(grid);
 }
 c.append(info('Engineering handoff','Consultation completion and unresolved requirements determine handoff readiness, not permission to deploy. Engineering review items can be resolved during deployment preparation.'));
 const stats=el('div',undefined,'d-handoff-kpis');
 stats.append(metric('Handoff blockers',report.blockers,report.blockers?'red':'green',''),metric('Engineering review items',report.reviewItems,'orange',''),metric('Accepted overrides',report.overrides||0,report.overrides?'amber':'blue',''));
 c.append(stats);
 const completion=el('section',undefined,'d-overview-progress');completion.dataset.tone='green';
 const progressHeading=el('div',undefined,'d-overview-progress-heading');
 progressHeading.append(info('Consultation progress','Sections automatically complete when no required information or unresolved blockers remain. Empty optional sections are non-blocking.'),el('span',complete+' of '+total+' sections complete','d-progress-count'));
 const progressRow=el('div',undefined,'d-overview-progress-row');
 const gauge=el('div',undefined,'d-handoff-gauge');gauge.style.setProperty('--completion',percent+'%');gauge.setAttribute('role','progressbar');gauge.setAttribute('aria-label','Consultation progress');gauge.setAttribute('aria-valuemin','0');gauge.setAttribute('aria-valuemax','100');gauge.setAttribute('aria-valuenow',String(percent));
 progressRow.append(gauge,el('strong',percent+'%','d-progress-value'));completion.append(progressHeading,progressRow);c.append(completion);

 const findingsPanel=panel('Findings by section','Resolve blockers in the relevant section or record a reasoned override for an individual exception. Section completion updates automatically.');
 const bar=el('div',undefined,'d-record-toolbar d-handoff-filters'),search=el('input');search.type='search';search.placeholder='Search findings';search.setAttribute('aria-label','Search findings');
 const select=(options,label)=>{const e=el('select');e.setAttribute('aria-label',label);for(const [value,name] of options){const o=el('option',name);o.value=value;e.append(o)}return e};
 const severity=select([['all','All findings'],['blocker','Blockers'],['review','Engineering review']],'Finding type');
 bar.append(search,severity);findingsPanel.append(bar);
 const key=el('div',undefined,'d-findings-legend');
 for(const [tone,label] of [['blocker','Blockers'],['review','Engineering review']]){const item=el('span');item.dataset.severity=tone;item.append(el('i'),el('span',label));key.append(item)}
 findingsPanel.append(key);
 const list=el('div',undefined,'d-findings-sections');findingsPanel.append(list);
 const sectionRows=report.sections.length?report.sections:WORKFLOW_SECTIONS.map(sectionKey=>({key:sectionKey,status:project.requirements.sections?.[sectionKey]?.status||'not-started',blockers:0,reviewItems:0}));
 function drawFindings(){
  const filtered=filterFindings(report.findings,{severity:severity.value,page:1,pageSize:10000});
  const query=search.value.trim().toLowerCase();
  const matches=filtered.rows.filter(f=>!query||[f.subject,f.message,labels[f.section]||f.section].some(value=>String(value).toLowerCase().includes(query)));
  const known=new Set(sectionRows.map(row=>row.key));
  const unknown=matches.filter(f=>!known.has(f.section));
  const groups=sectionRows.map(row=>({row,findings:matches.filter(f=>f.section===row.key)}));
  if(unknown.length)groups.push({row:{key:'review',status:'not-started'},findings:unknown});
  const visible=groups.filter(({findings})=>findings.length||(!search.value.trim()&&severity.value==='all'));
  list.replaceChildren();
  if(!visible.length){list.append(el('p','No matching findings. Adjust your search or finding type.','d-empty'));return}
  const max=Math.max(1,...visible.map(({findings})=>findings.length));
  for(const {row,findings} of visible){
   const blockers=findings.filter(f=>f.severity==='blocker'&&!f.overridden).length;
   const overrides=findings.filter(f=>f.severity==='blocker'&&f.overridden).length;
   const reviews=findings.filter(f=>f.severity==='review').length;
   const details=el('details',undefined,'d-findings-section');details.dataset.section=row.key;
   const summaryRow=el('summary',undefined,'d-findings-section-summary');
   const heading=el('span',labels[row.key]||'Project validation','d-findings-section-name');
   const statusLabel=el('span',statusLabels[row.status]||'Review required','d-handoff-section-status');statusLabel.dataset.status=row.status;
   const counts=el('span',blockers+' blocker'+(blockers===1?'':'s')+' · '+reviews+' review item'+(reviews===1?'':'s')+(overrides?' · '+overrides+' accepted override'+(overrides===1?'':'s'):''),'d-findings-section-counts');
   const track=el('span',undefined,'d-findings-section-track');track.setAttribute('aria-hidden','true');
   const blockerBar=el('span',undefined,'d-findings-section-bar');blockerBar.dataset.severity='blocker';blockerBar.style.setProperty('--bar-width',(100*blockers/max)+'%');
   const reviewBar=el('span',undefined,'d-findings-section-bar');reviewBar.dataset.severity='review';reviewBar.style.setProperty('--bar-width',(100*reviews/max)+'%');
   track.append(blockerBar,reviewBar);
   const chevron=el('span','⌄','d-findings-section-chevron');chevron.setAttribute('aria-hidden','true');
   summaryRow.append(heading,statusLabel,counts,track,chevron);details.append(summaryRow);
   const content=el('div',undefined,'d-findings-section-content');
   if(findings.length){
    for(const finding of findings){
     const item=el('article',undefined,'d-findings-item');
     const top=el('div',undefined,'d-findings-item-heading');
     const identity=el('div',undefined,'d-findings-label');
     const pill=el('span',finding.severity==='blocker'?'Blocker':'Engineering review','d-handoff-type');pill.dataset.severity=finding.severity;
     identity.append(pill,el('strong',finding.subject));
     if(finding.overridden)identity.append(el('span','Override accepted','d-findings-override-status'));
     const description=el('span',finding.message,'d-findings-description');
     top.append(identity,description);
     const findingActions=el('div',undefined,'d-findings-actions');
     if(finding.entityType==='flow'){
      const action=el('button',finding.nodeId?'Open component':'Open flow','d-findings-override-button d-findings-open-flow');
      action.type='button';action.onclick=()=>{location.hash='callFlows';hash();flowWorkspace.openFinding(finding.entityId,finding.nodeId)};findingActions.append(action);
     }
     if(finding.severity==='blocker'&&finding.subject!=='Consultation status'){
      const action=el('button',finding.overridden?'Revoke override':'Override','d-findings-override-button');
      action.type='button';action.onclick=()=>finding.overridden?revokeFindingOverride(finding):openFindingOverride(finding);findingActions.append(action);
     }
     if(findingActions.children.length)top.append(findingActions);
     item.append(top);
     if(finding.overridden){
      const acceptedAt=new Date(finding.overrideAt).toLocaleString();
      item.append(el('p','Accepted exception: '+finding.overrideReason+' · '+acceptedAt,'d-findings-override-note'));
     }
     content.append(item);
    }
   }else content.append(el('p','No outstanding findings for this section.','d-findings-empty'));
   if(WORKFLOW_SECTIONS.includes(row.key)){const link=el('a','Open section to update requirements','d-findings-open-section');link.href='#'+row.key;content.append(link)}
   details.append(content);list.append(details);
  }
 }
 search.oninput=severity.onchange=drawFindings;drawFindings();
}
function downloadHandover(report){
 const url=URL.createObjectURL(new Blob([report.html],{type:'text/html;charset=utf-8'}));const a=el('a');a.href=url;a.download=report.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 notice('Handover document downloaded.');
}
function printHandover(report){
 let printWindow;
 try{
  printWindow=window.open('about:blank','_blank');
  if(!printWindow){notice('Allow pop-ups to print or save this handover as PDF.',true);return;}
  let printed=false;
  const triggerPrint=()=>{
   if(printed||printWindow.closed)return;
   printed=true;
   try{printWindow.focus();printWindow.print();notice('Print dialog opened. Choose Save as PDF to create the PDF copy.');}
   catch(error){notice('Print dialog could not be opened: '+error.message,true);}
  };
  printWindow.addEventListener('load',()=>window.setTimeout(triggerPrint,350),{once:true});
  printWindow.document.open();printWindow.document.write(report.html);printWindow.document.close();
  printWindow.document.title=report.pdfFilename||report.filename.replace(/\\.html$/i,'.pdf');
  window.setTimeout(triggerPrint,900);
 }catch(error){
  if(printWindow&&!printWindow.closed)printWindow.close();
  notice('PDF print view could not be opened: '+error.message,true);
 }
}
function openHandoverEmail(audience){
 const draft=handoverEmailDraft(project,audience);
 const dialog=el('dialog',undefined,'d-record-dialog d-handover-email-dialog');
 const header=el('div',undefined,'d-handover-email-header');
 header.append(el('h2','Prepare '+(audience==='customer'?'customer':'engineering')+' handover email'));
 const close=el('button','Close','d-button');close.type='button';close.onclick=()=>dialog.close();header.append(close);
 const note=el('p','Your default email application will open with a draft. Save the PDF first, then attach it to the email before sending.','d-handover-email-note');
 const grid=el('div',undefined,'d-handover-email-fields');
 const recipient=el('input');recipient.type='email';recipient.required=true;recipient.autocomplete='email';recipient.placeholder='recipient@example.com';recipient.maxLength=320;
 const subject=el('input');subject.type='text';subject.value=draft.subject;subject.maxLength=240;
 const message=el('textarea');message.value=draft.body;message.maxLength=4000;
 field(grid,'To',recipient);field(grid,'Subject',subject);field(grid,'Message',message);
 const error=el('p',undefined,'d-error');
 const actions=el('div',undefined,'d-dialog-actions');
 const cancel=el('button','Cancel','d-button');cancel.type='button';cancel.onclick=()=>dialog.close();
 const open=el('button','Open email app','d-primary');open.type='button';
 open.onclick=()=>{
  const to=recipient.value.trim();
  if(!to||!recipient.checkValidity()){error.textContent='Enter a valid recipient email address.';recipient.focus();return;}
  const href='mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent(subject.value)+'&body='+encodeURIComponent(message.value);
  window.location.href=href;
  notice('Email draft prepared. Attach the saved PDF before sending.');
  dialog.close();
 };
 actions.append(cancel,open);dialog.append(header,note,grid,error,actions);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();recipient.focus();
}
function previewHandoverReport(report,audience=null){
 try{
  const dialog=el('dialog',undefined,'d-record-dialog d-handover-preview'),header=el('div',undefined,'d-handover-preview-header');
  header.append(el('h2',report.title));
  const close=el('button','Close','d-button');close.type='button';close.onclick=()=>dialog.close();header.append(close);
  const frame=el('iframe');frame.setAttribute('title',report.title);frame.setAttribute('sandbox','');frame.srcdoc=report.html;
  const footer=el('div',undefined,'d-handover-preview-footer'),hint=el('span',audience?'Print / Save PDF opens your browser print dialog. Email opens a draft in your default email application; attach the saved PDF before sending.':'Print / Save PDF opens your browser print dialog.');
  const actions=el('div',undefined,'d-handover-actions');
  const download=el('button','Download HTML','d-button');download.type='button';download.onclick=()=>downloadHandover(report);
  const print=el('button','Print / Save PDF','d-primary');print.type='button';print.onclick=()=>printHandover(report);
  const email=el('button','Prepare email','d-button');email.type='button';email.onclick=()=>openHandoverEmail(audience);
  actions.append(download,print);if(audience)actions.append(email);footer.append(hint,actions);
  dialog.append(header,frame,footer);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 }catch(e){notice('Handover could not be generated: '+e.message,true);}
}
function openHandover(audience){
 if(dirty&&!save({updateStatus:false}))return;
 try{previewHandoverReport(buildHandover(project,audience),audience)}catch(e){notice('Handover could not be generated: '+e.message,true)}
}
function prepareApproval(){return save({updateStatus:false})?project:null}
function commitApproval(candidate,message){
 persistProject(candidate,{updateStatus:false,current:null,changed:false,message});
}
function exportApprovedSnapshot(approval){
 if(approval.withdrawal||project.approvals.at(-1)?.id!==approval.id){notice('Select the latest active approval for engineering export.',true);return}
 let snapshot;try{snapshot=approvedRequirements(project,approval.id)}catch(e){notice(e.message,true);return}
 const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'})),a=el('a');
 a.href=url;a.download='pbx-project-'+snapshot.projectId+'-approved-r'+snapshot.revision+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 notice('Approved revision '+snapshot.revision+' exported in schema 19. This is a requirements handoff, not deployment authorisation.');
}
function exportDraftRequirements(){
 if(!save({updateStatus:false}))return;
 try{
  const snapshot=builderProject(project),url=URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'})),a=el('a');
  a.href=url;a.download='pbx-project-'+snapshot.projectId+'-draft-r'+snapshot.revision+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  notice('Draft requirements exported in schema 19. This file is not an approved baseline.');
 }catch(e){notice('Draft export failed: '+e.message,true)}
}
function renderHandoverReview(c){
 const report=engineeringReview(project);
 c.append(info('Project handover','Preview and download separate customer and engineering documents. These describe discovery requirements, not the deployed configuration.'));
 const status=el('div',undefined,'d-handover-summary');
 status.append(el('strong',report.ready?(report.overrides?'Ready for engineering review · accepted exceptions recorded':'Ready for engineering review'):'Outstanding items for review'),el('span',report.blockers+' blocker'+(report.blockers===1?'':'s')+' · '+report.reviewItems+' engineering review item'+(report.reviewItems===1?'':'s')+' · '+report.overrides+' accepted override'+(report.overrides===1?'':'s')));
 const overview=el('a','View project dashboard');overview.href='#overview';status.append(overview);c.append(status);
 renderApprovalPanel(c,project,report,{prepare:prepareApproval,commit:commitApproval,preview:previewHandoverReport,exportSnapshot:exportApprovedSnapshot});
 const grid=el('div',undefined,'d-handover-cards');
 for(const [audience,title,desc,items] of [
  ['customer','Customer handover','A plain-English overview for customer review and confirmation.',['Departments and opening hours','Staff and assigned phones','How incoming calls are answered','Call answering group members']],
  ['engineering','Engineering handover','Detailed requirements for the deployment engineer.',['Complete technical configuration requirements','Porting account details and internal consultation notes','Call-flow diagrams, settings and routing','Handoff blockers and engineering review items']]
 ]){
  const card=el('section',undefined,'d-handover-card');card.append(el('h2',title),el('p',desc));
  const list=el('ul');for(const item of items)list.append(el('li',item));card.append(list);
  const b=el('button','Preview handover','d-primary');b.type='button';b.disabled=!report.valid;b.onclick=()=>openHandover(audience);card.append(b);grid.append(card);
 }
 c.append(grid);
 const transfer=el('section',undefined,'d-handover-transfer');
 transfer.append(info('Project file','Drafts are stored in this browser only, not centrally. Use synthetic data only; do not enter credentials or real customer information in this development preview. Export the full discovery JSON to preserve requirements and approval history.'),el('p','Export the machine-readable project using Export at the top of this page. Use Export approved requirements for the existing PBX Builder schema 19 contract. Deployment remains disabled.'));
 const exportDraft=el('button','Export draft requirements (JSON)','d-button');exportDraft.type='button';exportDraft.onclick=exportDraftRequirements;transfer.append(exportDraft);
 c.append(transfer);
}
function openCustomerWorkbookPreview(data){
 const dialog=el('dialog',undefined,'d-record-dialog d-onboarding-import-dialog');
 const error=el('p','','d-error');error.setAttribute('role','alert');
 dialog.append(el('h2','Import customer workbook'));
 dialog.append(el('p','The workbook has been read successfully. Review the information below before creating the Discovery project.'));
 const counts=el('div',undefined,'d-onboarding-import-counts');
 for(const [label,value] of [['Sites',data.counts.sites],['Departments',data.counts.departments],['Users',data.counts.users],['Departments with hours',data.counts.schedules]]){
  const item=el('div',undefined,'d-onboarding-import-count');item.append(el('strong',String(value)),el('span',label));counts.append(item);
 }
 dialog.append(counts);
 const userReview=createOnboardingUserReview(data.users,selectedCount=>{counts.children[2].firstChild.textContent=String(selectedCount)});
 dialog.append(userReview.element);
 if(data.warnings.length){
  const warnings=el('div',undefined,'d-onboarding-import-warnings');warnings.append(el('strong','To confirm during consultation'));
  const list=el('ul');for(const warning of data.warnings)list.append(el('li',warning));warnings.append(list);dialog.append(warnings);
 }
 dialog.append(el('p','This creates a new Discovery project and replaces the current browser draft. Export the current draft first if you need to keep it. Call flows, routing, time zones and other technical configuration remain part of consultation.','d-onboarding-import-note'));
 const actions=el('div',undefined,'d-dialog-actions');
 const cancel=el('button','Cancel','d-button');cancel.type='button';cancel.onclick=()=>dialog.close();
 const apply=el('button','Create discovery project','d-primary');apply.type='button';
 apply.onclick=()=>{
  try{
   const mapped=mapCustomerOnboardingData(userReview.selectedData(data)),incoming=createProject();
   if(!mapped.customer.name&&!mapped.customer.contact&&!mapped.customer.contactEmail&&!mapped.counts.sites&&!mapped.counts.departments&&!mapped.counts.users)throw Error('The workbook is blank. Enter customer details or at least one site, department or user before importing.');
   incoming.requirements.customer=mapped.customer;
   incoming.requirements.records=mapped.records;
   const sections=incoming.requirements.sections;
   if(mapped.customer.name||mapped.customer.contact||mapped.customer.contactEmail)sections.customer.status='in-progress';
   if(mapped.records.sites.length)sections.sites.status='in-progress';
   if(mapped.records.departments.length)sections.departments.status='in-progress';
   if(mapped.records.users.length)sections.users.status='in-progress';
   if(mapped.counts.schedules)sections.hours.status='in-progress';
   if(mapped.warnings.length)sections.departments.notes=mapped.warnings.join('\n');
   const validation=validateProject(incoming);if(validation.length)throw Error(validation.join('; '));
   localStorage.setItem(KEY,JSON.stringify(incoming));
   project=incoming;dirty=false;editedSections.clear();resetRecordViews();resetTelephonyViews();flowWorkspace.reset();
   dialog.close();location.hash='overview';hash();notice('Customer workbook imported into a new Discovery project. No PBX changes made.');
  }catch(e){error.textContent='Import could not be completed: '+e.message}
 };
 actions.append(cancel,apply);dialog.append(error,actions);document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
}
function commitBLF(blf){const candidate={...project,requirements:{...project.requirements,blf}};persistProject(candidate,{updateStatus:false,current:null,edited:[...editedSections,'handsets'],changed:true,message:'BLF requirements saved.'})}
function render(){renderNav();const editing=flowWorkspace.isOpen();$('back').disabled=editing||page!=='blf'&&!adjacentPage(page,-1);$('next').disabled=editing||page!=='blf'&&!adjacentPage(page,1);$('save').disabled=editing;$('stepNavigation').hidden=page==='overview';$('saveOverviewDraft').hidden=page!=='overview'||!dirty;$('discoveryFlowMount').hidden=page!=='callFlows';const showProjectActions=page==='overview'||page==='review';$('projectActions').hidden=!showProjectActions;$('projectActions').parentElement.classList.toggle('d-project-header-active',showProjectActions);$('heading').textContent=page==='overview'?'Overview':page==='review'?'Review & export':page==='blf'?'BLF Keys':labels[page];$('subtitle').textContent=(project.requirements.customer.name||'Untitled project')+' · Revision '+project.revision+(dirty?' · Unsaved changes':'');const c=$('content');c.classList.toggle('d-review-content',page==='overview');c.hidden=page==='callFlows';c.replaceChildren();
 if(page==='overview'){
  renderApprovalOverview(c,project);
  renderEngineeringReview(c);
 }else if(page==='review'){
  renderHandoverReview(c);
 }else if(page==='callFlows'){
  flowWorkspace.render();
 }else if(page==='blf'){
  renderBLF(c,project,commitBLF,notice);
 }else{
  const record=project.requirements.sections[page];c.append(info(labels[page],'Capture consultation requirements. Section completion follows validation automatically. Configuration translation and deployment are not enabled.'));
  if(page==='customer'){
   const grid=el('div',undefined,'d-customer-grid');
   for(const [k,label] of [['name','Company Name'],['reference','Project Ticket #'],['contact','Site Contact Name'],['contactNumber','Site Contact Number'],['contactEmail','Site Contact Email']]){
    const input=el('input');input.id='customer-'+k;input.type=k==='contactNumber'?'tel':k==='contactEmail'?'email':'text';input.maxLength=200;
    input.value=project.requirements.customer[k];
    if(['name','reference'].includes(k))input.dataset.requiredField='handover';
    input.addEventListener('input',()=>{project.requirements.customer[k]=input.value;mark()});
    field(grid,label,input);
   }
   c.append(grid,el('p','* Required for engineering handover. You can save an incomplete draft.','d-required-note'));
  }
  if(Object.hasOwn(project.requirements.records,page))renderRecords(c,project.requirements.records,page,(records,redraw=true)=>{const candidate={...project,requirements:{...project.requirements,records}};parseProject(JSON.stringify(candidate));project=candidate;mark();if(redraw)render();notice('Records updated. Save draft to retain changes.')},notice);
  if(page==='handsets'){c.append(el('h2','BLF template assignments'));renderBLFAssignments(c,project.requirements.records,project.requirements.blf,commitBLF,notice,true)}
  if(page==='numbers')renderTelephony(c,project.requirements.telephony,project.requirements.records,telephony=>{const candidate={...project,requirements:{...project.requirements,telephony}};parseProject(JSON.stringify(candidate));project=candidate;mark();render();notice('Phone number requirements updated. Save draft to retain changes.')},notice,{findings:engineeringReview(project).findings,onOverride:openFindingOverride,onRevoke:revokeFindingOverride,onOverrideAll:openBulkFindingOverride});
  if(page!=='departments'&&page!=='callFlows'){
   const notes=el('textarea');notes.maxLength=2000;notes.value=record.notes;notes.addEventListener('input',()=>{record.notes=notes.value;mark()});field(c,'Consultation notes',notes);
  }
 }
}
function hash(){
 const value=location.hash.slice(1),telephonyView=value==='numbers/dids'?'dids':value==='numbers/ports'?'ports':null;
 const target=telephonyView?'numbers':value==='hours'?'departments':(value==='blf'||WORKFLOW_PAGES.includes(value))?value:'overview';
 if(target!==page&&flowWorkspace.isOpen()&&!flowWorkspace.leave()){location.hash=page;return}
 const changedPage=target!==page;
 if(telephonyView)selectTelephonyView(telephonyView);
 page=target;render();if(changedPage)window.scrollTo(0,0);
}
window.addEventListener('hashchange',hash);window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
$('save').addEventListener('click',()=>save({updateStatus:false}));
$('back').addEventListener('click',()=>navigate(-1));
$('next').addEventListener('click',()=>navigate(1));
$('new').addEventListener('click',()=>{if(!confirm('Start a new draft? This replaces the current browser draft. Export your current project first if needed.'))return;const old=project,wasDirty=dirty,oldEdited=[...editedSections];editedSections.clear();project=createProject();resetRecordViews();resetTelephonyViews();flowWorkspace.reset();dirty=true;if(!save()){project=old;dirty=wasDirty;for(const key of oldEdited)editedSections.add(key);render();return}location.hash='overview';hash()});
$('export').addEventListener('click',()=>{if(!save({updateStatus:false}))return;const errors=validateProject(project);if(errors.length){notice(errors.join('; '),true);return}const url=URL.createObjectURL(new Blob([JSON.stringify(project)],{type:'application/json'}));const a=el('a');a.href=url;a.download='pbx-project-'+project.projectId+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('Discovery draft exported. Not deployment-ready.')});
$('import').addEventListener('click',()=>$('file').click());
$('file').addEventListener('change',async()=>{const file=$('file').files[0];$('file').value='';if(!file)return;try{if(file.size>2097152)throw Error('File exceeds 2 MiB');const incoming=parseProject(await file.text());if(!confirm('Replace the current browser draft with this imported project?'))return;localStorage.setItem(KEY,JSON.stringify(incoming));project=incoming;resetRecordViews();resetTelephonyViews();flowWorkspace.reset();editedSections.clear();dirty=false;location.hash='overview';hash();notice('Project imported successfully. No PBX changes made.')}catch(e){notice('Import rejected: '+e.message,true)}});
$('downloadCustomerWorkbook').addEventListener('click',()=>{const a=el('a');a.href='./Aatrox-Customer-Onboarding-v1.3.xlsx';a.download='Aatrox-Customer-Onboarding-v1.3.xlsx';a.click()});
$('importCustomerWorkbook').addEventListener('click',()=>$('customerWorkbookFile').click());
$('customerWorkbookFile').addEventListener('change',async()=>{
 const file=$('customerWorkbookFile').files[0];$('customerWorkbookFile').value='';if(!file)return;
 try{
  if(file.size>5*1024*1024)throw Error('Workbook must be smaller than 5 MB.');
  const data=await parseCustomerOnboardingWorkbook(await file.arrayBuffer());
  if(!data.customer.name&&!data.customer.contact&&!data.customer.contactEmail&&!data.counts.sites&&!data.counts.departments&&!data.counts.users)throw Error('The workbook is blank. Enter customer details or at least one site, department or user before importing.');
  openCustomerWorkbookPreview(data);
 }catch(e){notice('Customer workbook import rejected: '+e.message,true)}
});
hash();
