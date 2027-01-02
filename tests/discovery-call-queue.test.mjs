import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,validateProject,handoffReport} from '../public/project-model.js';
import {blankRecord,emptyRecords,upsertRecord} from '../public/discovery-records.js';
import {blankTelephony} from '../public/discovery-telephony.js';
import {makeFlow,putFlow,discoveryGraph,configureCallQueue,validCallQueueSettings,QUEUE_STRATEGIES,queueMemberOrderApplies,validateFlows} from '../public/discovery-flow-model.js';
import {createDraftHistory,defaultCallQueueSettings,outputs} from '../public/live-flow-draft-model.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 let r=emptyRecords();
 r=upsertRecord(r,'departments',{...blankRecord('departments',id(1)),name:'Customer Service'});
 r=upsertRecord(r,'users',{...blankRecord('users',id(2)),firstName:'Alex',lastName:'Agent',extension:'101',departmentId:id(1)});
 r=upsertRecord(r,'users',{...blankRecord('users',id(3)),firstName:'Sam',lastName:'Support',extension:'102',departmentId:id(1)});
 const t=blankTelephony(),f=makeFlow(r,{name:'Support Queue',kind:'queues'},id(4));
 const data={
  name:'Support Queue',number:'800',description:'Incoming support calls',agentAvailabilityNotes:'Agents log in at shift start; overflow after queue timeout.',departmentId:id(1),
  strategy:'prioritised-hunt',ringSeconds:30,maxWaitSeconds:1800,maxCallers:null,memberIds:[id(2),id(3)],
  introPrompt:'Welcome to support.',playIntroInFull:true,musicOnHold:'Support hold music',
  comfortPromptsEnabled:true,comfortPromptIntervalSeconds:60,
  announcementMode:'queue-position',announcementIntervalSeconds:60,wrapUpSeconds:null,slaSeconds:null
 };
 return {r,t,f,data,g:discoveryGraph(r)};
}
test('Call Queue defaults use Ring All, 30-second ring time and 30-minute wait limit',()=>{
 const {f}=fixture();
 assert.deepEqual(f.doc.nodes[0].row,defaultCallQueueSettings());
 assert.equal(f.doc.nodes[0].row.strategy,'ring-all');
 assert.equal(f.doc.nodes[0].row.ringSeconds,30);
 assert.equal(f.doc.nodes[0].row.maxWaitSeconds,1800);
 assert.deepEqual(outputs(f.doc.nodes[0]),['No answer / overflow','Out of office','Break time','Holidays']);
 const h=createDraftHistory({nodes:[],edges:[],truncated:false});
 const n=h.add('queues',40,40);
 assert.deepEqual(h.doc.nodes[0].row,defaultCallQueueSettings());
 assert.equal(h.doc.nodes[0].id,n);
});
test('Call Queue supports all standard 3CX polling strategies and only priority strategies use member ordering',()=>{
 assert.deepEqual(QUEUE_STRATEGIES.map(x=>x.label),['Ring All','Prioritised Hunt','Hunt Random Start','Round Robin','Longest Waiting','Least Talk Time','Fewest Answered','Hunt by Threes Random','Hunt by Threes Prioritised']);
 assert.equal(queueMemberOrderApplies('prioritised-hunt'),true);
 assert.equal(queueMemberOrderApplies('hunt-threes-prioritised'),true);
 for(const s of ['ring-all','hunt-random-start','round-robin','longest-waiting','least-talk-time','fewest-answered','hunt-threes-random'])assert.equal(queueMemberOrderApplies(s),false);
});
test('Call Queue configuration stores users, department, caller experience and edition-dependent options',()=>{
 const {r,t,f,data,g}=fixture(),doc=configureCallQueue(f.doc,f.entryId,data,g),n=doc.nodes[0];
 assert.equal(n.label,'Support Queue');assert.equal(n.number,'800');
 assert.equal(n.row.description,'Incoming support calls');assert.equal(n.row.agentAvailabilityNotes,'Agents log in at shift start; overflow after queue timeout.');assert.equal(n.row.departmentId,id(1));
 assert.equal(n.row.strategy,'prioritised-hunt');assert.equal(n.row.ringSeconds,30);assert.equal(n.row.maxWaitSeconds,1800);
 assert.deepEqual(n.row.memberIds,[id(2),id(3)]);
 assert.equal(n.row.introPrompt,'Welcome to support.');assert.equal(n.row.playIntroInFull,true);
 assert.equal(n.row.musicOnHold,'Support hold music');assert.equal(n.row.comfortPromptsEnabled,true);
 assert.equal(n.row.comfortPromptIntervalSeconds,60);assert.equal(n.row.announcementMode,'queue-position');
 const extended=configureCallQueue(f.doc,f.entryId,{...data,maxCallers:10,wrapUpSeconds:45,slaSeconds:120},g).nodes[0].row;
 assert.equal(extended.maxCallers,10);assert.equal(extended.wrapUpSeconds,45);assert.equal(extended.slaSeconds,120);
 const p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=putFlow([],r,t,{...f,doc});
 assert.deepEqual(parseProject(JSON.stringify(p)),p);
});
test('Call Queue preserves all routing connections when settings or members change',()=>{
 const {r,t,f,data,g}=fixture(),h=createDraftHistory(f.doc),end=h.add('hangup',300,300);
 for(const route of outputs(f.doc.nodes[0]))if(route==='No answer / overflow'||route==='Out of office'||route==='Break time'||route==='Holidays')h.connect(f.entryId,end,route);
 const original=structuredClone(h.doc);
 const configured=configureCallQueue(h.doc,f.entryId,{...data,memberIds:[id(3),id(2)],maxWaitSeconds:900},g);
 assert.deepEqual(configured.edges,original.edges);
 assert.deepEqual(configured.nodes[0].row.memberIds,[id(3),id(2)]);
 assert.equal(configured.nodes[0].row.maxWaitSeconds,900);
});
test('Call Queue validates strategy, timing ranges, members, optional fields and caller experience',()=>{
 const {f,data,g}=fixture();
 const bad=[
  {strategy:'not-a-strategy'},{ringSeconds:0},{ringSeconds:601},{maxWaitSeconds:0},{maxWaitSeconds:86401},
  {maxCallers:0},{maxCallers:1001},{wrapUpSeconds:-1},{wrapUpSeconds:601},{slaSeconds:0},{slaSeconds:3601},
  {memberIds:[id(2),id(2)]},{memberIds:[id(999)]},{departmentId:id(999)},
  {comfortPromptsEnabled:true,comfortPromptIntervalSeconds:null},
  {comfortPromptsEnabled:true,comfortPromptIntervalSeconds:9},
  {announcementMode:'invalid'},{announcementIntervalSeconds:4},{playIntroInFull:'yes'},{comfortPromptsEnabled:'yes'},
  {number:'80A'},{name:' '}
 ];
 for(const patch of bad)assert.throws(()=>configureCallQueue(f.doc,f.entryId,{...data,...patch},g),undefined,JSON.stringify(patch));
 assert.equal(validCallQueueSettings(defaultCallQueueSettings()),true);
 assert.equal(validCallQueueSettings({...defaultCallQueueSettings(),unknown:'x'}),false);
});
test('Call Queue handoff review identifies missing department and members, not default overflow',()=>{
 const {r,t,f}=fixture(),p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[f];
 const issues=handoffReport(p).issues;
 assert.ok(issues.some(s=>s.includes('department not assigned')));
 assert.ok(issues.some(s=>s.includes('has no members')));
 assert.ok(!issues.some(s=>s.includes('agent availability / no-agents handling not documented')));
 assert.ok(!issues.some(s=>s.includes('no-answer / overflow destination not assigned')));
});
test('Deleted users and departments referenced by a saved queue are detected',()=>{
 const {r,t,f,data,g}=fixture(),doc=configureCallQueue(f.doc,f.entryId,data,g),flow={...f,doc};
 const noUser=structuredClone(r);noUser.users=noUser.users.filter(u=>u.id!==id(2));
 assert.ok(validateFlows([flow],noUser,t).some(e=>e.includes('Call Queue member no longer exists')));
 const noDepartment=structuredClone(r);noDepartment.departments=[];
 assert.ok(validateFlows([flow],noDepartment,t).some(e=>e.includes('Call Queue department no longer exists')));
});
test('Schema v10 migration retains legacy Call Queue nodes and their routes',()=>{
 const {r,t,f}=fixture(),h=createDraftHistory(f.doc),end=h.add('hangup',300,300);h.connect(f.entryId,end,'No answer / overflow');
 f.doc=h.doc;f.doc.nodes[0].row={};
 const p=createProject(id(99));p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[f];p.schemaVersion=10;delete p.approvals;delete p.requirements.blf;delete p.review;delete p.requirements.customer.contactNumber;
 const q=parseProject(JSON.stringify(p));assert.equal(q.schemaVersion,20);assert.deepEqual(q.requirements.callFlows,[f]);
});
test('Schema v11 rejects malformed queue settings but permits a legacy empty queue row',()=>{
 const {r,t,f,data,g}=fixture(),doc=configureCallQueue(f.doc,f.entryId,data,g),p=createProject(id(99));
 p.requirements.records=r;p.requirements.telephony=t;p.requirements.callFlows=[{...f,doc}];
 assert.deepEqual(validateProject(p),[]);
 const bad=structuredClone(p);bad.requirements.callFlows[0].doc.nodes[0].row.strategy='invalid';
 assert.ok(validateProject(bad).length);
 const legacy=structuredClone(p);legacy.requirements.callFlows[0].doc.nodes[0].row={};
 assert.deepEqual(validateProject(legacy),[]);
});
