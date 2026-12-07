import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFlowDraftEditor,memberPage,MEMBER_PAGE_SIZE} from '../public/discovery-flow-editor.js';
import {discoveryGraph,makeFlow} from '../public/discovery-flow-model.js';
import {emptyRecords,blankRecord,upsertRecord} from '../public/discovery-records.js';
const html=readFileSync(new URL('../public/discovery.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery-flow.css',import.meta.url),'utf8');
const editorSource=readFileSync(new URL('../public/discovery-flow-editor.js',import.meta.url),'utf8');
test('settings live in an accessible modal outside the canvas grid, and nodes have independent pencil controls',()=>{
 assert.match(html,/<dialog id="flowComponentDialog"[^>]+aria-labelledby="flowComponentTitle"/);
 assert.match(html,/<div id="flowDraftSettings"[^>]+hidden/);
 assert.doesNotMatch(html,/<aside id="flowDraftSettings"/);
 assert.equal((html.match(/id="flowDraftSettings"/g)||[]).length,1);
 assert.ok(editorSource.includes('data-draft-edit='));
 assert.ok(editorSource.includes("e.target.closest('[data-edge-remove],[data-draft-edit]')"));
 assert.ok(!editorSource.includes("classList.toggle('has-selection'"));
 assert.ok(css.includes('#flowComponentDialog[open]'));
 assert.ok(css.includes('overflow-y:auto'));
 assert.ok(css.includes('.flow-node-edit'));
 assert.ok(editorSource.includes("agentAvailabilityNotes:n.row?.agentAvailabilityNotes||''"));
});
test('component modal event lifecycle: pencil opens, settings auto-apply, undo restores, Done closes, canvas routing remains available',()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Mock());return nodes.get(id)};
 class Mock{
  constructor(){this.handlers={};this.dataset={};this.style={};this.hidden=true;this.open=false;this.value='';this.clientWidth=1000;this.clientHeight=600;this.firstElementChild=null;this.classList={toggle(){},remove(){},add(){}};}
  addEventListener(type,fn){(this.handlers[type]??=[]).push(fn)}
  emit(type,event={}){for(const fn of this.handlers[type]??[])fn(event)}
  showModal(){this.open=true}
  close(){this.open=false;this.emit('close')}
  focus(){document.activeElement=this}
  blur(){document.activeElement=null}
  contains(el){return el===this||el===get('flowComponentClose')||el===get('flowComponentDone')}
  replaceChildren(){this.innerHTML=''}
  getBoundingClientRect(){return {left:0,top:0,right:1000,bottom:600,width:1000,height:600}}
  querySelector(){return null}
  querySelectorAll(){return []}
 }
 const oldDoc=globalThis.document,oldWin=globalThis.window;
 globalThis.document={getElementById:get,activeElement:null,addEventListener(){},createElement(){return new Mock()}};
 globalThis.window={addEventListener(){}};
 try{
  let saved,failSave=true;
  const user1='00000000-0000-4000-8000-000000000001',user2='00000000-0000-4000-8000-000000000002';
  let r=emptyRecords();
  r=upsertRecord(r,'users',{...blankRecord('users',user1),firstName:'Alice',extension:'101',email:'alice@example.com'});
  r=upsertRecord(r,'users',{...blankRecord('users',user2),firstName:'Bob',extension:'102',email:'bob@example.com'});
  for(let i=3;i<=12;i++){
    const id='00000000-0000-4000-8000-'+String(i).padStart(12,'0');
    r=upsertRecord(r,'users',{...blankRecord('users',id),firstName:'Agent '+i,extension:String(100+i)});
  }
  const user12='00000000-0000-4000-8000-000000000012';
  const g=discoveryGraph(r),f=makeFlow(r,{name:'Reception',kind:'departments'});
  const end={id:'draft:terminal',kind:'hangup',label:'End call',number:'',row:{},imported:false,x:300,y:200,w:216,h:70};
  const ring=makeFlow(r,{name:'Reception group',kind:'ringGroups'}).doc.nodes[0];
  const queue=makeFlow(r,{name:'Support queue',kind:'queues'}).doc.nodes[0];
  const ivr=makeFlow(r,{name:'Auto attendant',kind:'ivrs'}).doc.nodes[0];
  const paging=makeFlow(r,{name:'Warehouse paging',kind:'pagingGroups'}).doc.nodes[0];
  const userNode=makeFlow(r,{name:'User destination',kind:'users'}).doc.nodes[0];
  const prompt=makeFlow(r,{name:'Announcement',kind:'prompts'}).doc.nodes[0];
  queue.row.description='Previous queue description';queue.row.agentAvailabilityNotes='Previous agent notes';
  ivr.row.description='Previous AA description';
  f.doc.nodes.push(end,ring,queue,ivr,paging,userNode,prompt);
  const ui=createFlowDraftEditor((doc,entryId)=>{if(failSave)throw Error('Quota exceeded');saved={doc,entryId};});
  const viewport=get('flowDraftViewport'),modal=get('flowComponentDialog'),settings=get('flowDraftSettings');
  const click=(kind,id)=>viewport.emit('click',{detail:0,stopPropagation(){},target:{closest(sel){return sel==='['+kind+']'?{dataset:{draftEdit:id,draftNode:id,draftPort:id}}:null}}});
  ui.open(g,f.entryId,f.doc,false,f.id);
  assert.equal(modal.open,false);
  assert.match(get('flowDraftSurface').innerHTML,/data-draft-edit=/);
  click('data-draft-node',f.entryId);
  assert.equal(modal.open,false);
  click('data-draft-edit',f.entryId);
  assert.equal(modal.open,true);
  assert.equal(settings.hidden,false);
  assert.equal(get('flowComponentTitle').textContent,'Reception');
  assert.match(settings.innerHTML,/flowDepartmentName/);
  assert.equal(modal.dataset.tabbed,'false');
  get('flowDepartmentRef').value='';get('flowDepartmentName').value='Main office';
  settings.emit('change',{target:getField('flowDepartmentName')});
  assert.equal(get('flowComponentTitle').textContent,'Main office');
  get('flowComponentUndo').onclick();
  assert.equal(get('flowComponentTitle').textContent,'Reception');
  get('flowComponentRedo').onclick();
  assert.equal(get('flowComponentTitle').textContent,'Main office');
  get('flowComponentDone').onclick();
  assert.equal(modal.open,false);assert.equal(settings.hidden,true);
  assert.equal(document.activeElement,viewport);
  click('data-draft-edit',f.entryId);
  assert.equal(get('flowComponentTitle').textContent,'Main office');
  assert.doesNotMatch(settings.innerHTML,/Connect destination|id="flowDraftConnections"/);
  get('flowComponentDone').onclick();
  click('data-draft-port',f.entryId);
  click('data-draft-node',end.id);
  assert.equal(get('flowDraftLinkDialog').open,true);
  get('flowDraftLinkOutput').value='Office hours';
  get('flowDraftLinkConfirm').onclick();
  assert.ok(!get('flowDraftSurface').innerHTML.includes('data-draft-edit="'+end.id+'"'));
  assert.ok(!get('flowDraftSurface').innerHTML.includes('data-draft-port="'+end.id+'"'));
  click('data-draft-edit',end.id);
  assert.equal(modal.open,false);
  click('data-draft-node',end.id);
  assert.equal(modal.open,false);
  assert.equal(get('flowDraftDeleteSelected').disabled,false);
  get('flowDraftDeleteSelected').onclick();
  assert.ok(!get('flowDraftSurface').innerHTML.includes('data-draft-node="'+end.id+'"'));
  assert.equal(get('flowDraftDeleteSelected').disabled,true);
  get('flowDraftUndo').onclick();
  assert.ok(get('flowDraftSurface').innerHTML.includes('data-draft-node="'+end.id+'"'));
  click('data-draft-edit',ring.id);
  assert.equal(modal.dataset.tabbed,'true');
  assert.match(settings.innerHTML,/flow-identity-row/);
  assert.match(settings.innerHTML,/flow-two-fields/);
  assert.match(settings.innerHTML,/data-member-id=/);
  assert.doesNotMatch(settings.innerHTML,/Connect destination|id="flowDraftConnections"|flowRgAddMember/);
  const set=(id,value)=>{getField(id).value=value};
  const action=dataset=>settings.emit('click',{target:{closest(sel){return sel==='button'?{dataset}:null}}});
  const tab=name=>action({componentTab:name});
  const selectedOnly=checked=>{const e=getField('flowMemberSelectedOnly');e.checked=checked;settings.emit('change',{target:e});};
  const member=(id,checked)=>{
    const e=getField('flowMember-'+id);e.dataset.memberId=id;e.checked=checked;
    settings.emit('change',{target:e});
  };
  const move=(prefix,index,delta)=>{
    const dataset={};dataset[prefix+'Move']=String(delta);dataset[prefix+'Index']=String(index);
    settings.emit('click',{target:{closest(sel){return sel==='button'?{dataset}:null}}});
  };
  set('flowRgName','Reception group');set('flowRgNumber','800');set('flowRgDepartment','');set('flowRgStrategy','prioritised-hunt');set('flowRgSeconds','20');
  assert.match(settings.innerHTML,/id="flowMembersPanel"[^>]*hidden/);
  tab('members');
  assert.equal(modal.dataset.tabbed,'true');
  assert.match(settings.innerHTML,/id="flowGeneralPanel"[^>]*hidden/);
  member(user1,true);member(user2,true);
  action({memberPage:'1'});
  assert.match(get('flowMembersPanel').innerHTML,/Page 2 of 2/);
  assert.match(get('flowMembersPanel').innerHTML,/112/);
  member(user12,true);
  assert.match(settings.innerHTML,/Members \(3\)/);
  assert.match(settings.innerHTML,/Page 2 of 2/);
  member(user12,false);
  assert.match(settings.innerHTML,/Members \(2\)/);
  action({memberPage:'-1'});
  assert.match(get('flowMembersPanel').innerHTML,/Page 1 of 2/);
  assert.match(settings.innerHTML,/Members \(2\)/);
  move('rg',1,-1);
  selectedOnly(true);
  assert.ok(get('flowMembersPanel').innerHTML.indexOf('Bob')<get('flowMembersPanel').innerHTML.indexOf('Alice'));
  assert.match(get('flowMembersPanel').innerHTML,/Showing 1–2 of 2/);
  member(user1,false);assert.match(settings.innerHTML,/Members \(1\)/);
  get('flowComponentUndo').onclick();assert.match(settings.innerHTML,/Members \(2\)/);
  get('flowComponentDone').onclick();
  click('data-draft-edit',queue.id);
  assert.equal(modal.dataset.tabbed,'true');
  assert.match(settings.innerHTML,/flow-three-fields/);
  assert.doesNotMatch(settings.innerHTML,/Connect destination|id="flowDraftConnections"|flowQueueDescription|flowQueueAgentAvailability|flowQueueAddMember/);
  for(const [id,v] of Object.entries({flowQueueName:'Support queue',flowQueueNumber:'801',flowQueueDepartment:'',flowQueueStrategy:'prioritised-hunt',flowQueueRingSeconds:'30',flowQueueMaxWait:'1800',flowQueueMaxCallers:'',flowQueueIntro:'',flowQueueMusic:'',flowQueueComfortInterval:'60',flowQueueAnnouncement:'none',flowQueueAnnouncementInterval:'60',flowQueueWrapUp:'',flowQueueSla:''}))set(id,v);
  get('flowQueueIntroFull').checked=false;get('flowQueueComfort').checked=false;
  tab('members');member(user1,true);member(user2,true);move('q',1,-1);
  assert.match(settings.innerHTML,/Members \(2\)/);
  selectedOnly(true);
  assert.ok(get('flowMembersPanel').innerHTML.indexOf('Bob')<get('flowMembersPanel').innerHTML.indexOf('Alice'));
  get('flowComponentDone').onclick();
  click('data-draft-edit',ivr.id);
  assert.equal(modal.dataset.tabbed,'false');
  assert.match(settings.innerHTML,/flow-identity-row/);
  assert.doesNotMatch(settings.innerHTML,/Connect destination|id="flowDraftConnections"|flowIvrDescription|Routing destinations|flowIvrRoutes|data-ivr-remove|add-option/);
  assert.deepEqual([...settings.innerHTML.matchAll(/data-ivr-option="([0-9])"/g)].map(m=>m[1]),Array.from({length:10},(_,i)=>String(i)));
  assert.match(settings.innerHTML,/aria-label="Menu key 1 label"[^>]*value="Option 1"/);
  get('flowComponentDone').onclick();
  click('data-draft-edit',paging.id);
  assert.equal(modal.dataset.tabbed,'true');
  assert.match(settings.innerHTML,/id="flowRgStrategy" disabled/);
  assert.match(settings.innerHTML,/<option value="paging" selected>Paging/);
  assert.doesNotMatch(settings.innerHTML,/value="ring-all"|value="prioritised-hunt"|Connect destination|id="flowDraftConnections"/);
  set('flowRgName','Warehouse paging');set('flowRgNumber','802');set('flowRgDepartment','');set('flowRgStrategy','ring-all');set('flowRgSeconds','20');
  tab('members');member(user1,true);
  action({memberPage:'1'});
  member(user12,true);
  assert.match(settings.innerHTML,/Members \(2\)/);
  assert.doesNotMatch(settings.innerHTML,/data-rg-move=/);
  get('flowComponentUndo').onclick();assert.match(settings.innerHTML,/Members \(1\)/);
  get('flowComponentRedo').onclick();assert.match(settings.innerHTML,/Members \(2\)/);
  get('flowComponentDone').onclick();
  click('data-draft-edit',userNode.id);
  assert.match(settings.innerHTML,/id="flowUserRef"/);
  assert.doesNotMatch(settings.innerHTML,/Connect destination|id="flowDraftConnections"/);
  set('flowUserName','User destination');set('flowUserNumber','');set('flowUserRef',user1);
  settings.emit('change',{target:getField('flowUserRef')});
  assert.equal(get('flowComponentTitle').textContent,'Alice');
  assert.match(get('flowDraftSurface').innerHTML,/<small class="flow-user-email">alice@example.com<\/small>/);
  assert.match(settings.innerHTML,/id="flowUserNumber"[^>]*value="101" readonly/);
  set('flowUserRef',user2);
  settings.emit('change',{target:getField('flowUserRef')});
  assert.equal(get('flowComponentTitle').textContent,'Bob');
  assert.match(get('flowDraftSurface').innerHTML,/<small class="flow-user-email">bob@example.com<\/small>/);
  assert.doesNotMatch(get('flowDraftSurface').innerHTML,/alice@example.com/);
  get('flowComponentUndo').onclick();assert.equal(get('flowComponentTitle').textContent,'Alice');
  get('flowComponentRedo').onclick();assert.equal(get('flowComponentTitle').textContent,'Bob');
  set('flowUserName','Bob');set('flowUserNumber','102');set('flowUserRef','');
  settings.emit('change',{target:getField('flowUserRef')});
  assert.match(settings.innerHTML,/id="flowUserNumber"[^>]*value=""/);
  get('flowComponentUndo').onclick();assert.equal(get('flowComponentTitle').textContent,'Bob');
  get('flowComponentDone').onclick();
  click('data-draft-edit',prompt.id);
  assert.match(settings.innerHTML,/id="flowPromptScript"/);
  assert.match(settings.innerHTML,/id="flowPromptAudio"/);
  assert.doesNotMatch(settings.innerHTML,/Extension number|Connect destination|id="flowDraftConnections"/);
  set('flowPromptName','Welcome announcement');set('flowPromptScript','Welcome to our office.');set('flowPromptAudio','welcome.wav');
  settings.emit('change',{target:getField('flowPromptScript')});
  assert.equal(get('flowComponentTitle').textContent,'Welcome announcement');
  get('flowComponentDone').onclick();
  click('data-draft-port',prompt.id);click('data-draft-node',end.id);
  get('flowDraftSave').onclick();
  assert.equal(ui.isOpen(),true);
  assert.equal(ui.hasDrafts(),true);
  assert.equal(saved,undefined);
  assert.match(get('flowDraftNotice').textContent,/Save flow failed: Quota exceeded/);
  failSave=false;
  get('flowDraftSave').onclick();
  assert.equal(ui.isOpen(),false);
  const savedPrompt=saved.doc.nodes.find(n=>n.id===prompt.id);
  assert.deepEqual(savedPrompt.row,{script:'Welcome to our office.',audioReference:'welcome.wav'});
  assert.equal(savedPrompt.number,'');
  assert.ok(saved.doc.edges.some(e=>e.from===prompt.id&&e.to===end.id&&e.label==='After prompt'));
  const savedUser=saved.doc.nodes.find(n=>n.id===userNode.id);
  assert.deepEqual(savedUser.row,{userId:user2});assert.equal(savedUser.number,'102');

  const savedPaging=saved.doc.nodes.find(n=>n.id===paging.id);
  assert.deepEqual(savedPaging.row.memberIds,[user1,user12]);
  assert.equal(savedPaging.row.strategy,'paging');assert.equal(savedPaging.number,'802');

  assert.deepEqual(saved.doc.nodes.find(n=>n.id===ring.id).row.memberIds,[user2,user1]);
  const savedQueue=saved.doc.nodes.find(n=>n.id===queue.id).row;
  assert.deepEqual(savedQueue.memberIds,[user2,user1]);
  assert.equal(savedQueue.description,'Previous queue description');
  assert.equal(savedQueue.agentAvailabilityNotes,'Previous agent notes');
  assert.equal(saved.doc.nodes.find(n=>n.id===ivr.id).row.description,'Previous AA description');
  assert.equal(saved.doc.nodes.find(n=>n.id===end.id).label,'End call');
  assert.equal(saved.doc.nodes.find(n=>n.id===f.entryId).label,'Main office');
  assert.equal(saved.doc.edges.length,2);
  assert.equal(saved.doc.edges[0].to,end.id);
  function getField(id){const e=get(id);e.id=id;e.matches=()=>false;return e;}
 }finally{globalThis.document=oldDoc;globalThis.window=oldWin}
});

