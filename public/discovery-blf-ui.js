import {supportedHandsets} from './handset-model.js';
import {layouts,keyTypes,blankTemplate,emptyKey,assignBLF,compatibility} from './discovery-blf.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const button=(label,action,cls='d-button')=>{const b=el('button',label,cls);b.type='button';b.onclick=action;return b};
const field=(label,input)=>{const w=el('label',undefined,'d-field');w.append(el('span',label),input);return w};
const userName=u=>[u.firstName,u.lastName].filter(Boolean).join(' ')+(u.extension?' · '+u.extension:'');
function select(options,value){const s=el('select');for(const [v,label] of options){const o=el('option',label);o.value=v;s.append(o)}s.value=value;return s}
function modal(title){const d=el('dialog',undefined,'d-record-dialog d-blf-dialog');d.append(el('h2',title));document.body.append(d);d.addEventListener('close',()=>d.remove());return d}
function applySafely(error,fn){try{fn()}catch(e){error.textContent=e.message}}
export function renderBLFAssignments(container,records,blf,commit,notify,onlyHandsets=false){
 const section=el('section',undefined,'d-records');const wrap=el('div',undefined,'d-record-table-wrap'),table=el('table',undefined,'d-record-table'),head=el('tr');
 for(const x of ['Assigned user','Handset models','BLF template','Compatibility'])head.append(el('th',x));const thead=el('thead');thead.append(head);table.append(thead);
 const body=el('tbody');for(const u of records.users){
  const phones=records.handsets.filter(h=>h.userId===u.id);if(onlyHandsets&&!phones.length)continue;
  const row=el('tr'),a=blf.assignments.find(a=>a.userId===u.id),template=blf.templates.find(t=>t.id===a?.templateId);
  row.append(el('td',userName(u)),el('td',phones.map(h=>h.make+' '+h.model).join(', ')||'Softclient Only'));
  const td=el('td'),s=select([['','None'],...blf.templates.map(t=>[t.id,t.name])],a?.templateId||'');
  s.onchange=()=>{try{commit(assignBLF(blf,u.id,s.value))}catch(e){s.value=a?.templateId||'';notify(e.message,true)}};td.append(s);row.append(td,el('td',template?phones.map(h=>compatibility(template,h)).filter(Boolean).join('; ')||'No capacity conflict identified':'Not assigned'));body.append(row)
 }table.append(body);wrap.append(table);section.append(wrap);container.append(section);
}
export function renderBLF(container,project,commit,notify){
 const {records,blf}=project.requirements;
 const toolbar=el('div',undefined,'d-record-toolbar');toolbar.append(el('strong','BLF templates'),button('Create BLF template',()=>create(),'d-primary'));container.append(toolbar);
 const list=el('div',undefined,'d-records');
 if(!blf.templates.length)list.append(el('p','No BLF templates. Handsets and users remain unassigned by default.','d-empty'));
 for(const t of blf.templates){const row=el('div',undefined,'d-blf-template-row');const details=el('div');details.append(el('strong',t.name),el('p',(t.make==='Softclient'?'Softclient Only':t.make+' '+t.model)+' · '+t.keys.filter(k=>k.type!=='None').length+' configured · '+blf.assignments.filter(a=>a.templateId===t.id).length+' users'));row.append(details,button('Edit',()=>edit(t)),button('Duplicate',()=>edit({...structuredClone(t),id:crypto.randomUUID(),name:t.name+' copy'})),button('Delete',()=>{if(blf.assignments.some(a=>a.templateId===t.id)){notify('Unassign this template before deleting it.',true);return}if(confirm('Delete '+t.name+'?'))try{commit({...blf,templates:blf.templates.filter(x=>x.id!==t.id)})}catch(e){notify(e.message,true)}}));list.append(row)}
 container.append(list,el('h2','Template assignments'),el('p','Assignments belong to users and are shared by all of their handsets.'));renderBLFAssignments(container,records,blf,commit,notify);
 function create(){
  const d=modal('Create BLF template'),name=el('input');name.maxLength=200;
  const ordered=[...new Set(records.handsets.map(h=>h.make+'|'+h.model))].filter(x=>{const [m,n]=x.split('|');return supportedHandsets[m]?.includes(n)});
  const choices=[...new Set([...ordered,...Object.entries(supportedHandsets).flatMap(([m,models])=>models.map(n=>m+'|'+n))])];
  const device=select([['Softclient|','Softclient Only'],...choices.map(x=>[x,x.replace('|',' ')+(ordered.includes(x)?' (ordered)':'')])],ordered[0]||'Softclient|');
  const error=el('p','','d-error');d.append(field('Template name',name),field('Handset model',device),error);const actions=el('div',undefined,'d-dialog-actions');actions.append(button('Cancel',()=>d.close()),button('Create template',()=>applySafely(error,()=>{if(!name.value.trim())throw Error('Enter a template name');const [make,model]=device.value.split('|');const t=blankTemplate(name.value,make,model);d.close();edit(t)}),'d-primary'));d.append(actions);d.showModal();
 }
 function edit(source){
  const t=structuredClone(source),d=modal('BLF template'),name=el('input');name.value=t.name;name.maxLength=200;
  const view=select([['Softclient|','Softclient Only'],...Object.keys(layouts).map(x=>[x,x.replace('|',' ')])],layouts[t.make+'|'+t.model]?t.make+'|'+t.model:'Softclient|');
  const visual=el('div'),editor=el('div'),error=el('p','','d-error');let selected=0,page=0;
  d.append(field('Template name',name),el('p',t.make==='Softclient'?'Softclient Only':t.make+' '+t.model),field('Preview layout',view),visual,editor,error);
  const sourceLayout=layouts[t.make+'|'+t.model];if(!sourceLayout&&t.make!=='Softclient')d.append(el('p','Physical key layout not verified. Logical key order only; confirm provisioning capacity during engineering.'));
  function draw(){
   visual.replaceChildren();editor.replaceChildren();const layout=layouts[view.value],per=layout?.perPage||12,max=layout?.capacity||t.keys.length,pages=Math.max(1,Math.ceil(max/per));page=Math.min(page,pages-1);
   const bar=el('div',undefined,'d-blf-pages');for(let i=0;i<pages;i++)bar.append(button('Page '+(i+1),()=>{page=i;selected=i*per;draw()}));visual.append(bar);
   const phone=el('div',undefined,layout?'d-blf-phone':'d-blf-soft'),screen=el('div',undefined,'d-blf-screen');if(layout)phone.append(el('div','', 'd-blf-receiver'));
   const grid=el('div',undefined,'d-blf-keygrid');for(let i=page*per;i<Math.min(max,(page+1)*per);i++){const k=t.keys[i]||emptyKey(),b=button((i+1)+' · '+(k.label||(k.type==='None'?'Unassigned':k.type)),()=>{selected=i;draw()},'d-blf-key'+(i===selected?' selected':''));b.disabled=i>=t.keys.length;grid.append(b)}
   if(layout)grid.append(button('Next page',()=>{page=(page+1)%pages;selected=page*per;draw()},'d-blf-key'));
   screen.append(el('strong',layout?view.value.replace('|',' '):t.make==='Softclient'?'Softclient':'Logical key preview'),grid);phone.append(screen);if(layout){const pad=el('div',undefined,'d-blf-dialpad');for(const x of ['1','2','3','4','5','6','7','8','9','*','0','#'])pad.append(el('span',x));phone.append(pad)}visual.append(phone);
   const excess=t.keys.slice(max).filter(k=>k.type!=='None').length;if(excess)visual.append(el('p',excess+' configured keys exceed this layout.','d-error'));
   if(!sourceLayout&&t.keys.length<100)visual.append(button('Add key',()=>{t.keys.push(emptyKey());view.value='Softclient|';selected=t.keys.length-1;page=Math.floor(selected/12);draw()}));
   if(selected>=t.keys.length)return;const k=t.keys[selected],type=select(keyTypes.map(x=>[x,x]),k.type),label=el('input');label.maxLength=200;label.value=k.label;
   editor.append(el('h3','Key '+(selected+1)),field('Type',type));type.onchange=()=>{t.keys[selected]={type:type.value,label:'',target:''};draw()};
   if(k.type!=='None'){label.oninput=()=>{k.label=label.value;const active=visual.querySelector('.d-blf-key.selected');if(active)active.textContent=(selected+1)+' · '+(k.label||k.type)};editor.append(field('Label',label));if(!['Line','Queue Login','Queue Logout'].includes(k.type)){const dest=k.type==='Change Status'?select([['','Select profile'],...['Available','Away','Do Not Disturb','Lunch','Business Trip'].map(x=>[x,x])],k.target):['BLF','Speed Dial'].includes(k.type)?select([['','Select user'],...records.users.map(u=>[u.id,userName(u)])],k.target):el('input');dest.value=k.target;dest.oninput=()=>k.target=dest.value;editor.append(field('Destination',dest))}}
   const controls=el('div',undefined,'d-blf-pages');controls.append(button('Clear key',()=>{t.keys[selected]=emptyKey();draw()}));for(const delta of [-1,1]){const b=button(delta<0?'Move earlier':'Move later',()=>{const other=selected+delta;[t.keys[selected],t.keys[other]]=[t.keys[other],t.keys[selected]];selected=other;page=Math.floor(selected/per);draw()});b.disabled=selected+delta<0||selected+delta>=t.keys.length;controls.append(b)}editor.append(controls);
  }
  view.onchange=()=>{page=0;selected=0;draw()};draw();const actions=el('div',undefined,'d-dialog-actions');actions.append(button('Cancel',()=>d.close()),button('Save template',()=>applySafely(error,()=>{t.name=name.value.trim();commit({...blf,templates:[...blf.templates.filter(x=>x.id!==t.id),t]});d.close()}),'d-primary'));d.append(actions);d.showModal();
 }
}
