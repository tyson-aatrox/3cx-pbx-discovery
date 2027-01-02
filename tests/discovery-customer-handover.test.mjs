import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptanceProject} from './fixtures/acceptance-project.mjs';
import {buildHandover} from '../public/discovery-handover.js';
import {groupOpeningHours,customerPeriodGraph,customerRouteLabel} from '../public/discovery-customer-handover.js';
import {defaultHours,blankHours} from '../public/discovery-hours.js';
import {createDraftHistory} from '../public/live-flow-draft-model.js';
import {configureDigitalReceptionist,configurePrompt,putFlow} from '../public/discovery-flow-model.js';

test('Identical schedules group across departments, matching days condense, and breaks retain their own days',()=>{
 const h=defaultHours();h.timezone='Australia/Perth';h.days.monday.BreakStart='12:00';h.days.monday.BreakEnd='13:00';
 const groups=groupOpeningHours([{name:'Reception',officeHours:h},{name:'Sales',officeHours:structuredClone(h)},{name:'Accounts',officeHours:{...structuredClone(h),timezone:'Australia/Sydney'}}]);
 assert.equal(groups.length,2);assert.deepEqual(groups[0].names,['Reception','Sales']);
 assert.deepEqual(groups[0].office,[{days:'Monday – Friday',hours:'9:00 am – 5:00 pm',status:'open'},{days:'Saturday – Sunday',hours:'Closed',status:'closed'}]);
 assert.deepEqual(groups[0].breaks,[{days:'Monday',hours:'12:00 pm – 1:00 pm'}]);
 assert.equal(groupOpeningHours([{name:'Unknown',officeHours:blankHours()}])[0].office[0].hours,'To be confirmed');
});
test('Period graphs retain all reachable connections without mixing break, after-hours or holiday paths',()=>{
 const p=acceptanceProject('simple'),f=p.requirements.callFlows[0],before=structuredClone(f.doc);
 const [b,a,h,br]=['Office hours','Out of office','Holidays','Break time'].map(period=>customerPeriodGraph(f.doc,f.entryId,period));
 assert.equal(b.nodes.length,5);assert.equal(b.edges.length,7);
 assert.deepEqual(a.edges.map(e=>e.label),['Out of office','After prompt']);
 assert.deepEqual(br.edges.map(e=>e.label),['Break time','After prompt']);
 assert.deepEqual(h.edges.map(e=>e.label),['Holidays','After prompt']);
 assert.deepEqual(f.doc,before);
 const html=buildHandover(p,'customer').html;assert.match(html,/class="period-pair"/);
 assert.match(html,/Outside business hours<br>During a break/);
 assert.doesNotMatch(html,/<h5>During a break<\/h5>/);
});
test('Distinct break destinations get a separate diagram; missing entry never invents a destination',()=>{
 const p=acceptanceProject('simple'),r=p.requirements,f=r.callFlows[0];
 const holiday=f.doc.nodes.find(n=>n.label.startsWith('Holiday message')),breakEdge=f.doc.edges.find(e=>e.label==='Break time');
 breakEdge.to=holiday.id;
 const html=buildHandover(p,'customer').html;assert.match(html,/<h5>During a break<\/h5>/);
 assert.deepEqual(customerPeriodGraph(f.doc,'','Holidays'),{entryId:'',nodes:[],edges:[]});
});
test('Complex menu, shared destinations, cycles and long labels remain finite, legible, and complete',()=>{
 const p=acceptanceProject('simple'),r=p.requirements,f=r.callFlows[0],h=createDraftHistory(f.doc,f.id),ivr=f.doc.nodes.find(n=>n.kind==='ivrs');
 const opts=Array.from({length:10},(_,i)=>({digit:String(i),label:'Option '+i+' customer choice'}));
 h.importDocument(configureDigitalReceptionist(h.doc,ivr.id,{...ivr.row,name:'A <very> long welcome menu '+ 'with descriptive terminology '.repeat(2),number:ivr.number,menuOptions:opts}));
 for(let i=0;i<10;i++){
  if(i===1||i===2)continue;
  const node=h.add('prompts',100+i*100,300);
  h.importDocument(configurePrompt(h.doc,node,{name:'Message '+i,script:'PRIVATE',audioReference:'PRIVATE.wav'}));h.connect(ivr.id,node,'Key '+i);
  h.connect(node,ivr.id,'After prompt');
 }
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 const before=structuredClone(p),html=buildHandover(p,'customer').html;
 assert.match(html,/class="route-map"/);assert.match(html,/Continue at Step/);assert.match(html,/&lt;very&gt;/);
 for(const o of opts)assert.ok(html.includes('Press '+o.digit+' · '+o.label),o.label);
 assert.doesNotMatch(html,/PRIVATE|PRIVATE.wav|Key [0-9]|ENTRY POINT|<script/);
 assert.deepEqual(p,before);
});
test('Translation does not turn failed answer into a call termination',()=>{
 assert.equal(customerRouteLabel({}, {label:'No answer / overflow'}),'Nobody answers / group unavailable');
 assert.equal(customerRouteLabel({}, {label:'After prompt'}),'After the message');
 assert.equal(customerRouteLabel({}, {label:'Invalid input'}),'Unavailable option selected');
});