test('member pagination preserves global membership and priority across filters',()=>{
 const users=Array.from({length:24},(_,i)=>({id:String(i+1),extension:String(i+1),firstName:'Agent',lastName:String(i+1)}));
 const ids=['22','2','12'];
 assert.equal(MEMBER_PAGE_SIZE,10);
 const page=memberPage(users,ids,{page:2});assert.equal(page.total,24);assert.equal(page.pages,3);assert.equal(page.rows[0].id,'11');
 assert.equal(memberPage(users,ids,{page:99}).page,3);
 assert.deepEqual(memberPage(users,ids,{selectedOnly:true}).rows.map(u=>u.id),ids);
 assert.equal(memberPage(users,ids,{search:'Agent 22'}).rows[0].id,'22');
 assert.equal(memberPage(users,ids,{search:'missing'}).start,0);
 assert.deepEqual(ids,['22','2','12']);
});
test('help is opt-in and Discovery button shadows are disabled',()=>{
 assert.ok(editorSource.includes('<details class="flow-info">'));
 assert.ok(editorSource.includes('infoHeading'));
 assert.ok(css.includes('box-shadow:none!important'));
 assert.ok(editorSource.includes('data-component-tab="members"'));
});

test('tabbed dialogs use a viewport-relative fixed height and internal panel scrolling',()=>{
 assert.match(css,/#flowComponentDialog\[data-tabbed="true"\]\s*\{\s*height:76vh;height:76dvh;/);
 assert.match(css,/#flowComponentDialog\[data-tabbed="true"\] \.flow-tab-panel\s*\{[^}]*overflow-y:auto/);
 assert.ok(css.includes('scrollbar-gutter:stable'));
 assert.ok(css.includes('height:86vh;height:86dvh'));
});
