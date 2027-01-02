// Deterministic synthetic acceptance projects; no live PBX, carrier or customer data.
import {createProject,WORKFLOW_SECTIONS} from '../../public/project-model.js';
import {blankRecord,upsertRecord,bulkUsers} from '../../public/discovery-records.js';
import {blankDid,blankPort,addNumbers,putTelephony} from '../../public/discovery-telephony.js';
import {blankTemplate,assignBLF} from '../../public/discovery-blf.js';
import {makeFlow,discoveryGraph,configureDigitalReceptionist,configureRingGroup,configureCallQueue,configurePrompt,putFlow} from '../../public/discovery-flow-model.js';
import {createDraftHistory,defaultCallQueueSettings} from '../../public/live-flow-draft-model.js';
export const scenarios={
 simple:{sites:1,departments:1,users:10,flows:1,templates:1},
 medium:{sites:3,departments:5,users:50,flows:5,templates:3},
 complex:{sites:15,departments:20,users:300,flows:20,templates:10}
};
export function acceptanceProject(size){
 const counts=scenarios[size];if(!counts)throw Error('Unknown synthetic scenario');
 let seq=0;const id=()=> '00000000-0000-4000-8000-'+String(++seq).padStart(12,'0');
 const p=createProject(id(),'2027-01-01T00:00:00.000Z'),r=p.requirements;
 r.customer={name:'Synthetic '+size+' customer',reference:'QA-'+size,contact:'Test Coordinator',contactNumber:'',contactEmail:'qa@example.invalid'};
 for(let i=0;i<counts.sites;i++)r.records=upsertRecord(r.records,'sites',{...blankRecord('sites',id()),name:'Site '+(i+1),address:'Synthetic address '+(i+1),notes:'QA_PRIVATE_SITE'});
 for(let i=0;i<counts.departments;i++){
  const d={...blankRecord('departments',id()),name:'Department '+(i+1)};
  d.officeHours.timezone=i%2?'Australia/Sydney':'Australia/Perth';d.officeHours.days.monday.BreakStart='12:00';d.officeHours.days.monday.BreakEnd='13:00';
  r.records=upsertRecord(r.records,'departments',d);
 }
 // Use the actual bulk-user input path, within the 250-row limit.
 for(let i=0;i<counts.departments;i++){
  const rows=[];for(let n=i;n<counts.users;n+=counts.departments)rows.push(['QAUser',String(n+1).padStart(3,'0'),'user'+(n+1)+'@example.invalid',String(1000+n)].join('\t'));
  r.records=bulkUsers(r.records,rows.join('\n'),{departmentId:r.records.departments[i].id,siteId:r.records.sites[i%counts.sites].id},id);
 }
 // Move a user to another physical location while retaining department membership.
 if(counts.sites>1)r.records=upsertRecord(r.records,'users',{...r.records.users[0],siteId:r.records.sites[1].id});
 for(let i=0;i<counts.users;i++)if(i%5!==4)r.records=upsertRecord(r.records,'handsets',{...blankRecord('handsets',id()),make:'Yealink',model:'T54W',userId:r.records.users[i].id,notes:'QA_PRIVATE_HANDSET'});
 for(let i=0;i<counts.templates;i++){
  const t=blankTemplate('QA BLF '+(i+1),'Yealink','T54W',id());
  t.keys[0]={type:'BLF',userId:r.records.users[i].id};t.keys[1]={type:'Shared Park',slot:'SP1'};t.keys[2]={type:'Custom Speed Dial',firstName:'QA',lastName:'Number',number:'1234'};
  r.blf.templates.push(t);
 }
 for(let i=0;i<counts.users;i++)r.blf=assignBLF(r.blf,r.records.users[i].id,r.blf.templates[i%counts.templates].id);
 const numbers=Array.from({length:counts.flows},(_,i)=>'085550'+String(100+i).padStart(4,'0'));
 r.telephony=addNumbers(r.telephony,r.records,numbers,{requirement:'retain'},id);
 const graph=discoveryGraph(r.records);
 for(let i=0;i<counts.flows;i++){
  const department=r.records.departments[i],members=r.records.users.filter(u=>u.departmentId===department.id).map(u=>u.id),num=5000+i*3;
  const f=makeFlow(r.records,{name:'Flow '+(i+1),existingId:'department:'+department.id,didIds:[r.telephony.dids[i].id]},id());
  const h=createDraftHistory(f.doc,f.id);
  const ivr=h.add('ivrs',340,40),queue=h.add('queues',640,40),ring=h.add('ringGroups',640,240),after=h.add('prompts',340,240),holiday=h.add('prompts',340,440),end=h.add('hangup',940,240);
  h.importDocument(configureDigitalReceptionist(h.doc,ivr,{name:'Menu '+(i+1),number:String(num),description:'',welcomePrompt:'Welcome to QA',repeatOnInvalid:false,timeoutSeconds:8,menuOptions:[{digit:'1',label:'Queue'},{digit:'2',label:'Ring group'}]}));
  h.importDocument(configureCallQueue(h.doc,queue,{...defaultCallQueueSettings(),name:'Queue '+(i+1),number:String(num+1),departmentId:department.id,memberIds:members},graph));
  h.importDocument(configureRingGroup(h.doc,ring,{name:'Ring '+(i+1),number:String(num+2),departmentId:department.id,strategy:'ring-all',ringSeconds:20,memberIds:members},graph));
  h.importDocument(configurePrompt(h.doc,after,{name:'After-hours message '+(i+1),script:'Outside office hours',audioReference:'QA_PRIVATE_AUDIO'}));
  h.importDocument(configurePrompt(h.doc,holiday,{name:'Holiday message '+(i+1),script:'Closed for holiday',audioReference:'QA_PRIVATE_AUDIO'}));
  for(const [a,b,label] of [[f.entryId,ivr,'Office hours'],[f.entryId,after,'Out of office'],[f.entryId,after,'Break time'],[f.entryId,holiday,'Holidays'],[ivr,queue,'Key 1'],[ivr,ring,'Key 2'],[ivr,end,'No input'],[ivr,end,'Invalid input'],[queue,end,'No answer / overflow'],[ring,end,'No answer'],[after,end,'After prompt'],[holiday,end,'After prompt']])h.connect(a,b,label);
  r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 }
 for(const x of WORKFLOW_SECTIONS)r.sections[x].status='complete';
 r.sections.actions.notes='QA_PRIVATE_ACTION needs engineering follow-up';
 return p;
}