// Exercise the same validated draft mutation + save/reload path as the editor.
import {parseProject,persistDraft} from '../public/project-model.js';
const periodBody=(html,period)=>html.split('<div class="period '+period+'"><h4>')[1]?.split(/<div class="period |<\/article>\s*<\/section>/)[0]||'';
function saveHolidayChange(p,kind,{asEntry=false,upstreamHoliday=false}={}){
 const r=p.requirements,f=r.callFlows[0],source=f.doc.nodes.find(n=>n.kind===kind),end=f.doc.nodes.find(n=>n.kind==='hangup');
 const h=createDraftHistory(f.doc,f.id);
 const connectHoliday=(from,to)=>{
  const old=h.doc.edges.find(e=>e.from===from&&e.label==='Holidays');
  if(old)h.disconnect(old.from,old.to,old.label,old.kind);
  h.connect(from,to,'Holidays');
 };
 if(upstreamHoliday)connectHoliday(f.entryId,source.id);
 connectHoliday(source.id,end.id);
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,entryId:asEntry?source.id:f.entryId,doc:h.doc});
 let stored;
 const saved=persistDraft(p,json=>{stored=json},{dirty:true,current:'callFlows',edited:['callFlows']});
 assert.equal(saved.revision,p.revision+1);
 return {saved:parseProject(stored),sourceId:source.id,endId:end.id};
}
test('Saved Department holiday reassignment to End Call replaces the old announcement in the regenerated report',()=>{
 const p=acceptanceProject('simple'),old=buildHandover(p,'customer').html;
 assert.match(periodBody(old,'holiday'),/Holiday message 1/);
 const {saved,sourceId,endId}=saveHolidayChange(p,'departments');
 const html=buildHandover(saved,'customer').html,holiday=periodBody(html,'holiday');
 assert.match(holiday,/On a holiday/);assert.match(holiday,/<strong>Call ends<\/strong>/);
 assert.doesNotMatch(holiday,/Holiday message 1|After-hours message|Menu 1|Press 1/);
 assert.match(periodBody(html,'after'),/After-hours message 1/);
 assert.match(periodBody(html,'business'),/Menu 1/);
 assert.match(html,/Customer review copy · Revision 2/);
 const f=saved.requirements.callFlows[0];
 assert.deepEqual(customerPeriodGraph(f.doc,sourceId,'Holidays').edges.map(e=>[e.from,e.to,e.label]),[[sourceId,endId,'Holidays']]);
});
for(const kind of ['ivrs','queues','ringGroups','pagingGroups']){
 test(kind+' holiday override takes precedence over normal routes',()=>{
  const p=acceptanceProject('simple');
  if(kind==='pagingGroups'){
   // Fixture has a queue and ring group. A paging group uses the same
   // availability outputs as ring groups, but its strategy is fixed.
   const n=p.requirements.callFlows[0].doc.nodes.find(n=>n.kind==='ringGroups');
   n.kind='pagingGroups';n.row.strategy='paging';n.label='Paging 1';
  }
  const {saved,sourceId,endId}=saveHolidayChange(p,kind,{asEntry:true});
  const f=saved.requirements.callFlows[0],h=customerPeriodGraph(f.doc,sourceId,'Holidays');
  assert.deepEqual(h.nodes.map(n=>n.id),[sourceId,endId]);
  assert.deepEqual(h.edges.map(e=>e.label),['Holidays']);
  const html=buildHandover(saved,'customer').html,holiday=periodBody(html,'holiday');
  assert.match(holiday,/On a holiday/);assert.match(holiday,/<strong>Call ends<\/strong>/);
  assert.doesNotMatch(holiday,/Press \d|No option selected|Unavailable option selected|Nobody answers/);
  assert.match(periodBody(html,'business'),kind==='ivrs'?/Press 1/:/Nobody answers/);
 });
}
test('A downstream holiday End Call override is shown if the entry holiday route reaches that component',()=>{
 const p=acceptanceProject('simple'),{saved,sourceId,endId}=saveHolidayChange(p,'ivrs',{upstreamHoliday:true});
 const f=saved.requirements.callFlows[0],holiday=customerPeriodGraph(f.doc,f.entryId,'Holidays');
 assert.deepEqual(holiday.edges.map(e=>[e.from,e.to,e.label]),[[f.entryId,sourceId,'Holidays'],[sourceId,endId,'Holidays']]);
 const html=periodBody(buildHandover(saved,'customer').html,'holiday');
 assert.match(html,/Menu 1/);assert.match(html,/<strong>Call ends<\/strong>/);
 assert.doesNotMatch(html,/Press 1|Queue 1|Ring 1|Holiday message 1/);
});
test('After-hours and break overrides use the same priority, without changing business-hours menu',()=>{
 const p=acceptanceProject('simple'),r=p.requirements,f=r.callFlows[0],ivr=f.doc.nodes.find(n=>n.kind==='ivrs'),end=f.doc.nodes.find(n=>n.kind==='hangup'),prompt=f.doc.nodes.find(n=>n.label.startsWith('Holiday message'));
 const h=createDraftHistory(f.doc,f.id);
 h.connect(ivr.id,end.id,'Out of office');h.connect(ivr.id,prompt.id,'Break time');
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,entryId:ivr.id,doc:h.doc});
 const html=buildHandover(p,'customer').html;
 assert.match(periodBody(html,'business'),/Press 1/);
 assert.match(periodBody(html,'after'),/Outside business hours[\s\S]*Call ends/);
 assert.match(periodBody(html,'after'),/<h5>During a break<\/h5>[\s\S]*Holiday message 1/);
 assert.doesNotMatch(periodBody(html,'after'),/Press 1|No option selected|Nobody answers/);
});
test('Disconnected department holidays default to End Call; unreachable downstream overrides remain excluded',()=>{
 const p=acceptanceProject('simple'),r=p.requirements,f=r.callFlows[0],ivr=f.doc.nodes.find(n=>n.kind==='ivrs'),end=f.doc.nodes.find(n=>n.kind==='hangup'),h=createDraftHistory(f.doc,f.id);
 const holiday=f.doc.edges.find(e=>e.from===f.entryId&&e.label==='Holidays');
 h.disconnect(holiday.from,holiday.to,holiday.label,holiday.kind);h.connect(ivr.id,end.id,'Holidays');
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 const diagram=periodBody(buildHandover(p,'customer').html,'holiday');
 assert.match(diagram,/Call ends/);assert.doesNotMatch(diagram,/To be confirmed|Menu 1/);
});

test('Customer handover shows default no-input, repeat greeting and unanswered calls while missing configured keys remain unconfirmed',()=>{
 const p=acceptanceProject('simple'),r=p.requirements,f=r.callFlows[0],h=createDraftHistory(f.doc,f.id),ivr=f.doc.nodes.find(n=>n.kind==='ivrs');
 const matches=['No input','Invalid input','No answer / overflow','No answer'];
 for(const edge of h.doc.edges.filter(e=>matches.includes(e.label)||e.from===ivr.id&&e.label==='Key 2'))h.disconnect(edge.from,edge.to,edge.label,edge.kind);
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 const html=periodBody(buildHandover(p,'customer').html,'business');
 assert.match(html,/No option selected[\s\S]*Call ends/);
 assert.match(html,/Unavailable option selected[\s\S]*Repeat greeting/);
 assert.match(html,/Nobody answers[\s\S]*Call ends/);
 assert.match(html,/Press 2[\s\S]*To be confirmed/);
});
