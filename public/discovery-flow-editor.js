import {DAYS} from './discovery-hours.js?v=2.3.0';
import {PALETTE_KINDS,departmentReference,linkedDepartment,configureDepartment,userReference,linkedUser,configureUser,configurePrompt,validPromptSettings,configureDigitalReceptionist,configureRingGroup,validRingGroupSettings,configureCallQueue,validCallQueueSettings,QUEUE_STRATEGIES,queueMemberOrderApplies,routeDestination} from './discovery-flow-model.js?v=5.1.44';
import {componentLibrary,filterLibrary,componentTypes,newComponentKinds,importBranch,validateComponents,componentUsage} from './live-flow-component-model.js?v=discovery4.8.0';
import {componentAllowed} from './live-inbound-model.js?v=0.29.1-preview9.3c4';
import {blockTypes,outputs,slot,canSource,canTarget,seedDraft,draftBounds,createDraftHistory,connectionOptions,freeOutputs,connectorGeometry,topLeftView,shouldDeleteSelectedBlock,inlineRouteSettings,defaultRingGroupSettings,defaultCallQueueSettings,defaultPromptSettings} from './live-flow-draft-model.js?v=discovery4.8.0';
import {canvasFit,canvasZoom,canvasPan,isFlowRoot,ACCEPT_ANYWAY_LABEL} from './live-flow-model.js?v=0.29.1-preview9.3c4';
const $=id=>document.getElementById(id);
const str=x=>String(x??'');
const esc=x=>str(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const typeLabel=n=>blockTypes[n.kind]||({users:'Extension destination',terminal:'Destination',peers:'Other destination'}[n.kind]||n.kind);
const outputText=(n,label)=>{
 if(n?.kind==='ivrs'&&!n.imported){
  if(label==='No input')return 'No input / timeout ('+(n.row?.timeoutSeconds||8)+'s)';
  const match=/^Key ([0-9])$/.exec(label);
  if(match){const option=n.row?.menuOptions?.find(o=>o.digit===match[1]);return option?label+' · '+option.label:label;}
 }
 return label;
};
export const MEMBER_PAGE_SIZE=10;
export function memberPage(users,memberIds,{page=1,search='',selectedOnly=false}={}){
 const rank=new Map(memberIds.map((id,i)=>[id,i]));
 const query=String(search).trim().toLowerCase();
 const matching=users.filter(u=>(!selectedOnly||rank.has(u.id))&&(!query||[u.extension,u.firstName,u.lastName,[u.firstName,u.lastName].filter(Boolean).join(' ')].some(v=>String(v||'').toLowerCase().includes(query))));
 matching.sort((a,b)=>selectedOnly?(rank.get(a.id)-rank.get(b.id)):((a.extension||'').localeCompare(b.extension||'',undefined,{numeric:true})||((a.firstName||'')+' '+(a.lastName||'')).localeCompare((b.firstName||'')+' '+(b.lastName||''))||a.id.localeCompare(b.id)));
 const pages=Math.max(1,Math.ceil(matching.length/MEMBER_PAGE_SIZE));
 const current=Math.max(1,Math.min(pages,Math.floor(Number(page)||1)));
 const start=(current-1)*MEMBER_PAGE_SIZE;
 return {rows:matching.slice(start,start+MEMBER_PAGE_SIZE),page:current,pages,total:matching.length,start:matching.length?start+1:0,end:Math.min(start+MEMBER_PAGE_SIZE,matching.length)};
}
const info=(label,body)=>'<details class="flow-info"><summary aria-label="'+esc(label)+' information">i</summary><div class="flow-info-text">'+esc(body)+'</div></details>';
const routeRows=(doc,n,labels=outputs(n))=>labels.map(label=>{
 const dest=routeDestination(doc,n,label);
 return '<div data-flow-route="'+esc(label)+'"><span>'+esc(outputText(n,label))+'</span><strong>'+esc(dest.label)+(dest.defaulted?' <small class="flow-route-default">Default</small>':'')+'</strong></div>';
}).join('');
const infoHeading=(label,body)=>'<div class="flow-info-heading"><h4>'+esc(label)+'</h4>'+info(label,body)+'</div>';
export function createFlowDraftEditor(onSave=()=>{},onClose=()=>{},getSaved=()=>new Map(),getFindings=()=>[]){
  let history=null,graph=null,rootAvailable=false,provisional=false,selected=null,view={zoom:1,x:0,y:0},gesture=null,connecting=null,pendingDrop=null,suppressClick=false;
  let flowId='',componentPicker=null,findings=[];
  let componentTab='settings',memberView={page:1,search:'',selectedOnly:false};
  const usage=()=>componentUsage(getSaved(),flowId);
  const shared=n=>usage().has(n.id);
  const viewport=$('flowDraftViewport'),surface=$('flowDraftSurface'),settings=$('flowDraftSettings'),linkDialog=$('flowDraftLinkDialog'),componentDialog=$('flowComponentDialog');
  function note(message,error=false){
    const n=$('flowDraftNotice');n.textContent=message;n.className='section-note '+(error?'live-error':'');
    if(componentDialog.open){const m=$('flowComponentNotice');m.textContent=message;m.classList.toggle('live-error',error);}
  }
  function sync(){
    $('flowDraftEditor').hidden=!history;$('flowDiscoveryLayout').hidden=!!history||!rootAvailable;
    $('flowEditDraft').disabled=!!history||!graph||!rootAvailable;$('flowNewDraft').disabled=true;$('flowBack').disabled=!!history;$('flowRefresh').disabled=!!history;
    $('flowCounts').hidden=!!history;$('flowCoverage').hidden=!!history;
  }
  function world(cx,cy){const r=viewport.getBoundingClientRect();return {x:(cx-r.left-view.x)/view.zoom,y:(cy-r.top-view.y)/view.zoom};}
  function center(){const r=viewport.getBoundingClientRect();return world(r.left+r.width/2,r.top+r.height/2);}
  function transform(){
    $('flowDraftZoomLabel').textContent=Math.round(view.zoom*100)+'%';
    const canvas=surface.firstElementChild;if(canvas)canvas.style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.zoom+')';
  }
  function fit(){if(!history)return;const b=draftBounds(history.doc);const v=canvasFit(b,viewport.clientWidth,viewport.clientHeight,24);view={zoom:v.zoom,x:v.x-b.minX*v.zoom,y:v.y-b.minY*v.zoom};transform();}
  function zoom(factor,x=viewport.clientWidth/2,y=viewport.clientHeight/2){if(history){view=canvasZoom(view,view.zoom*factor,x,y);transform();}}
  const activeFindings=()=>findings.filter(f=>!f.overridden);
  function renderIssues(){
    const summary=$('flowDraftIssueSummary'),list=$('flowDraftIssueList'),panel=$('flowDraftIssues');
    if(!summary||!list||!panel)return;
    const active=activeFindings(),blockers=active.filter(f=>f.severity==='blocker').length,reviews=active.length-blockers;
    summary.textContent=blockers||reviews?[blockers+' outstanding blocker'+(blockers===1?'':'s'),reviews+' review item'+(reviews===1?'':'s')].join(' · '):'No outstanding call flow findings';
    panel.dataset.severity=blockers?'blocker':reviews?'review':'clear';
    const groups=new Map();
    for(const f of active){const id=f.nodeId||'';if(!groups.has(id))groups.set(id,[]);groups.get(id).push(f)}
    list.replaceChildren();
    for(const [id,items] of groups){
      const node=history.doc.nodes.find(n=>n.id===id),b=document.createElement('button');b.type='button';b.className='flow-issue-row';
      b.dataset.severity=items.some(f=>f.severity==='blocker')?'blocker':'review';
      const title=document.createElement('strong');title.textContent=node?node.label:'Flow entry point';
      const detail=document.createElement('span');detail.textContent=items.length+' finding'+(items.length===1?'':'s')+' · '+items.map(f=>f.message).join('; ');
      b.append(title,detail);b.onclick=()=>{if(node)focusNode(id,true);else{viewport.focus({preventScroll:true});note('Select a component and set it as the entry point in its settings.',true)}};
      list.append(b);
    }
    if(!active.length)panel.open=false;
  }
  function findingTargets(f){
    if(f.field==='prompt')return ['flowPromptScript','flowPromptAudio'].map($).filter(Boolean);
    if(f.field==='ivr-options')return [...settings.querySelectorAll('.flow-ivr-key input')];
    if(f.field==='members')return [$('flowMembersTab'),settings.querySelector('.flow-member-list')].filter(Boolean);
    if(f.field==='route')return [...settings.querySelectorAll('[data-flow-route]')].filter(e=>e.dataset.flowRoute===f.route);
    return f.field&&$(f.field)?[$(f.field)]:[];
  }
  function highlightSettings(){
    const panel=$('flowComponentIssues');if(!panel)return;
    for(const c of settings.querySelectorAll('.flow-field-error')){c.classList.remove('flow-field-error');c.removeAttribute('aria-invalid')}
    const issues=activeFindings().filter(f=>f.nodeId===selected);
    panel.replaceChildren();panel.hidden=!componentDialog.open||!issues.length;
    if(panel.hidden)return;
    const blockers=issues.filter(f=>f.severity==='blocker').length,reviews=issues.filter(f=>f.severity==='review').length;
    const title=document.createElement('strong');title.textContent=blockers+' blocker'+(blockers===1?'':'s')+' · '+reviews+' review item'+(reviews===1?'':'s');
    panel.dataset.severity=issues.some(f=>f.severity==='blocker')?'blocker':'review';panel.append(title);
    const list=document.createElement('ul');
    for(const f of issues){
      const li=document.createElement('li');li.dataset.severity=f.severity;
      if(f.field==='route'){
        li.textContent=f.message+' — '+(f.route?'Connect '+f.route+' using the + on this block.':'Check the connections on the canvas.');
      }else{
        const targets=findingTargets(f);
        if(targets.length){
          const button=document.createElement('button');button.type='button';button.className='flow-issue-field-link';button.textContent=f.message;
          button.onclick=()=>{
            if(f.field==='members'&&componentTab!=='members'){componentTab='members';renderSettings();highlightSettings()}
            else if(f.field!=='members'&&componentTab==='members'){componentTab='settings';renderSettings();highlightSettings()}
            const target=findingTargets(f).find(t=>!t.closest('[hidden]'));
            target?.scrollIntoView({block:'nearest'});target?.focus?.();
          };li.append(button);
        }else li.textContent=f.message;
      }
      if(f.severity==='blocker')for(const target of findingTargets(f)){target.classList.add('flow-field-error');if(target.matches('input,select,textarea'))target.setAttribute('aria-invalid','true')}
      list.append(li);
    }
    panel.append(list);
  }
  function stats(){
    const c=history.changes(),sum=Object.values(c).reduce((a,b)=>a+b,0);
    $('flowDraftChanges').textContent=history.dirty?sum+' unsaved change'+(sum===1?'':'s')+' · '+c.added+' added · '+(c.routesAdded+c.routesRemoved)+' route changes':'No unsaved changes';
    $('flowDraftEntry').textContent='Entry point: '+(history.doc.nodes.find(n=>n.id===history.doc.entryId)?.label||'Not assigned');
    if(componentDialog.open){const n=history.doc.nodes.find(n=>n.id===selected);if(n)$('flowComponentTitle').textContent=n.label;highlightSettings();}
    $('flowDraftUndo').disabled=!history.canUndo;$('flowDraftRedo').disabled=!history.canRedo;$('flowComponentUndo').disabled=!history.canUndo;$('flowComponentRedo').disabled=!history.canRedo;
  }
  function userEmailLine(n){
    const email=linkedUser(n,graph)?.email;
    return email?'<small class="flow-user-email">'+esc(email)+'</small>':'';
  }
  function draw(doc=history.doc,previewMove=false){
    const pos=new Map(doc.nodes.map(n=>[n.id,n])),refs=usage();
    if(!pos.has(selected))selected=null;
    $('flowDraftDeleteSelected').disabled=!selected;
    const geometry=doc.edges.map((e,i)=>{
      const a=pos.get(e.from),b=pos.get(e.to);
      const parallel=doc.edges.filter(other=>other.from===e.from&&other.to===e.to);
      const lane=parallel.indexOf(e)-(parallel.length-1)/2;
      return a&&b?{e,i,...connectorGeometry(a,b,i,lane)}:null;
    }).filter(Boolean);
    const edges=geometry.map(({e,path,labelX,labelY})=>'<g class="flow-edge '+esc(e.kind)+(e.imported?'':' draft-new-edge')+'"><path d="'+path+'" marker-end="url(#draftArrow)"/><text x="'+labelX+'" y="'+labelY+'" text-anchor="middle">'+esc(outputText(pos.get(e.from),e.label))+'</text></g>').join('');
    const removers=geometry.filter(g=>g.e.kind!=='membership').map(g=>'<button type="button" class="draft-edge-remove" data-edge-remove="'+g.i+'" style="left:'+g.removeX+'px;top:'+g.removeY+'px" aria-label="Disconnect '+esc(g.e.label)+' from '+esc(pos.get(g.e.from).label)+' to '+esc(pos.get(g.e.to).label)+'" title="Disconnect '+esc(g.e.label)+'">×</button>').join('');
    if(previewMove&&surface.firstElementChild){
      const n=pos.get(gesture?.id),button=[...surface.querySelectorAll('[data-draft-box]')].find(b=>b.dataset.draftBox===n?.id);
      if(button&&n){button.style.left=n.x+'px';button.style.top=n.y+'px';}
      const svg=surface.querySelector('.flow-draft-lines');
      if(svg){for(const g of svg.querySelectorAll('g.flow-edge'))g.remove();svg.insertAdjacentHTML('beforeend',edges);}
      const layer=surface.querySelector('.draft-edge-actions');if(layer)layer.innerHTML=removers;
      return;
    }
    findings=getFindings(doc,graph);
    const active=activeFindings();
    const byNode=new Map();for(const f of active){if(!f.nodeId)continue;if(!byNode.has(f.nodeId))byNode.set(f.nodeId,[]);byNode.get(f.nodeId).push(f)}
    surface.innerHTML='<div class="flow-draft-canvas"><svg class="flow-draft-lines" width="1" height="1" aria-hidden="true"><defs><marker id="draftArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7Z" fill="#8795a7"/></marker></defs>'+edges+'</svg><div class="draft-edge-actions">'+removers+'</div>'+doc.nodes.map(n=>'<div class="flow-draft-box" data-draft-box="'+esc(n.id)+'" style="left:'+n.x+'px;top:'+n.y+'px;width:'+n.w+'px;height:'+n.h+'px"><button type="button" class="live-flow-node flow-draft-node'+(n.id===selected?' selected':'')+(n.imported?'':' draft-new-node')+'" data-draft-node="'+esc(n.id)+'" aria-pressed="'+(selected===n.id)+'" data-kind="'+esc(n.kind)+'"><small>'+esc(typeLabel(n))+(n.imported?' · Existing':' · Draft')+(n.id===doc.entryId?' · Entry point':'')+(refs.has(n.id)?' · Shared':'')+'</small><strong>'+esc(n.label)+(n.number&&n.kind!=='hangup'?' · '+esc(n.number):'')+'</strong>'+userEmailLine(n)+'</button>'+(n.kind==='hangup'?'':'<button type="button" class="flow-node-edit" data-draft-edit="'+esc(n.id)+'" aria-label="Edit '+esc(n.label)+'"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15z"/></svg></button>')+(canTarget(n)?'<span class="flow-draft-input" title="Incoming connection" aria-hidden="true"></span>':'')+(canSource(n)?'<button type="button" class="flow-draft-port" data-draft-port="'+esc(n.id)+'" aria-label="Connect from '+esc(n.label)+'" title="'+(freeOutputs(doc,n.id).length?(n.kind==='ivrs'?'Connect a menu option to a destination':'Drag to a destination block'):'All outputs are connected')+'" '+(freeOutputs(doc,n.id).length?'':'disabled')+'>+</button>':'')+'</div>').join('')+'</div>';
    for(const box of surface.querySelectorAll('[data-draft-box]')){
      const items=byNode.get(box.dataset.draftBox)||[];if(!items.length)continue;
      const blockers=items.filter(f=>f.severity==='blocker').length;
      box.dataset.findingSeverity=blockers?'blocker':'review';
      const badge=document.createElement('span');badge.className='flow-node-finding-badge';badge.textContent=blockers?blockers+' blocker'+(blockers===1?'':'s'):items.length+' review'+(items.length===1?'':'s');badge.title=items.map(f=>f.message).join('\n');
      const node=box.querySelector('[data-draft-node]');
      if(node){
        const footer=document.createElement('span');footer.className='flow-node-finding-footer';footer.append(badge);
        const email=node.querySelector('.flow-user-email');if(email)footer.append(email);
        node.append(footer);node.setAttribute('aria-label',(pos.get(box.dataset.draftBox)?.label||'Block')+' · '+badge.textContent);
      }
    }
    renderIssues();
    if(!doc.nodes.length){const hint=document.createElement('div');hint.className='discovery-flow-empty';hint.innerHTML='<strong>Start building your call flow</strong><span>Drag a component onto the canvas or click to add.</span>';surface.append(hint)}
    transform();
  }
  function clearLinkPreview(){
    surface.querySelector('.draft-link-preview')?.remove();
    for(const box of surface.querySelectorAll('.draft-link-valid,.draft-link-invalid,.draft-link-source'))box.classList.remove('draft-link-valid','draft-link-invalid','draft-link-source');
  }
  function targetAt(x,y){
    const rect=viewport.getBoundingClientRect();
    if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)return null;
    return document.elementFromPoint(x,y)?.closest('[data-draft-box]')?.dataset.draftBox||null;
  }
  function previewLink(g,x,y){
    let p=world(x,y);const from=g.node,ax=from.x+from.w/2,ay=from.y+from.h;
    const target=targetAt(x,y),options=target?connectionOptions(history.doc,g.id,target):[];
    if(options.length){const n=history.doc.nodes.find(n=>n.id===target);if(n)p={x:n.x+n.w/2,y:n.y};}
    clearLinkPreview();
    const svg=surface.querySelector('.flow-draft-lines');
    if(svg){
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('class','draft-link-preview');
      const bend=Math.max(30,Math.abs(p.y-ay)*.5);
      path.setAttribute('d','M '+ax+' '+ay+' C '+ax+' '+(ay+bend)+' '+p.x+' '+(p.y-bend)+' '+p.x+' '+p.y);
      svg.append(path);
    }
    for(const box of surface.querySelectorAll('[data-draft-box]')){
      const id=box.dataset.draftBox;
      if(id===g.id)box.classList.add('draft-link-source');
      else if(id===target)box.classList.add(options.length?'draft-link-valid':'draft-link-invalid');
    }
  }
  function completeDrop(from,to){
    const doc=history.doc,choices=connectionOptions(doc,from,to);
    if(!choices.length){note('No available compatible output for this destination. No change made.',true);return;}
    if(choices.length===1){run(()=>{history.connect(from,to,choices[0]);selected=from},'Draft connection added: '+choices[0]+'.');return;}
    pendingDrop={from,to};
    const source=doc.nodes.find(n=>n.id===from),target=doc.nodes.find(n=>n.id===to);
    $('flowDraftLinkSummary').textContent=source.label+' → '+target.label;
    $('flowDraftLinkLabel').textContent=source.kind==='departments'?'Destination':'Routing output';
    $('flowDraftLinkOutput').replaceChildren(...choices.map(label=>{const o=document.createElement('option');o.value=label;const dest=routeDestination(doc,source,label);o.textContent=outputText(source,label)+(dest.defaulted?' (default: '+dest.label+')':'');return o;}));
    $('flowDraftLinkOutput').selectedIndex=-1;$('flowDraftLinkConfirm').disabled=true;linkDialog.showModal();
  }
  $('flowDraftLinkOutput').onchange=()=>{$('flowDraftLinkConfirm').disabled=!$('flowDraftLinkOutput').value;};
  $('flowDraftLinkCancel').onclick=()=>linkDialog.close();
  $('flowDraftLinkConfirm').onclick=()=>{
    if(!pendingDrop||!history)return;
    const {from,to}=pendingDrop,label=$('flowDraftLinkOutput').value;
    if(!label)return;
    pendingDrop=null;linkDialog.close();run(()=>{history.connect(from,to,label);selected=from;},'Draft connection added: '+label+'.');
  };
  linkDialog.addEventListener('close',()=>{pendingDrop=null;clearLinkPreview();});
  function renderExisting(){
    const palette=$('flowDraftPalette');
    palette.innerHTML=PALETTE_KINDS.map(k=>'<button type="button" class="component-card" draggable="true" data-draft-kind="'+esc(k)+'"><span class="component-grip" aria-hidden="true">⋮⋮</span><strong>'+esc(componentTypes[k])+'</strong><span class="component-add" aria-hidden="true">+</span></button>').join('');
  }
  function chooseComponent(kind,x,y){
    if(!PALETTE_KINDS.includes(kind)||!history)return;
    if(['departments','users'].includes(kind)){add(kind,x,y);return;}
    const present=new Set(history.doc.nodes.map(n=>n.id));
    const entries=componentLibrary(graph,getSaved(),flowId).filter(e=>e.node.kind===kind&&!present.has(e.id)&&!e.conflict);
    if(!entries.length){add(kind,x,y);return;}
    const dialog=document.createElement('dialog');dialog.className='d-record-dialog';componentPicker=dialog;
    const form=document.createElement('form'),title=document.createElement('h2');title.textContent='Add '+componentTypes[kind];
    const label=document.createElement('label');label.className='d-field';label.textContent=componentTypes[kind];
    const select=document.createElement('select');
    const fresh=document.createElement('option');fresh.value='';fresh.textContent='New '+componentTypes[kind];select.append(fresh);
    for(const e of entries){const option=document.createElement('option');option.value=e.id;option.textContent=e.node.label+(e.node.number?' · '+e.node.number:'');select.append(option)}
    // Prefer an existing record for department/user; other types default to a new component.
    if(['departments','users'].includes(kind))select.value=entries[0].id;
    label.append(select);
    const actions=document.createElement('div');actions.className='d-dialog-actions';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();
    const submit=document.createElement('button');submit.type='submit';submit.className='d-primary';submit.textContent='Add';
    actions.append(cancel,submit);form.append(title,label,actions);dialog.append(form);document.body.append(dialog);
    form.onsubmit=e=>{e.preventDefault();const id=select.value;dialog.close();if(id)addExisting(id,x,y);else add(kind,x,y)};
    dialog.addEventListener('close',()=>{dialog.remove();if(componentPicker===dialog)componentPicker=null});dialog.showModal();
  }
  function departmentSettings(doc,n){
    const dept=linkedDepartment(n,graph),ref=departmentReference(n);
    const blocked=new Set(doc.nodes.filter(x=>x.id!==n.id).map(departmentReference).filter(Boolean));
    const options=(graph.departmentRecords||[]).map(d=>'<option value="'+esc(d.id)+'" '+(d.id===ref?'selected ':'')+(blocked.has(d.id)?'disabled':'')+'>'+esc(d.name)+'</option>').join('');
    const field=n.imported?'<p><strong>'+esc(n.label)+'</strong></p>':'<label><span>Department</span><select data-required-field="handover" id="flowDepartmentRef"><option value="">Not linked</option>'+options+'</select></label><label id="flowDepartmentNameField" '+(ref?'hidden':'')+'><span>Name</span><input data-required-field="record" id="flowDepartmentName" maxlength="100" value="'+esc(n.label)+'"></label>';
    const schedule=dept?'<p class="section-note">Time zone: '+esc(dept.officeHours.timezone||'Not specified')+'</p><table class="d-flow-hours"><thead><tr><th>Day</th><th>Office hours</th><th>Break</th></tr></thead><tbody>'+DAYS.map(([key,label])=>{const d=dept.officeHours.days[key];return '<tr><td>'+esc(label.slice(0,3))+'</td><td>'+esc(d.status==='unknown'?'Not set':d.OfficeStart&&d.OfficeEnd?d.OfficeStart+'–'+d.OfficeEnd:'Closed')+'</td><td>'+esc(d.BreakStart&&d.BreakEnd?d.BreakStart+'–'+d.BreakEnd:'—')+'</td></tr>'}).join('')+'</tbody></table>'+info('Office hours','Office hours are managed on the Departments page.')+'':'<p class="section-note">Link a department to display its office hours.</p>';
    const routes=routeRows(doc,n);
    return field+'<h4>Routing destinations</h4><div class="flow-inline-routes">'+routes+'</div><h4>Office hours</h4>'+schedule;
  }
  function userSettings(doc,n){
    const user=linkedUser(n,graph),ref=userReference(n),blocked=new Set(doc.nodes.filter(x=>x.id!==n.id).map(userReference).filter(Boolean));
    const options=[...graph.userRecords].sort((a,b)=>(a.extension||'').localeCompare(b.extension||'',undefined,{numeric:true})||String(a.firstName||'').localeCompare(b.firstName||'')).map(u=>{
      const item=graph.nodes.get('user:'+u.id);
      return '<option value="'+esc(u.id)+'" '+(u.id===ref?'selected ':'')+(blocked.has(u.id)?'disabled':'')+'>'+esc((u.extension?u.extension+' · ':'')+item.label)+'</option>';
    }).join('');
    const link=n.imported?'':'<div class="flow-info-heading flow-user-link-heading"><h4>Link user</h4>'+info('Link user','Link a Users record to keep the destination in sync. Unlinked blocks are consultation placeholders. Manage user details on the Users page.')+'</div><label><span>Existing user</span><select data-required-field="handover" id="flowUserRef"><option value="">Not linked</option>'+options+'</select></label>';
    const readonly=!!user||n.imported;
    const fields='<div class="flow-compact-row flow-identity-row"><label><span>Name</span><input data-required-field="record" id="flowUserName" maxlength="100" value="'+esc(n.label)+'" '+(readonly?'readonly':'')+'></label><label>Extension number<input id="flowUserNumber" maxlength="16" inputmode="numeric" value="'+esc(n.number)+'" '+(readonly?'readonly':'')+' placeholder="Optional"></label></div>';
    const dept=graph.departmentRecords.find(d=>d.id===user?.departmentId),site=graph.siteRecords.find(s=>s.id===user?.siteId);
    const detail=user?'<div class="flow-compact-row flow-two-fields"><label>Department<input readonly value="'+esc(dept?.name||'Not assigned')+'"></label><label>Site<input readonly value="'+esc(site?.name||'Not assigned')+'"></label></div><label>Email<input readonly value="'+esc(user.email||'')+'"></label>':'';
    return link+fields+detail+(user?info('User details','These details are read-only and are maintained on the Users page. Removing this block does not remove the user.'):'<p class="section-note">User not linked.</p>');
  }
  function promptSettings(doc,n){
    const row=validPromptSettings(n.row)?n.row:defaultPromptSettings();
    const edge=doc.edges.find(e=>e.from===n.id&&slot(e.label)==='After prompt'),target=doc.nodes.find(x=>x.id===edge?.to);
    return '<label><span>Prompt name</span><input data-required-field="record" id="flowPromptName" maxlength="100" value="'+esc(n.label)+'"></label>'+
      '<label><span>Announcement wording / script</span><textarea data-required-field="one-prompt" id="flowPromptScript" maxlength="2000" rows="5" placeholder="Enter the announcement the caller should hear...">'+esc(row.script)+'</textarea></label>'+
      '<label><span>Existing audio reference</span><input data-required-field="one-prompt" id="flowPromptAudio" maxlength="500" value="'+esc(row.audioReference)+'" placeholder="File name or existing prompt reference"></label>'+
      '<p class="d-required-note">* Either announcement wording or an audio reference is required for handover.</p>'+infoHeading('Routing destinations','Connect After prompt to the next component on the canvas, including End Call if the announcement should finish the call.')+
      '<div class="flow-inline-routes"><div><span>After prompt</span><strong>'+esc(target?.label||'Not assigned')+'</strong></div></div>'+
      info('Audio reference','Either announcement wording or an audio reference is required for handover. Discovery stores the script and reference only. Audio recording, upload and deployment are handled separately.');
  }
  function digitalReceptionistSettings(doc,n){
    const row=Array.isArray(n.row?.menuOptions)?n.row:{description:'',welcomePrompt:'',repeatOnInvalid:true,timeoutSeconds:8,menuOptions:[{digit:'1',label:'Option 1'}]};
    const labels=new Map(row.menuOptions.map(o=>[o.digit,o.label]));
    const options=Array.from({length:10},(_,i)=>{
      const digit=String(i);
      return '<label class="flow-ivr-key" data-ivr-option="'+digit+'"><span class="flow-ivr-digit">'+digit+'</span><input aria-label="Menu key '+digit+' label" data-ivr-label maxlength="80" value="'+esc(labels.get(digit)||'')+'" placeholder="Unused"></label>';
    }).join('');
    return '<div class="flow-compact-row flow-identity-row"><label><span>Name</span><input data-required-field="record" id="flowIvrName" maxlength="100" value="'+esc(n.label)+'"></label>'+
      '<label>Extension number<input id="flowIvrNumber" maxlength="16" inputmode="numeric" value="'+esc(n.number)+'" placeholder="Optional"></label></div>'+
      '<label><span>Welcome prompt / greeting</span><textarea data-required-field="handover" id="flowIvrWelcome" maxlength="2000" rows="4" placeholder="Record the greeting wording or describe the audio prompt...">'+esc(row.welcomePrompt)+'</textarea></label>'+
      '<label><span>No-input timeout (seconds)</span><input data-required-field="record" id="flowIvrTimeout" type="number" min="1" max="60" step="1" value="'+esc(row.timeoutSeconds)+'"></label>'+
      infoHeading('Menu options','Enter a label to enable a key. Leave unused keys blank. Clearing a configured key removes its associated route. Assign routes on the canvas.')+
      '<div class="flow-ivr-keypad">'+options+'</div>'+
      infoHeading('Fallback destinations','Default routes apply when no connection is set. Connect an output on the canvas to override it.')+
      '<div class="flow-inline-routes">'+routeRows(doc,n,['No input','Invalid input','Out of office','Break time','Holidays'])+'</div>';
  }
  function readIvrSettings(){
    const existing=history.doc.nodes.find(n=>n.id===selected)?.row?.menuOptions||[];
    const order=new Map(existing.map((o,i)=>[o.digit,i]));
    return {
      name:$('flowIvrName').value,number:$('flowIvrNumber').value,
      description:history.doc.nodes.find(n=>n.id===selected)?.row?.description||'',welcomePrompt:$('flowIvrWelcome').value,
      repeatOnInvalid:history.doc.nodes.find(n=>n.id===selected)?.row?.repeatOnInvalid??true,timeoutSeconds:$('flowIvrTimeout').value,
      menuOptions:[...settings.querySelectorAll('[data-ivr-option]')].map(row=>({
        digit:row.dataset.ivrOption,
        label:row.querySelector('[data-ivr-label]').value.trim()
      })).filter(option=>option.label!=='').sort((a,b)=>(order.get(a.digit)??10)-(order.get(b.digit)??10)||Number(a.digit)-Number(b.digit))
    };
  }
  function connectionListHTML(doc,n){
    const links=doc.edges.map((e,i)=>({...e,i})).filter(e=>e.from===n.id||e.to===n.id);
    return links.length?links.map(e=>{const other=doc.nodes.find(x=>x.id===(e.from===n.id?e.to:e.from));const source=doc.nodes.find(x=>x.id===e.from);return '<div class="flow-draft-link"><span>'+esc((e.from===n.id?'To ':'From ')+(other?.label||'Unknown')+' · '+outputText(source,e.label))+'</span><button type="button" data-draft-disconnect="'+e.i+'" aria-label="Disconnect '+esc(e.label)+'">×</button></div>'}).join(''):'<p class="section-note">No connections.</p>';
  }
  function applyIvrSettings(message='Digital Receptionist settings updated.'){
    const before=history.doc,doc=configureDigitalReceptionist(before,selected,readIvrSettings());
    validateComponents(doc,graph,getSaved(),flowId);
    const removed=before.edges.length-doc.edges.length;
    if(removed&&!window.confirm('Clearing this menu key will also remove '+removed+' associated connection(s). Continue?')){renderSettings();return;}
    history.importDocument(doc);
    note(message+(removed?' '+removed+' connection(s) to removed menu options also removed.':''));
    draw();stats();
  }
  function memberChecklist(row,prefix,ordered){
    const selectedIds=row.memberIds,rank=new Map(selectedIds.map((id,i)=>[id,i]));
    const view=memberPage(graph.userRecords,selectedIds,memberView);
    memberView.page=view.page;
    const rows=view.rows.map(u=>{
      const i=rank.get(u.id),checked=i!==undefined,name=[u.firstName,u.lastName].filter(Boolean).join(' ')||'Unnamed user';
      const controls=checked&&ordered?'<span class="flow-member-rank">'+(i+1)+'</span><button type="button" data-'+prefix+'-move="-1" data-'+prefix+'-index="'+i+'" aria-label="Move '+esc(name)+' up" '+(i===0?'disabled':'')+'>↑</button><button type="button" data-'+prefix+'-move="1" data-'+prefix+'-index="'+i+'" aria-label="Move '+esc(name)+' down" '+(i===selectedIds.length-1?'disabled':'')+'>↓</button>':'<span class="flow-member-rank"></span><span></span><span></span>';
      return '<div class="flow-member-row"><label class="flow-member-choice"><input type="checkbox" data-member-id="'+esc(u.id)+'" id="flowMember-'+esc(u.id)+'" '+(checked?'checked':'')+'><span class="flow-member-ext">'+esc(u.extension||'TBD')+'</span><span>'+esc(name)+'</span></label><div class="flow-member-order">'+controls+'</div></div>';
    }).join('');
    return '<div class="flow-member-toolbar"><input type="search" id="flowMemberSearch" aria-label="Search extensions or names" placeholder="Search extensions or names" value="'+esc(memberView.search)+'"><label class="flow-member-filter"><input type="checkbox" id="flowMemberSelectedOnly" '+(memberView.selectedOnly?'checked':'')+'> Selected only</label></div>'+
      '<div class="flow-member-summary">'+'<span data-required-label="handover" title="At least one member required for handover">Members</span> · '+selectedIds.length+' selected '+info('Member selection',ordered?'In All extensions, rows stay in extension order. Select Selected only to review the actual hunt order. The priority arrows update the global member order, including across pages.':'Tick or untick extensions to update membership. Selection is retained across pages and filters.')+'</div>'+
      '<div class="flow-member-list" aria-label="Available extensions">'+(rows||'<p class="section-note">'+(graph.userRecords.length?'No matching extensions.':'No users available. Add users on the Users page.')+'</p>')+'</div>'+
      '<div class="flow-member-pagination"><span>Showing '+view.start+'–'+view.end+' of '+view.total+'</span><div><button type="button" data-member-page="-1" '+(view.page===1?'disabled':'')+'>Previous</button><span>Page '+view.page+' of '+view.pages+'</span><button type="button" data-member-page="1" '+(view.page===view.pages?'disabled':'')+'>Next</button></div></div>';
  }
  function membersPanel(n){
    if(['ringGroups','pagingGroups'].includes(n.kind)&&!n.imported){
      const row=validRingGroupSettings(n.row,n.kind)?n.row:defaultRingGroupSettings(n.kind);
      return memberChecklist(row,'rg',row.strategy==='prioritised-hunt');
    }
    if(n.kind==='queues'&&!n.imported){
      const row=validCallQueueSettings(n.row)?n.row:defaultCallQueueSettings(),ordered=queueMemberOrderApplies(row.strategy);
      return memberChecklist(row,'q',ordered);
    }
    return null;
  }
  function updateMembersPanel(){
    const n=history.doc.nodes.find(n=>n.id===selected),panel=$('flowMembersPanel');
    if(n&&panel)panel.innerHTML=membersPanel(n)||'';highlightSettings();
  }
  function ringGroupSettings(doc,n){
    const row=validRingGroupSettings(n.row,n.kind)?n.row:defaultRingGroupSettings(n.kind);
    const deptOptions=graph.departmentRecords.map(d=>'<option value="'+esc(d.id)+'" '+(d.id===row.departmentId?'selected':'')+'>'+esc(d.name)+'</option>').join('');
    const paging=n.kind==='pagingGroups';
    const routes=routeRows(doc,n);
    return '<div class="flow-compact-row flow-identity-row"><label><span>Name</span><input data-required-field="record" id="flowRgName" maxlength="100" value="'+esc(n.label)+'"></label><label>Extension number<input id="flowRgNumber" maxlength="16" inputmode="numeric" value="'+esc(n.number)+'" placeholder="Optional"></label></div>'+
      '<label><span>Department</span><select data-required-field="handover" id="flowRgDepartment"><option value="">Not assigned</option>'+deptOptions+'</select></label>'+
      '<div class="flow-compact-row flow-two-fields"><label><span>Ring strategy</span><select data-required-field="record" id="flowRgStrategy" '+(paging?'disabled':'')+'>'+(paging?'<option value="paging" selected>Paging</option>':'<option value="ring-all" '+(row.strategy==='ring-all'?'selected':'')+'>Ring All</option><option value="prioritised-hunt" '+(row.strategy==='prioritised-hunt'?'selected':'')+'>Prioritised Hunt</option>')+'</select></label>'+
      '<label><span>Ring duration (seconds)</span><input data-required-field="record" id="flowRgSeconds" type="number" min="1" max="600" step="1" value="'+row.ringSeconds+'"></label></div>'+

      '<h4>Routing destinations</h4><div class="flow-inline-routes">'+routes+'</div>';
  }
  function readRingGroupSettings(n){
    return {name:$('flowRgName').value,number:$('flowRgNumber').value,departmentId:$('flowRgDepartment').value,strategy:n.kind==='pagingGroups'?'paging':$('flowRgStrategy').value,ringSeconds:$('flowRgSeconds').value,memberIds:validRingGroupSettings(n.row,n.kind)?[...n.row.memberIds]:[]};
  }
  function applyRingGroupSettings(data,refresh=false){
    const doc=configureRingGroup(history.doc,selected,data,graph);
    validateComponents(doc,graph,getSaved(),flowId);history.importDocument(doc);
    note((doc.nodes.find(n=>n.id===selected)?.kind==='pagingGroups'?'Paging Group':'Ring Group')+' settings updated.');
    if(refresh)render();else{draw();stats();}
  }
  function callQueueSettings(doc,n){
    const row=validCallQueueSettings(n.row)?n.row:defaultCallQueueSettings();
    const deptOptions=graph.departmentRecords.map(d=>'<option value="'+esc(d.id)+'" '+(d.id===row.departmentId?'selected':'')+'>'+esc(d.name)+'</option>').join('');
    const ordered=queueMemberOrderApplies(row.strategy);
    const strategies=QUEUE_STRATEGIES.map(o=>'<option value="'+o.value+'" '+(row.strategy===o.value?'selected':'')+'>'+o.label+'</option>').join('');
    const routes=routeRows(doc,n);
    const optional=(id,label,value,min,max,help='')=>'<label>'+label+'<input id="'+id+'" type="number" '+(min!==null?'min="'+min+'"':'')+' '+(max!==null?'max="'+max+'"':'')+' step="1" value="'+(value??'')+'" placeholder="Not specified"></label>'+(help?'<p class="section-note">'+help+'</p>':'');
    return '<div class="flow-compact-row flow-identity-row"><label><span>Name</span><input data-required-field="record" id="flowQueueName" maxlength="100" value="'+esc(n.label)+'"></label>'+
      '<label>Extension number<input id="flowQueueNumber" maxlength="16" inputmode="numeric" value="'+esc(n.number)+'" placeholder="Optional"></label></div>'+
      '<label><span>Department</span><select data-required-field="handover" id="flowQueueDepartment"><option value="">Not assigned</option>'+deptOptions+'</select></label>'+
      '<div class="flow-compact-row flow-three-fields"><label><span>Ring strategy</span><select data-required-field="record" id="flowQueueStrategy">'+strategies+'</select></label>'+
      '<label><span>Ring time (seconds)</span><input data-required-field="record" id="flowQueueRingSeconds" type="number" min="1" max="600" step="1" value="'+row.ringSeconds+'"></label><label><span>Max queue wait (seconds)</span><input data-required-field="record" id="flowQueueMaxWait" type="number" min="1" max="86400" step="1" value="'+row.maxWaitSeconds+'"></label></div>'+

      '<h4>Caller experience</h4>'+
      '<label>Introduction prompt / wording<textarea id="flowQueueIntro" maxlength="2000" rows="3" placeholder="Describe the introduction prompt or record its wording...">'+esc(row.introPrompt)+'</textarea></label>'+
      '<label class="flow-q-check"><input id="flowQueueIntroFull" type="checkbox" '+(row.playIntroInFull?'checked':'')+'> Require callers to listen to the introduction in full</label>'+
      '<label>Music on hold<textarea id="flowQueueMusic" maxlength="2000" rows="2" placeholder="Existing prompt name, music selection or requirement...">'+esc(row.musicOnHold)+'</textarea></label>'+
      '<label class="flow-q-check"><input id="flowQueueComfort" type="checkbox" '+(row.comfortPromptsEnabled?'checked':'')+'> Enable comfort prompts</label>'+
      '<label>Comfort prompt interval (seconds)<input id="flowQueueComfortInterval" type="number" min="10" max="3600" step="1" value="'+(row.comfortPromptsEnabled?row.comfortPromptIntervalSeconds:'')+'" '+(!row.comfortPromptsEnabled?'disabled':'')+' placeholder="60"></label>'+
      '<div class="flow-compact-row flow-two-fields"><label><span>Caller announcement</span><select data-required-field="record" id="flowQueueAnnouncement"><option value="none" '+(row.announcementMode==='none'?'selected':'')+'>None</option><option value="queue-position" '+(row.announcementMode==='queue-position'?'selected':'')+'>Queue position</option><option value="estimated-wait-time" '+(row.announcementMode==='estimated-wait-time'?'selected':'')+'>Estimated wait time</option></select></label>'+
      '<label><span>Announcement interval (seconds)</span><input data-required-field="record" id="flowQueueAnnouncementInterval" type="number" min="5" max="3600" step="1" value="'+row.announcementIntervalSeconds+'"></label></div>'+
      infoHeading('Edition-dependent options','Confirm availability against the customer’s 3CX edition. Maximum callers, agent wrap-up and SLA options are documented for AI Edition.')+
      '<div class="flow-compact-row flow-three-fields">'+optional('flowQueueMaxCallers','Maximum callers in queue',row.maxCallers,1,1000)+
      optional('flowQueueWrapUp','Agent wrap-up time (seconds)',row.wrapUpSeconds,0,600)+
      optional('flowQueueSla','SLA target (seconds)',row.slaSeconds,1,3600)+'</div>'+
      infoHeading('Routing destinations','No answer / overflow covers the configured queue wait limit and any applicable queue capacity overflow. Office-hours, break and holiday routing follow the selected department.')+'<div class="flow-inline-routes">'+routes+'</div>';
  }
  function readCallQueueSettings(n){
    const value=id=>$(id).value,optional=id=>value(id)===''?null:value(id);
    return {
      name:value('flowQueueName'),number:value('flowQueueNumber'),description:n.row?.description||'',agentAvailabilityNotes:n.row?.agentAvailabilityNotes||'',
      departmentId:value('flowQueueDepartment'),strategy:value('flowQueueStrategy'),
      ringSeconds:value('flowQueueRingSeconds'),maxWaitSeconds:value('flowQueueMaxWait'),
      maxCallers:optional('flowQueueMaxCallers'),
      memberIds:validCallQueueSettings(n.row)?[...n.row.memberIds]:[],
      introPrompt:value('flowQueueIntro'),playIntroInFull:$('flowQueueIntroFull').checked,
      musicOnHold:value('flowQueueMusic'),comfortPromptsEnabled:$('flowQueueComfort').checked,
      comfortPromptIntervalSeconds:$('flowQueueComfort').checked?(value('flowQueueComfortInterval')||'60'):null,
      announcementMode:value('flowQueueAnnouncement'),announcementIntervalSeconds:value('flowQueueAnnouncementInterval'),
      wrapUpSeconds:optional('flowQueueWrapUp'),slaSeconds:optional('flowQueueSla')
    };
  }
  function applyCallQueueSettings(data,refresh=false){
    const doc=configureCallQueue(history.doc,selected,data,graph);
    validateComponents(doc,graph,getSaved(),flowId);history.importDocument(doc);
    note('Call Queue settings updated.');
    if(refresh)render();else{draw();stats();}
  }
  function renderSettings(){
    const doc=history.doc,n=doc.nodes.find(n=>n.id===selected);
    if(!n&&componentDialog.open)componentDialog.close();
    settings.hidden=!n||!componentDialog.open;
    if(settings.hidden){settings.replaceChildren();return;}
    $('flowComponentTitle').textContent=n.label;
    $('flowComponentType').textContent=typeLabel(n);
    componentDialog.dataset.kind=n.kind;
    const links=doc.edges.map((e,i)=>({...e,i})).filter(e=>e.from===n.id||e.to===n.id);
    const targetOptions=doc.nodes.filter(x=>x.id!==n.id&&canTarget(x)).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label+(x.number?' · '+x.number:''))+'</option>').join('');
    const inline=inlineRouteSettings(doc,n);
    const inlineHtml=inline.length?'<h4>Routing settings</h4><div class="flow-inline-routes">'+inline.map(r=>'<div><span>'+esc(r.label)+'</span><strong>'+esc(r.overridden?'Draft destination':ACCEPT_ANYWAY_LABEL)+'</strong>'+(r.overridden?'<small>Original: '+esc(ACCEPT_ANYWAY_LABEL)+'</small>':'')+'</div>').join('')+'</div>'+info('Routing settings','A new connection overrides this setting in the draft only.'):'';
    const available=outputs(n).filter(o=>!doc.edges.some(e=>e.from===n.id&&slot(e.label)===o&&e.kind!=='membership'));
    const canvasRouting=['departments','ivrs','ringGroups','pagingGroups','queues','users','prompts','hangup'].includes(n.kind);
    const memberHtml=membersPanel(n),hasMembers=memberHtml!==null;
    componentDialog.dataset.tabbed=String(hasMembers);
    if(!hasMembers)componentTab='settings';
    const general='<p class="section-note">'+(n.imported?'Existing discovery record · settings read-only':['departments','ivrs','ringGroups','pagingGroups','queues','users','prompts','hangup'].includes(n.kind)?'':'New draft block · basic properties only')+(shared(n)?' · Shared with another saved flow':'')+'</p>'+
      (n.kind==='departments'?departmentSettings(doc,n):n.kind==='users'?userSettings(doc,n):n.kind==='prompts'&&!n.imported?promptSettings(doc,n):n.kind==='ivrs'&&!n.imported?digitalReceptionistSettings(doc,n):['ringGroups','pagingGroups'].includes(n.kind)&&!n.imported?ringGroupSettings(doc,n):n.kind==='queues'&&!n.imported?callQueueSettings(doc,n):n.imported?'<p><strong>'+esc(n.label)+'</strong><br>'+esc(n.number)+'</p>':'<label><span>Name</span><input data-required-field="record" id="flowDraftName" maxlength="100" value="'+esc(n.label)+'"></label><label>Number / extension<input id="flowDraftNumber" maxlength="64" value="'+esc(n.number)+'"'+((n.kind==='prompts'||n.kind==='hangup'&&!n.number)?' disabled':'')+'></label>')+
      (shared(n)?'<p class="section-note">Referenced by another saved draft. Conflicting new-component definitions cannot be saved. Shared definitions must remain consistent.</p>':'')+inlineHtml+
      (!canvasRouting&&canSource(n)?'<h4>Connect destination</h4><label><span>'+(n.kind==='ivrs'?'Menu option / outcome':'Output')+'</span><select data-required-field="route" id="flowDraftOutput"><option value="">Select output</option>'+available.map(o=>'<option value="'+esc(o)+'">'+esc(outputText(n,o))+'</option>').join('')+'</select></label><label><span>Destination</span><select data-required-field="route" id="flowDraftTarget"><option value="">Select block</option>'+targetOptions+'</select></label><button type="button" data-draft-action="connect">Connect</button><button type="button" data-draft-action="pick">Pick destination on canvas</button>':'')+
      (canvasRouting?'':'<div id="flowDraftConnections"><h4>Connections</h4>'+connectionListHTML(doc,n)+'</div>')+
      '<h4>Entry point</h4>'+ (n.id===doc.entryId?'<button type="button" data-draft-action="clear-entry">Clear entry point</button>':'<button type="button" data-draft-action="set-entry">Set as entry point</button>')+
      '<div class="flow-action-with-info"><button type="button" class="d-flow-delete-block" data-draft-action="remove">Delete block</button>'+info('Delete block','Removing a block does not delete the discovery record.')+'</div>';
    settings.innerHTML=hasMembers?
      '<div class="flow-component-tabs" role="tablist" aria-label="Component settings"><button type="button" role="tab" id="flowSettingsTab" data-component-tab="settings" aria-controls="flowGeneralPanel" aria-selected="'+(componentTab==='settings')+'">Settings</button><button type="button" role="tab" id="flowMembersTab" data-component-tab="members" aria-controls="flowMembersPanel" aria-selected="'+(componentTab==='members')+'">Members ('+(n.row?.memberIds?.length||0)+')</button></div>'+
      '<section id="flowGeneralPanel" class="flow-tab-panel" role="tabpanel" aria-labelledby="flowSettingsTab" '+(componentTab==='settings'?'':'hidden')+'>'+general+'</section>'+
      '<section id="flowMembersPanel" class="flow-tab-panel" role="tabpanel" aria-labelledby="flowMembersTab" '+(componentTab==='members'?'':'hidden')+'>'+memberHtml+'</section>':general;
    highlightSettings();
  }
  function render(){if(!history)return;draw();renderSettings();renderExisting();stats();}
  function openComponentSettings(id){
    if(!history||!history.doc.nodes.some(n=>n.id===id&&n.kind!=='hangup')||linkDialog.open||componentPicker?.open)return;
    connecting=null;selected=id;componentTab='settings';memberView={page:1,search:'',selectedOnly:false};draw();
    $('flowComponentNotice').textContent='Changes apply to the working draft. Use Save flow to retain them.';
    $('flowComponentNotice').classList.remove('live-error');
    if(!componentDialog.open)componentDialog.showModal();
    renderSettings();settings.scrollTop=0;stats();$('flowComponentClose').focus();
  }
  function closeComponentSettings(){
    // Commit a focused field's normal change event before closing.
    if(componentDialog.contains(document.activeElement))document.activeElement.blur();
    if(componentDialog.open)componentDialog.close();
  }
  $('flowComponentClose').onclick=closeComponentSettings;
  $('flowComponentDone').onclick=closeComponentSettings;
  $('flowComponentUndo').onclick=()=>run(()=>history.undo(),'Undo complete.');
  $('flowComponentRedo').onclick=()=>run(()=>history.redo(),'Redo complete.');
  componentDialog.addEventListener('cancel',e=>{e.preventDefault();closeComponentSettings();});
  componentDialog.addEventListener('close',()=>{
    if(componentDialog.open)return;
    settings.hidden=true;settings.replaceChildren();
    if(history)viewport.focus({preventScroll:true});
  });
  function choose(id){
    if(connecting&&id){
      const {from,label}=connecting;connecting=null;
      if(!label){completeDrop(from,id);return;}
      try{history.connect(from,id,label);selected=from;note('Draft connection added.');}catch(e){note(e.message,true);}
      render();return;
    }
    selected=id;draw();renderSettings();
  }
  function run(fn,message){try{fn();connecting=null;note(message);render();}catch(e){note(e.message,true);}}
  function add(kind,x,y){run(()=>{selected=history.add(kind,Math.round(x),Math.round(y))},'Block added to draft.');}
  function addExisting(id,x,y){
    try{
      const entry=componentLibrary(graph,getSaved(),flowId).find(e=>e.id===id);
      if(!entry)throw Error('Component no longer available.');
      const result=importBranch(history.doc,entry,Math.round(x),Math.round(y));
      validateComponents(result.doc,graph,getSaved(),flowId);
      history.importDocument(result.doc);selected=id;connecting=null;
      note(result.added+' component(s) added'+(result.truncated?' · bounded import, some routes may be omitted.':'.'));
      render();
    }catch(e){note(e.message,true);}
  }
  function addCenter(kind){const p=center();chooseComponent(kind,p.x-108,p.y-35);}
  function open(sourceGraph,root=null,initial=null,isNew=false,id=''){
    if(history)return;
    graph=sourceGraph;flowId=id||root||'flow';provisional=isNew;history=createDraftHistory({...initial||seedDraft(graph,root),entryId:root||''},flowId+":"+crypto.randomUUID());selected=null;connecting=null;view={zoom:1,x:0,y:0};
    if($('flowDraftIssues'))$('flowDraftIssues').open=false;sync();render();fit();
    note(history.doc.truncated?'Imported view is bounded. Some routes may be omitted. Draft only; no PBX changes.':'Draft only. No PBX changes are made.');
  }
  function focusNode(id,edit=false){
    const node=history?.doc.nodes.find(n=>n.id===id);if(!node)return false;
    selected=id;connecting=null;render();
    const zoom=Math.max(view.zoom,0.8);
    view={zoom,x:viewport.clientWidth/2-(node.x+node.w/2)*zoom,y:viewport.clientHeight/2-(node.y+node.h/2)*zoom};transform();
    viewport.scrollIntoView({block:'nearest'});viewport.focus({preventScroll:true});
    if(edit&&node.kind!=='hangup')openComponentSettings(id);
    return true;
  }
  function close(force=false){
    if(history&&!force&&(history.dirty||provisional)&&!confirm('Discard unsaved call flow draft changes? Nothing has been written to 3CX.'))return false;
    if(componentPicker?.open)componentPicker.close();pendingDrop=null;if(linkDialog.open)linkDialog.close();if(componentDialog.open)componentDialog.close();history=null;provisional=false;selected=null;connecting=null;gesture=null;surface.replaceChildren();settings.replaceChildren();sync();return true;
  }
  function reset(){close(true);graph=null;rootAvailable=false;sync();}
  function setGraph(g,root){graph=g;rootAvailable=!!root;if(!history)sync();}
  $('flowDraftPalette').addEventListener('click',e=>{
    if(!history)return;const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.draftKind)addCenter(b.dataset.draftKind);
    else if(b.dataset.draftExisting){const p=center();addExisting(b.dataset.draftExisting,p.x-108,p.y-35);}
  });
  $('flowDraftPalette').addEventListener('dragstart',e=>{
    if(!history||!e.dataTransfer)return;const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.draftKind)e.dataTransfer.setData('application/x-pbx-draft-block',b.dataset.draftKind);
    else if(b.dataset.draftExisting)e.dataTransfer.setData('application/x-pbx-existing-block',b.dataset.draftExisting);
    else return;e.dataTransfer.effectAllowed='copy';
  });
  viewport.addEventListener('dragover',e=>{if(history&&['application/x-pbx-draft-block','application/x-pbx-existing-block'].some(t=>e.dataTransfer?.types.includes(t))){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
  viewport.addEventListener('drop',e=>{
    if(!history)return;const kind=e.dataTransfer?.getData('application/x-pbx-draft-block'),id=e.dataTransfer?.getData('application/x-pbx-existing-block');
    if(!PALETTE_KINDS.includes(kind)&&!id)return;e.preventDefault();
    const p=world(e.clientX,e.clientY);
    if(id)addExisting(id,p.x-108,p.y-35);else chooseComponent(kind,p.x-108,p.y-35);
  });
  $('flowDraftUndo').onclick=()=>run(()=>history.undo(),'Undo complete.');
  $('flowDraftRedo').onclick=()=>run(()=>history.redo(),'Redo complete.');
  $('flowDraftAuto').onclick=()=>run(()=>{history.autoLayout();view=topLeftView(history.doc,view)},'Automatic layout applied at the top left of the current view.');
  $('flowDraftClose').onclick=()=>{if(close())onClose();};
  $('flowDraftSave').onclick=()=>{if(!history)return;try{const {entryId,...doc}=history.doc;onSave(doc,entryId);close(true);onClose();}catch(e){note('Save flow failed: '+e.message,true);}};
  $('flowDraftFit').onclick=fit;$('flowDraftZoomIn').onclick=()=>zoom(1.2);$('flowDraftZoomOut').onclick=()=>zoom(1/1.2);
  $('flowDraftDeleteSelected').onclick=()=>{if(!history||!selected)return;deleteSelected();};
  function deleteSelected(){
    if(!history||!selected)return;
    run(()=>{history.remove(selected);selected=null;},'Block and all its connections deleted. Undo to restore.');
  }
  settings.addEventListener('input',e=>{
    if(!history||e.target.id!=='flowMemberSearch')return;
    memberView.search=e.target.value;memberView.page=1;
    const caret=e.target.selectionStart;updateMembersPanel();
    const input=$('flowMemberSearch');if(input){input.focus({preventScroll:true});if(caret!==null)input.setSelectionRange?.(caret,caret);}
  });
  settings.addEventListener('change',e=>{
    if(!history||e.target.id!=='flowMemberSelectedOnly')return;
    memberView.selectedOnly=e.target.checked;memberView.page=1;updateMembersPanel();
    $('flowMemberSelectedOnly')?.focus({preventScroll:true});
  });
  settings.addEventListener('change',e=>{
    if(!history||!['flowPromptName','flowPromptScript','flowPromptAudio'].includes(e.target.id))return;
    const n=history.doc.nodes.find(n=>n.id===selected);if(!n||n.kind!=='prompts'||n.imported)return;
    try{
      const doc=configurePrompt(history.doc,selected,{name:$('flowPromptName').value,script:$('flowPromptScript').value,audioReference:$('flowPromptAudio').value});
      validateComponents(doc,graph,getSaved(),flowId);history.importDocument(doc);
      note('Prompt settings updated.');draw();stats();
    }catch(err){note(err.message,true);renderSettings();}
  });
  settings.addEventListener('change',e=>{
    if(!history||!['flowUserRef','flowUserName','flowUserNumber'].includes(e.target.id))return;
    const n=history.doc.nodes.find(n=>n.id===selected);if(!n||n.kind!=='users'||n.imported)return;
    try{
      const ref=$('flowUserRef').value;
      // Unlinking leaves a placeholder without duplicating the record's reserved extension.
      const number=e.target.id==='flowUserRef'&&!ref&&userReference(n)?'':$('flowUserNumber').value;
      const doc=configureUser(history.doc,selected,ref,$('flowUserName').value,number,graph);
      validateComponents(doc,graph,getSaved(),flowId);history.importDocument(doc);
      note('User destination updated.');
      if(e.target.id==='flowUserRef')render();else{draw();stats();}
    }catch(err){note(err.message,true);renderSettings();}
  });
  settings.addEventListener('change',e=>{
    if(!history||!['flowDraftName','flowDraftNumber'].includes(e.target.id))return;
    const doc=history.doc,n=doc.nodes.find(n=>n.id===selected);
    if(!n||n.imported)return;
    try{
      const label=$('flowDraftName').value.trim(),number=$('flowDraftNumber').value.trim();
      Object.assign(n,{label,number});validateComponents(doc,graph,getSaved(),flowId);
      history.edit(selected,label,number);note('Draft properties updated.');draw();stats();
    }catch(err){note(err.message,true);renderSettings();}
  });
  settings.addEventListener('change',e=>{
    if(!history||(!e.target.id.startsWith('flowQueue')&&!e.target.dataset?.memberId))return;
    const n=history.doc.nodes.find(x=>x.id===selected);
    if(!n||n.kind!=='queues'||n.imported)return;
    try{
      const data=readCallQueueSettings(n),member=e.target.dataset?.memberId;
      if(member){
        if(e.target.checked&&!data.memberIds.includes(member))data.memberIds.push(member);
        if(!e.target.checked)data.memberIds=data.memberIds.filter(id=>id!==member);
      }
      applyCallQueueSettings(data,!!member||['flowQueueStrategy','flowQueueComfort'].includes(e.target.id));
      if(member)$('flowMember-'+member)?.focus({preventScroll:true});
    }catch(err){note(err.message,true);renderSettings();}
  });
  settings.addEventListener('change',e=>{
    if(!history||(!e.target.id.startsWith('flowRg')&&!e.target.dataset?.memberId))return;
    const n=history.doc.nodes.find(x=>x.id===selected);
    if(!n||!['ringGroups','pagingGroups'].includes(n.kind)||n.imported)return;
    try{
      const data=readRingGroupSettings(n),member=e.target.dataset?.memberId;
      if(member){
        if(e.target.checked&&!data.memberIds.includes(member))data.memberIds.push(member);
        if(!e.target.checked)data.memberIds=data.memberIds.filter(id=>id!==member);
      }
      applyRingGroupSettings(data,!!member||['flowRgStrategy'].includes(e.target.id));
      if(member)$('flowMember-'+member)?.focus({preventScroll:true});
    }catch(err){note(err.message,true);renderSettings();}
  });
  settings.addEventListener('change',e=>{
    if(!history)return;
    const n=history.doc.nodes.find(n=>n.id===selected);
    if(!n||n.kind!=='ivrs'||n.imported)return;
    if(!/^flowIvr/.test(e.target.id)&&!e.target.matches('[data-ivr-label]'))return;
    try{applyIvrSettings();}
    catch(err){note(err.message,true);renderSettings();}
  });
  settings.addEventListener('change',e=>{
    if(!history||!['flowDepartmentRef','flowDepartmentName'].includes(e.target.id))return;
    const n=history.doc.nodes.find(n=>n.id===selected);
    if(!n||n.kind!=='departments'||n.imported)return;
    try{
      const doc=configureDepartment(history.doc,selected,$('flowDepartmentRef').value,$('flowDepartmentName').value,graph);
      validateComponents(doc,graph,getSaved(),flowId);history.importDocument(doc);
      note('Department settings updated.');
      if(e.target.id==='flowDepartmentRef')render();
      else{e.target.value=doc.nodes.find(n=>n.id===selected).label;draw();stats();}
    }catch(err){note(err.message,true);if(e.target.id==='flowDepartmentRef')renderSettings();else e.target.value=n.label;}
  });
  settings.addEventListener('keydown',e=>{
    if(e.target.id==='flowSettingsTab'||e.target.id==='flowMembersTab'){
      if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
        e.preventDefault();
        componentTab=e.key==='Home'?'settings':e.key==='End'?'members':componentTab==='settings'?'members':'settings';
        renderSettings();settings.scrollTop=0;$(componentTab==='members'?'flowMembersTab':'flowSettingsTab')?.focus({preventScroll:true});return;
      }
    }
    if(['flowPromptName','flowPromptAudio','flowUserName','flowUserNumber','flowDraftName','flowDraftNumber','flowDepartmentName','flowIvrName','flowIvrNumber','flowRgName','flowRgNumber','flowRgSeconds','flowQueueName','flowQueueNumber','flowQueueRingSeconds','flowQueueMaxWait','flowQueueMaxCallers','flowQueueWrapUp','flowQueueSla','flowQueueComfortInterval','flowQueueAnnouncementInterval'].includes(e.target.id)&&e.key==='Enter'){e.preventDefault();e.target.blur();}
  });
  settings.addEventListener('click',e=>{
    if(!history)return;
    const btn=e.target.closest('button');if(!btn||btn.disabled)return;
    if(['settings','members'].includes(btn.dataset.componentTab)){
      componentTab=btn.dataset.componentTab;renderSettings();settings.scrollTop=0;
      $(componentTab==='members'?'flowMembersTab':'flowSettingsTab')?.focus({preventScroll:true});return;
    }
    if(btn.dataset.memberPage!=null){
      const delta=Number(btn.dataset.memberPage);if(![-1,1].includes(delta))return;
      memberView.page+=delta;updateMembersPanel();
      $('flowMemberSearch')?.focus({preventScroll:true});return;
    }
    if(btn.dataset.qRemove!=null||btn.dataset.qMove!=null){
      try{
        const n=history.doc.nodes.find(x=>x.id===selected);
        if(!n||n.kind!=='queues'||n.imported)return;
        const data=readCallQueueSettings(n);
        if(btn.dataset.qRemove!=null){
          const i=Number(btn.dataset.qRemove);if(!Number.isInteger(i)||i<0||i>=data.memberIds.length)return;
          data.memberIds.splice(i,1);
        }else{
          const i=Number(btn.dataset.qIndex),delta=Number(btn.dataset.qMove),j=i+delta;
          if(!queueMemberOrderApplies(data.strategy)||!Number.isInteger(i)||![-1,1].includes(delta)||i<0||i>=data.memberIds.length||j<0||j>=data.memberIds.length)return;
          [data.memberIds[i],data.memberIds[j]]=[data.memberIds[j],data.memberIds[i]];
        }
        applyCallQueueSettings(data,true);
      }catch(err){note(err.message,true);renderSettings();}
      return;
    }
    if(btn.dataset.rgRemove!=null||btn.dataset.rgMove!=null){
      try{
        const n=history.doc.nodes.find(x=>x.id===selected);
        if(!n||n.kind!=='ringGroups'||n.imported)return;
        const data=readRingGroupSettings(n);
        if(btn.dataset.rgRemove!=null){
          const i=Number(btn.dataset.rgRemove);if(!Number.isInteger(i)||i<0||i>=data.memberIds.length)return;
          data.memberIds.splice(i,1);
        }else{
          const i=Number(btn.dataset.rgIndex),delta=Number(btn.dataset.rgMove),j=i+delta;
          if(data.strategy!=='prioritised-hunt'||!Number.isInteger(i)||![-1,1].includes(delta)||i<0||i>=data.memberIds.length||j<0||j>=data.memberIds.length)return;
          [data.memberIds[i],data.memberIds[j]]=[data.memberIds[j],data.memberIds[i]];
        }
        applyRingGroupSettings(data,true);
      }catch(err){note(err.message,true);renderSettings();}
      return;
    }
    if(btn.dataset.draftDisconnect!=null){const link=history.doc.edges[Number(btn.dataset.draftDisconnect)];if(link)run(()=>history.disconnect(link.from,link.to,link.label,link.kind),'Draft connection removed.');return;}
    const action=btn.dataset.draftAction;
    if(action==='deselect'){connecting=null;closeComponentSettings();choose(null);}

    if(action==='properties')run(()=>{const doc=history.doc,n=doc.nodes.find(n=>n.id===selected),label=$('flowDraftName').value.trim(),number=$('flowDraftNumber').value.trim();if(n&&!n.imported){Object.assign(n,{label,number});validateComponents(doc,graph,getSaved(),flowId);}history.edit(selected,label,number);},'Draft properties updated.');
    if(action==='set-entry')run(()=>history.setEntry(selected),'Entry point updated.');
    if(action==='clear-entry')run(()=>history.setEntry(''),'Entry point cleared.');
    if(action==='remove')deleteSelected();
    if(action==='connect')run(()=>history.connect(selected,$('flowDraftTarget').value,$('flowDraftOutput').value),'Draft connection added.');
    if(action==='pick'){
      const label=$('flowDraftOutput').value;if(!label){note('Select an output first.',true);return;}
      closeComponentSettings();connecting={from:selected,label};note('Select the destination block on the canvas. Escape cancels.');
    }
  });
  viewport.addEventListener('wheel',e=>{if(!history)return;e.preventDefault();if(gesture)return;const r=viewport.getBoundingClientRect();zoom(Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.0025),e.clientX-r.left,e.clientY-r.top)},{passive:false});
  viewport.addEventListener('pointerdown',e=>{
    if(!history||e.button!==0||gesture||e.target.closest('[data-edge-remove],[data-draft-edit]'))return;
    const port=e.target.closest('[data-draft-port]');
    if(port){
      if(port.disabled)return;
      e.preventDefault();connecting=null;
      const n=history.doc.nodes.find(x=>x.id===port.dataset.draftPort);
      if(!n)return;
      gesture={pointer:e.pointerId,id:n.id,node:n,link:true,x:e.clientX,y:e.clientY,moved:false};
      viewport.setPointerCapture(e.pointerId);note('Drag to a destination block. Release on the background to cancel.');
      previewLink(gesture,e.clientX,e.clientY);return;
    }
    const id=e.target.closest('[data-draft-box]')?.dataset.draftBox;
    if(connecting&&id)return;
    const n=history.doc.nodes.find(x=>x.id===id);
    gesture={pointer:e.pointerId,id:n?.id,x:e.clientX,y:e.clientY,start:{...view},node:n,moved:false};
    viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove',e=>{
    if(!gesture||e.pointerId!==gesture.pointer)return;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(!gesture.moved&&Math.hypot(dx,dy)<4)return;
    gesture.moved=true;
    if(gesture.link){previewLink(gesture,e.clientX,e.clientY);return;}
    if(gesture.node){
      const d=history.doc,n=d.nodes.find(x=>x.id===gesture.id);
      n.x=gesture.node.x+dx/gesture.start.zoom;n.y=gesture.node.y+dy/gesture.start.zoom;
      gesture.last={x:n.x,y:n.y};draw(d,true);
    }else{view=canvasPan(gesture.start,dx,dy);transform();}
  });
  function finish(e,cancel=false){
    if(!gesture||e.pointerId!==gesture.pointer)return;
    const g=gesture;gesture=null;
    if(g.link){
      const target=!cancel&&g.moved?targetAt(e.clientX,e.clientY):null;
      clearLinkPreview();
      suppressClick=true;setTimeout(()=>{suppressClick=false;},0);
      if(target)completeDrop(g.id,target);else note('Connection cancelled. No change made.');
      return;
    }
    if(cancel){draw();return;}
    if(g.moved){suppressClick=true;setTimeout(()=>{suppressClick=false;},0);if(g.node&&g.last){selected=g.id;run(()=>history.move(g.id,Math.round(g.last.x),Math.round(g.last.y)),'Block moved.');}}
    else{choose(g.id||null);viewport.focus({preventScroll:true});}
  }
  viewport.addEventListener('pointerup',e=>finish(e));
  viewport.addEventListener('pointercancel',e=>finish(e,true));
  viewport.addEventListener('lostpointercapture',e=>finish(e,true));
  viewport.addEventListener('click',e=>{if(suppressClick||!history)return;
    const remove=e.target.closest('[data-edge-remove]');
    if(remove){const edge=history.doc.edges[Number(remove.dataset.edgeRemove)];if(edge){e.stopPropagation();run(()=>history.disconnect(edge.from,edge.to,edge.label,edge.kind),'Draft connection removed. Undo to restore.');}return;}
const edit=e.target.closest('[data-draft-edit]');if(edit){e.stopPropagation();openComponentSettings(edit.dataset.draftEdit);return;}
    const port=e.target.closest('[data-draft-port]');if(port&&e.detail===0){selected=port.dataset.draftPort;connecting={from:selected,label:null};note('Select the destination block on the canvas. Escape cancels.');return;}const id=e.target.closest('[data-draft-node]')?.dataset.draftNode;if(connecting&&id)choose(id);else if(e.detail===0&&id)choose(id);});
  // Handle Delete at document level because focus can move between the canvas
  // and its inspector. Never intercept editing controls or modal dialogs.
  document.addEventListener('keydown',e=>{
    if(!history||e.defaultPrevented)return;
    const target=e.target instanceof Element?e.target:null;
    if(!target)return;
    const inCanvas=!!target.closest('#flowDraftViewport');
    const inSettings=!!target.closest('#flowDraftSettings');
    const editing=!!target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]');
    const settingsButton=!!target.closest('#flowDraftSettings button');
    const editorFocused=inCanvas||(inSettings&&!settingsButton);
    if(!shouldDeleteSelectedBlock({key:e.key,selected,editorFocused,editing,dialogOpen:!!(linkDialog.open||componentPicker?.open||componentDialog.open)}))return;
    e.preventDefault();
    deleteSelected();
  },true);
  viewport.addEventListener('keydown',e=>{
    if(!history)return;
    if(e.key==='Escape'){e.preventDefault();if(gesture?.link){const id=gesture.pointer;gesture=null;clearLinkPreview();if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);note('Connection cancelled.');return;}connecting=null;choose(null);note('Selection cleared.');}
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();run(()=>e.shiftKey?history.redo():history.undo(),'Draft history updated.');}
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();run(()=>history.redo(),'Redo complete.');}
    else if(e.target===viewport){const moves={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]};if(moves[e.key]){e.preventDefault();view=canvasPan(view,...moves[e.key]);transform();}else if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1.2);}else if(e.key==='-'){e.preventDefault();zoom(1/1.2);}else if(e.key==='Home'){e.preventDefault();fit();}}
  });
  window.addEventListener('beforeunload',e=>{if(history?.dirty||provisional){e.preventDefault();e.returnValue='';}});
  return {open,focusNode,close,reset,setGraph,isOpen:()=>!!history,hasDrafts:()=>!!history?.dirty,confirmDiscard:()=>!(history?.dirty||provisional)||confirm('Discard unsaved call flow draft changes?')};
}
