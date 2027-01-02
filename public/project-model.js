import {blankBLF,validateBLF,validateLegacyBLF,migrateBLF} from './discovery-blf.js';
import {blankFlows,validateFlows,flowHandoffIssues} from './discovery-flow-model.js?v=5.1.42';
import {blankTelephony,validateTelephony,migrateTelephonyV4} from './discovery-telephony.js?v=3.3.0';
import {blankHours} from './discovery-hours.js?v=2.3.0';
import {emptyRecords,validateRecords} from './discovery-records.js?v=2.6.0';
export const VERSION=20;
export const APPROVAL_LIMIT=20;
export const SECTIONS=['customer','sites','departments','users','handsets','numbers','hours','callFlows','services','actions'];
export const WORKFLOW_SECTIONS=SECTIONS.filter(k=>k!=='hours');
export const WORKFLOW_PAGES=['overview',...WORKFLOW_SECTIONS,'review'];
export const STATUSES=['not-started','in-progress','awaiting-information','complete'];
export const COLLECTIONS=['sites','departments','users','handsets','trunks','dids','hours','callFlows','outboundRules'];
const text=(v,max=2000)=>typeof v==='string'&&v.length<=max;
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const exact=(v,keys)=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function findingKey(f){return JSON.stringify([f.severity,f.section,f.subject,f.message])}
export function createProject(id=crypto.randomUUID(),now=new Date().toISOString()){
 return {format:'aatrox.pbx-project',schemaVersion:VERSION,projectId:id,revision:1,createdAt:now,updatedAt:now,status:'draft',platform:'3cx',requirements:{customer:{name:'',reference:'',contact:'',contactNumber:'',contactEmail:''},sections:Object.fromEntries(SECTIONS.map(s=>[s,{status:'not-started',notes:''}])),records:emptyRecords(),telephony:blankTelephony(),callFlows:blankFlows(),blf:blankBLF()},configuration:{...Object.fromEntries(COLLECTIONS.map(k=>[k,[]]))},handoff:{state:'not-ready',deploymentPermitted:false},review:{overrides:[]},approvals:[]};
}
function validateVersion(p,version){
 const errors=[];
 const envelope=['format','schemaVersion','projectId','revision','createdAt','updatedAt','status','platform','requirements','configuration','handoff'];
 if(version>=16)envelope.push('review');
 if(version>=20)envelope.push('approvals');
 if(!exact(p,envelope)){
  if(!obj(p))return ['Invalid project envelope: expected a Discovery project object.'];
  const missing=envelope.filter(k=>!Object.hasOwn(p,k)),extra=Object.keys(p).filter(k=>!envelope.includes(k)).length;
  return ['Invalid project envelope: '+[missing.length?'missing required fields ('+missing.join(', ')+')':'',extra?extra+' unexpected top-level field'+(extra===1?'':'s'):''].filter(Boolean).join('; ')+'. Use a JSON project exported from PBX Discovery.'];
 }
 if(p.format!=='aatrox.pbx-project'||p.schemaVersion!==version)errors.push('Unsupported format or schema version');
 if(!uuid(p.projectId)||!Number.isSafeInteger(p.revision)||p.revision<1||!date(p.createdAt)||!date(p.updatedAt)||p.updatedAt<p.createdAt)errors.push('Invalid project identity or revision');
 if(p.status!=='draft'||p.platform!=='3cx')errors.push('Only 3CX discovery drafts are supported');
 if(!exact(p.handoff,['state','deploymentPermitted'])||p.handoff.state!=='not-ready'||p.handoff.deploymentPermitted!==false)errors.push('Deployment is not permitted in this preview');
 if(version>=16){
  if(!exact(p.review,['overrides'])||!Array.isArray(p.review.overrides)||p.review.overrides.length>500)errors.push('Invalid blocker override review data');
  else{
   const seen=new Set();
   for(const item of p.review.overrides){
    const valid=exact(item,['findingId','severity','section','subject','message','reason','createdAt'])
     &&item.severity==='blocker'
     &&WORKFLOW_SECTIONS.includes(item.section)
     &&text(item.findingId,8192)
     &&text(item.subject,2000)
     &&text(item.message,2000)
     &&text(item.reason,2000)&&item.reason.trim().length>=5
     &&date(item.createdAt)
     &&item.findingId===findingKey(item);
    if(!valid)errors.push('Invalid blocker override');
    if(seen.has(item.findingId))errors.push('Duplicate blocker override');
    seen.add(item.findingId);
   }
  }
 }
 if(!exact(p.requirements,version===1?['customer','sections']:version<4?['customer','sections','records']:version<6?['customer','sections','records','telephony']:version<18?['customer','sections','records','telephony','callFlows']:['customer','sections','records','telephony','callFlows','blf']))errors.push('Invalid requirements');
 else{
  const {customer,sections}=p.requirements;
  if(version>=2){const recordErrors=validateRecords(p.requirements.records,version);errors.push(...recordErrors);if(version>=4&&!recordErrors.length){const telErrors=validateTelephony(p.requirements.telephony,p.requirements.records,version);errors.push(...telErrors);if(version>=6&&!telErrors.length)errors.push(...validateFlows(p.requirements.callFlows,p.requirements.records,p.requirements.telephony,version))}}
  if(version>=18&&!validateRecords(p.requirements.records,version).length)errors.push(...(version===18?validateLegacyBLF(p.requirements.blf,p.requirements.records):validateBLF(p.requirements.blf,p.requirements.records)));
  const customerFields=version>=17?['name','reference','contact','contactNumber','contactEmail']:version>=13?['name','reference','contact','contactNumber']:['name','reference','contact'];
  const customerCandidate=version<17&&customer?.contactEmail===''?Object.fromEntries(Object.entries(customer).filter(([key])=>key!=='contactEmail')):customer;
  const validCustomer=exact(customerCandidate,customerFields)||(version>=17&&exact(customerCandidate,customerFields.filter(key=>key!=='contactEmail')));
  if(!validCustomer||!Object.values(customerCandidate).every(v=>text(v,200)))errors.push('Invalid customer details');
  else if(customerCandidate.contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerCandidate.contactEmail))errors.push('Invalid customer contact email');
  if(!exact(sections,SECTIONS))errors.push('Invalid consultation sections');
  else for(const s of SECTIONS){const a=sections[s];if(!exact(a,['status','notes'])||!STATUSES.includes(a.status)||!text(a.notes))errors.push('Invalid section: '+s);}
 }
 if(version>=20){
  if(!Array.isArray(p.approvals)||p.approvals.length>APPROVAL_LIMIT)errors.push('Invalid approval history (maximum '+APPROVAL_LIMIT+' approvals)');
  else{
   let previousRevision=0,previousRecordedAt='';
   const approvalIds=new Set();
   for(const a of p.approvals){
    if(!exact(a,['id','approver','approvalDate','recordedBy','reference','recordedAt','snapshot','withdrawal'])||!uuid(a.id)||approvalIds.has(a.id)||!['approver','recordedBy','reference'].every(k=>text(a[k],k==='reference'?1000:200)&&a[k].trim())||!date(a.recordedAt)||a.recordedAt>p.updatedAt||a.recordedAt<previousRecordedAt||typeof a.approvalDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(a.approvalDate)||!date(a.approvalDate+'T00:00:00.000Z')||a.approvalDate>new Date(Date.parse(a.recordedAt)+86400000).toISOString().slice(0,10)){
     errors.push('Invalid customer approval record');continue;
    }
    if(a.withdrawal!==null&&(!exact(a.withdrawal,['recordedBy','reason','recordedAt'])||!text(a.withdrawal.recordedBy,200)||!a.withdrawal.recordedBy.trim()||!text(a.withdrawal.reason,1000)||!a.withdrawal.reason.trim()||!date(a.withdrawal.recordedAt)||a.withdrawal.recordedAt<a.recordedAt||a.withdrawal.recordedAt>p.updatedAt)){
     errors.push('Invalid approval withdrawal record');continue;
    }
    approvalIds.add(a.id);
    const snapshot=a.snapshot;
    if(!obj(snapshot)||snapshot.projectId!==p.projectId||snapshot.createdAt!==p.createdAt||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<=previousRevision||snapshot.revision>=p.revision||snapshot.updatedAt>a.recordedAt||validateVersion(snapshot,19).length){
     errors.push('Invalid or mismatched approved project snapshot');continue;
    }
    previousRevision=snapshot.revision;previousRecordedAt=a.withdrawal?.recordedAt||a.recordedAt;
   }
  }
 }
 if(!exact(p.configuration,COLLECTIONS)||!COLLECTIONS.every(k=>Array.isArray(p.configuration[k])&&p.configuration[k].length===0))errors.push('Configuration translation is not enabled; configuration collections must be empty');
 return errors;
}
export function validateProject(p){return validateVersion(p,VERSION)}
export function parseProject(raw){
 if(!text(raw,2097152)||new TextEncoder().encode(raw).length>2097152)throw Error('Project must be JSON, maximum 2 MiB');
 let p;try{p=JSON.parse(raw)}catch{throw Error('Invalid JSON')}
 if(!obj(p)||p.format!=='aatrox.pbx-project')throw Error('Invalid project envelope: select a JSON project exported from PBX Discovery, not a call flow or handover file.');
 if(!Number.isInteger(p.schemaVersion)||p.schemaVersion<1)throw Error('Invalid project envelope: missing or invalid schema version.');
 if(p.schemaVersion>VERSION)throw Error('This project was exported using a newer Discovery schema. Update PBX Discovery before importing.');
 if([1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19].includes(p.schemaVersion)){
  const v=p.schemaVersion,oldErrors=validateVersion(p,v);if(oldErrors.length)throw Error(oldErrors.join('; '));
  const records=v===1?emptyRecords():p.requirements.records;
  if(v<3)records.departments=records.departments.map(d=>({...d,officeHours:blankHours()}));
  if(v<17)records.users=records.users.map(user=>({...user,mobile:''}));
  const customer=v>=13?{...p.requirements.customer,contactEmail:v>=17?p.requirements.customer.contactEmail||'':''}:{...p.requirements.customer,contactNumber:'',contactEmail:''};
  p={...p,schemaVersion:VERSION,approvals:[],review:v>=16?p.review:{overrides:[]},requirements:{...p.requirements,customer,records,telephony:v===4?migrateTelephonyV4(p.requirements.telephony):v>=5?p.requirements.telephony:blankTelephony(),callFlows:v>=6?p.requirements.callFlows:blankFlows(),blf:v===18?migrateBLF(p.requirements.blf):v>=19?p.requirements.blf:blankBLF()}};
 }
 const errors=validateProject(p);if(errors.length)throw Error(errors.join('; '));return p;
}
export function builderProject(p){
 const {approvals,...candidate}=structuredClone(p);
 candidate.schemaVersion=19;
 const errors=validateVersion(candidate,19);if(errors.length)throw Error(errors.join('; '));
 return candidate;
}
export function revise(p,now=new Date().toISOString()){
 const result={...p,revision:p.revision+1,updatedAt:now};const errors=validateProject(result);if(errors.length)throw Error(errors.join('; '));return result;
}
export function progress(p){
 const complete=WORKFLOW_SECTIONS.filter(s=>p.requirements.sections[s].status==='complete').length;
 return {complete,total:WORKFLOW_SECTIONS.length,percent:Math.round(100*complete/WORKFLOW_SECTIONS.length)};
}
export function withFindingOverride(project,finding,reason,now=new Date().toISOString()){
 if(finding?.severity!=='blocker'||!WORKFLOW_SECTIONS.includes(finding.section)||finding.subject==='Consultation status')throw Error('Only an individual requirement blocker can be overridden.');
 const acceptedReason=typeof reason==='string'?reason.trim():'';
 if(acceptedReason.length<5||acceptedReason.length>2000)throw Error('Enter an override reason of at least 5 characters.');
 const findingId=findingKey(finding);
 const override={findingId,severity:'blocker',section:finding.section,subject:finding.subject,message:finding.message,reason:acceptedReason,createdAt:now};
 const overrides=[...(project.review?.overrides||[]).filter(item=>item.findingId!==findingId),override];
 return {...project,review:{...project.review,overrides}};
}
export function withoutFindingOverride(project,findingId){
 const overrides=(project.review?.overrides||[]).filter(item=>item.findingId!==findingId);
 if(overrides.length===(project.review?.overrides||[]).length)return project;
 return {...project,review:{...project.review,overrides}};
}
export function withSectionStatus(project,key,value){
 if(!WORKFLOW_SECTIONS.includes(key)||!STATUSES.includes(value))throw Error('Select a valid workflow section and status.');
 if(project.requirements.sections[key].status===value)return project;
 const sections={...project.requirements.sections,[key]:{...project.requirements.sections[key],status:value}};
 return {...project,requirements:{...project.requirements,sections}};
}
export function draftStatus(p,current,edited=[]){
 const keys=new Set([current,...edited].filter(k=>WORKFLOW_SECTIONS.includes(k)));
 const changes=[...keys].filter(k=>['not-started','in-progress'].includes(p.requirements.sections[k].status));
 if(!changes.length)return p;
 const sections={...p.requirements.sections};
 for(const k of changes)sections[k]={...sections[k],status:'awaiting-information'};
 return {...p,requirements:{...p.requirements,sections}};
}
// Prepare and persist the complete draft before publishing any new in-memory state.
export function persistDraft(project,write,{updateStatus=false,current=null,edited=[],dirty=false}={}){
 const candidate=updateStatus?draftStatus(project,current,edited):project;
 const next=dirty||candidate!==project?revise(candidate):candidate;
 const errors=validateProject(next);if(errors.length)throw Error(errors.join('; '));
 const serialized=JSON.stringify(next);parseProject(serialized);
 write(serialized);
 return next;
}
export function adjacentPage(page,direction){
 const i=WORKFLOW_PAGES.indexOf(page);
 if(i<0||![-1,1].includes(direction))return null;
 return WORKFLOW_PAGES[i+direction]||null;
}
export function handoffReport(p){const errors=validateProject(p);return {valid:!errors.length,offline:{ready:false,reason:'Configuration translation not implemented'},live:{ready:false,reason:'Live draft mapping not implemented'},errors,issues:errors.length?[]:flowHandoffIssues(p.requirements.callFlows)}}
