import {supportedHandsets} from './handset-model.js';
import {layouts,keyTypes,blankTemplate,emptyKey,createKey,assignBLF,compatibility,keyDestination,removeKey} from './discovery-blf.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const button=(label,action,cls='d-button')=>{const b=el('button',label,cls);b.type='button';b.onclick=action;return b};
const field=(label,input,cls='')=>{const w=el('label',undefined,'d-field'+(cls?' '+cls:''));w.append(el('span',label),input);return w};
const userName=u=>[u.firstName,u.lastName].filter(Boolean).join(' ')+(u.extension?' · '+u.extension:'');
const keyTypeLabel=k=>k.type==='None'?'Unassigned':k.type;
function keyButtonDetail(k,records){
 if(['BLF','Speed Dial'].includes(k.type)){const u=records.users.find(u=>u.id===k.userId);return u?userName(u):''}
 if(k.type==='Custom Speed Dial')return [[k.firstName,k.lastName].filter(Boolean).join(' '),k.number].filter(Boolean).join(' · ');
 if(k.type==='Shared Park')return k.slot||'';
 if(k.type==='Change Status')return k.status||'';
 return '';
}
function select(options,value){const s=el('select');for(const [v,label] of options){const o=el('option',label);o.value=v;s.append(o)}s.value=value;return s}
function modal(title){const d=el('dialog',undefined,'d-record-dialog d-blf-dialog');d.setAttribute('aria-label',title);d.append(el('h2',title));document.body.append(d);d.addEventListener('close',()=>d.remove());return d}
function applySafely(error,fn){try{fn()}catch(e){error.textContent=e.message}}
export function renderBLFAssignments(container,records,blf,commit,notify,onlyHandsets=false){
 const section=el('section',undefined,'d-records');const wrap=el('div',undefined,'d-record-table-wrap'),table=el('table',undefined,'d-record-table'),head=el('tr');
 for(const x of ['Assigned user','Handset models','BLF template','Compatibility'])head.append(el('th',x));const thead=el('thead');thead.append(head);table.append(thead);
 const body=el('tbody');for(const u of records.users){
  const phones=records.handsets.filter(h=>h.userId===u.id);if(onlyHandsets&&!phones.length)continue;
  const row=el('tr'),a=blf.assignments.find(a=>a.userId===u.id),template=blf.templates.find(t=>t.id===a?.templateId);
  row.append(el('td',userName(u)),el('td',phones.map(h=>h.make+' '+h.model).join(', ')||'Softclient Only'));
  const td=el('td'),s=select([['','None'],...blf.templates.map(t=>[t.id,t.name])],a?.templateId||'');
  s.className='d-blf-template-select';s.setAttribute('aria-label','BLF template for '+userName(u));
  s.onchange=()=>{try{commit(assignBLF(blf,u.id,s.value))}catch(e){s.value=a?.templateId||'';notify(e.message,true)}};td.append(s);row.append(td,el('td',template?phones.map(h=>compatibility(template,h)).filter(Boolean).join('; ')||'No capacity conflict identified':'Not assigned'));body.append(row)
 }table.append(body);wrap.append(table);section.append(wrap);container.append(section);
}
export function renderBLF(container,project,commit,notify){
 const {records,blf}=project.requirements;
 const workspace=el('div',undefined,'d-blf-workspace');container.append(workspace);
 const toolbar=el('div',undefined,'d-record-toolbar');toolbar.append(el('strong','BLF templates'),button('Create BLF template',()=>create(),'d-primary'));workspace.append(toolbar);
 const list=el('div',undefined,'d-records');
 if(!blf.templates.length)list.append(el('p','No BLF templates. Handsets and users remain unassigned by default.','d-empty'));
 for(const t of blf.templates){const row=el('div',undefined,'d-blf-template-row');const details=el('div');details.append(el('strong',t.name),el('p',(t.make==='Softclient'?'Softclient Only':t.make+' '+t.model)+' · '+t.keys.filter(k=>k.type!=='None').length+' configured · '+blf.assignments.filter(a=>a.templateId===t.id).length+' users'));row.append(details,button('Edit',()=>edit(t)),button('Duplicate',()=>edit({...structuredClone(t),id:crypto.randomUUID(),name:t.name+' copy'})),button('Delete',()=>{if(blf.assignments.some(a=>a.templateId===t.id)){notify('Unassign this template before deleting it.',true);return}if(confirm('Delete '+t.name+'?'))try{commit({...blf,templates:blf.templates.filter(x=>x.id!==t.id)})}catch(e){notify(e.message,true)}}));list.append(row)}
 workspace.append(list,el('h2','Template assignments'),el('p','Assignments belong to users and are shared by all of their handsets.'));renderBLFAssignments(workspace,records,blf,commit,notify);
 function create(){
  const d=modal('Create BLF template'),name=el('input');name.maxLength=200;d.classList.add('d-blf-create-dialog');name.placeholder='e.g. Reception';
  const ordered=[...new Set(records.handsets.map(h=>h.make+'|'+h.model))].filter(x=>{const [m,n]=x.split('|');return supportedHandsets[m]?.includes(n)});
  const choices=[...new Set([...ordered,...Object.entries(supportedHandsets).flatMap(([m,models])=>models.map(n=>m+'|'+n))])];
  const device=select([['Softclient|','Softclient Only'],...choices.map(x=>[x,x.replace('|',' ')+(ordered.includes(x)?' (ordered)':'')])],ordered[0]||'Softclient|');
  const error=el('p','','d-error');d.append(field('Template name',name),field('Handset model',device),error);const actions=el('div',undefined,'d-dialog-actions');actions.append(button('Cancel',()=>d.close()),button('Create template',()=>applySafely(error,()=>{if(!name.value.trim())throw Error('Enter a template name');const [make,model]=device.value.split('|');const t=blankTemplate(name.value,make,model);d.close();edit(t)}),'d-primary'));d.append(actions);d.showModal();
 }
 function edit(source){
  const t=structuredClone(source),d=modal('BLF template'),name=el('input');name.value=t.name;name.maxLength=200;d.classList.add('d-blf-editor-dialog');
  const layout=layouts[t.make+'|'+t.model],soft=t.make==='Softclient',perPage=layout?.perPage||12,capacity=layout?.capacity||null;
  // Imported templates may contain fewer entries than the verified capacity.
  while(capacity&&t.keys.length<capacity)t.keys.push(emptyKey());
  const modelDescription=soft?'Softclient Only · logical BLF keys':layout?(t.make+' '+t.model+' · '+layout.capacity+' programmable positions'):(t.make+' '+t.model+' · logical BLF preview');
  const visual=el('section',undefined,'d-blf-keybank'),editor=el('section',undefined,'d-blf-key-editor'),error=el('p','','d-error');let selected=0,page=0;
  const panels=el('div',undefined,'d-blf-editor-panels');panels.append(visual,editor);
  d.append(field('Template name',name,'d-blf-name-field'),el('p',modelDescription,'d-blf-model-description'),panels,error);
  if(!layout&&!soft)d.append(el('p','This model does not yet have a verified physical key layout. The logical preview is available; confirm its capacity during engineering.','d-blf-unverified'));
  function draw(focus){
   visual.replaceChildren();editor.replaceChildren();
   const slots=capacity||t.keys.length,pages=layout?.pages||Math.max(1,Math.ceil(t.keys.length/perPage));page=Math.min(page,pages-1);
   const heading=el('div',undefined,'d-blf-bank-heading');const count=el('span',t.keys.filter(k=>k.type!=='None').length+' / '+slots+' assigned','d-blf-assignment-count');heading.append(el('strong','Programmable keys'),count);visual.append(heading);
   if(pages>1){const nav=el('div',undefined,'d-blf-page-nav'),label=el('span','Page','d-blf-page-label'),bar=el('div',undefined,'d-blf-pages');for(let i=0;i<pages;i++){const tab=button(String(i+1),()=>{page=i;selected=Math.min(i*perPage,t.keys.length-1);draw('.d-blf-page.active')},'d-blf-page'+(i===page?' active':''));tab.setAttribute('aria-label','Page '+(i+1));if(i===page)tab.setAttribute('aria-current','page');bar.append(tab)}nav.append(label,bar);visual.append(nav)}
   const grid=el('div',undefined,'d-blf-keygrid');const start=page*perPage,end=Math.min(slots,(page+1)*perPage);
   for(let i=start;i<end;i++){
    const k=t.keys[i]||emptyKey(),label=keyTypeLabel(k),destination=keyButtonDetail(k,records),b=button('',()=>{selected=i;draw('.d-blf-key.selected')},'d-blf-key'+(i===selected?' selected':''));
    b.dataset.keyType=k.type;
    b.setAttribute('aria-pressed',String(i===selected));
    b.title=[label,destination].filter(Boolean).join(' · ');
    b.setAttribute('aria-label','Key '+(i+1)+': '+b.title);
    b.append(el('span',String(i+1).padStart(2,'0'),'d-blf-key-number'),el('strong',label,'d-blf-key-label'+(destination?'':' solo')));
    if(destination)b.append(el('span',destination,'d-blf-key-destination'));
    grid.append(b);
   }
   visual.append(grid);
   if(!capacity&&t.keys.length<100)visual.append(button('Add BLF key',()=>{t.keys.push(emptyKey());selected=t.keys.length-1;page=Math.floor(selected/perPage);draw('.d-blf-key.selected')},'d-button d-blf-add-key'));
   if(selected>=t.keys.length)return;
   const k=t.keys[selected],type=select(keyTypes.map(x=>[x,x]),k.type),config=el('div',undefined,'d-blf-key-config');
   const refreshPreview=()=>{const active=visual.querySelector('.d-blf-key.selected');if(active){const label=active.querySelector('.d-blf-key-label'),dest=keyButtonDetail(k,records),typeLabel=keyTypeLabel(k);label.textContent=typeLabel;label.classList.toggle('solo',!dest);active.title=[typeLabel,dest].filter(Boolean).join(' · ');active.setAttribute('aria-label','Key '+(selected+1)+': '+active.title);let sub=active.querySelector('.d-blf-key-destination');if(dest&&!sub){sub=el('span',dest,'d-blf-key-destination');active.append(sub)}else if(dest&&sub)sub.textContent=dest;else if(sub)sub.remove()}};
   const inspectorHeading=el('div',undefined,'d-blf-inspector-heading');
   inspectorHeading.append(el('h3','Key '+String(selected+1).padStart(2,'0')),el('span',keyTypeLabel(k),'d-blf-inspector-status'));
   editor.append(inspectorHeading,config);
   config.append(field('Type',type,'d-blf-type-field'));
   type.onchange=()=>{t.keys[selected]=createKey(type.value);draw('.d-blf-type-field select')};
   if(k.type==='BLF'||k.type==='Speed Dial'){
    const destination=select([['','Select user'],...records.users.map(u=>[u.id,userName(u)])],k.userId);
    destination.onchange=()=>{k.userId=destination.value;draw('.d-blf-destination-field select')};
    config.append(field(k.type==='BLF'?'User to monitor':'Speed dial destination',destination,'d-blf-destination-field'));
   }else if(k.type==='Custom Speed Dial'){
    const number=el('input'),first=el('input'),last=el('input');number.value=k.number;first.value=k.firstName;last.value=k.lastName;
    number.placeholder='Number';first.placeholder='First name';last.placeholder='Last name';
    number.oninput=()=>{k.number=number.value;refreshPreview()};first.oninput=()=>{k.firstName=first.value;refreshPreview()};last.oninput=()=>{k.lastName=last.value;refreshPreview()};
    config.classList.add('d-blf-key-config-three');
    config.append(field('Number',number),field('First name',first),field('Last name',last));
   }else if(k.type==='Shared Park'){
    const slot=el('input');slot.value=k.slot;slot.placeholder='e.g. SP1';slot.maxLength=20;slot.oninput=()=>{k.slot=slot.value.toUpperCase();refreshPreview()};config.append(field('Shared park slot',slot));
   }else if(k.type==='Change Status'){
    const status=select([['','Select status'],...['Available','Away','Do Not Disturb','Lunch','Business Trip'].map(x=>[x,x])],k.status);status.onchange=()=>{k.status=status.value;draw('.d-blf-destination-field select')};config.append(field('Presence status',status,'d-blf-destination-field'));
   }else if(k.type==='Line')config.append(el('p','Uses the handset line. No additional settings are required.','d-blf-key-note'));
   else if(k.type==='Agent Login/Logout')config.append(el('p','Provides the 3CX agent login/logout action.','d-blf-key-note'));
   else if(k.type==='None')config.append(el('p','Select a key type to configure this position.','d-blf-key-note'));
   const controls=el('div',undefined,'d-blf-key-controls'),clear=button('Clear key',()=>{t.keys[selected]=emptyKey();draw('.d-blf-key.selected')});
   clear.disabled=k.type==='None';controls.append(clear);
   const remove=button('Remove key',()=>{t.keys=removeKey(t,selected).keys;selected=Math.min(selected,t.keys.length-1);page=Math.floor(selected/perPage);draw('.d-blf-key.selected')},'d-blf-remove-key');
   remove.disabled=k.type==='None';remove.title='Remove this key and shift following assignments forward one position.';controls.append(remove);
   for(const delta of [-1,1]){const b=button(delta<0?'Move earlier':'Move later',()=>{const other=selected+delta;[t.keys[selected],t.keys[other]]=[t.keys[other],t.keys[selected]];selected=other;page=Math.floor(selected/perPage);draw('.d-blf-key.selected')});b.disabled=selected+delta<0||selected+delta>=t.keys.length;controls.append(b)}editor.append(controls);
   if(focus)d.querySelector(focus)?.focus({preventScroll:true});
  }
  draw();const actions=el('div',undefined,'d-dialog-actions d-blf-dialog-actions');actions.append(button('Cancel',()=>d.close()),button('Save template',()=>applySafely(error,()=>{t.name=name.value.trim();commit({...blf,templates:[...blf.templates.filter(x=>x.id!==t.id),t]});d.close()}),'d-primary'));d.append(actions);d.showModal();
 }
}
