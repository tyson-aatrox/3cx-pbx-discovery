import {hoursEditor} from './discovery-hours-ui.js?v=2.3.1';
import {hoursSummary} from './discovery-hours.js?v=2.3.0';
import {RECORD_TYPES,RECORD_FIELDS,blankRecord,upsertRecord,deleteRecord,bulkUsers,bulkDeleteUsers,copySitesToDepartments,userName,addHandsets,updateUsers,importUsersCsv} from './discovery-records.js?v=2.5.0';
import {supportedHandsets} from './handset-model.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const labels={officeHours:'Office hours',name:'Name',address:'Address',contact:'Site contact',notes:'Notes',siteId:'Site',departmentId:'Department',firstName:'First name',lastName:'Last name',email:'Email',mobile:'Mobile',extension:'Preferred extension',make:'Make',model:'Model',quantity:'Quantity',userId:'Assigned user'};
const singular={sites:'site',departments:'department',users:'user',handsets:'handset'};
const columns={sites:['name','address','contact'],departments:['name','siteId','officeHours'],users:['extension','firstName','lastName','email','mobile','siteId','departmentId'],handsets:['make','model','quantity','userId']};
const refs={siteId:'sites',departmentId:'departments',userId:'users'};
const nameOf=(type,r)=>type==='users'?userName(r):r.name;
const viewState=Object.fromEntries(RECORD_TYPES.map(k=>[k,{query:'',page:0}]));
export function resetRecordViews(){for(const v of Object.values(viewState)){v.query='';v.page=0}}
function button(label,fn,cls='d-button'){const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b}
function actionIcon(label,path,fn,cls=''){const b=button('',fn,'d-record-icon '+cls);b.setAttribute('aria-label',label);b.title=label;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',path);svg.append(p);b.append(svg);return b}
function valueOf(records,row,key){if(key==='officeHours')return hoursSummary(row.officeHours);const type=refs[key];if(type){const r=records[type].find(v=>v.id===row[key]);return r?nameOf(type,r):'Unassigned'}return String(row[key]??'')}
function wrap(label,control){const w=el('label',undefined,'d-field');w.append(el('span',label),control);return w}
function selectRef(records,key,value){const s=el('select');const empty=el('option','Not specified');empty.value='';s.append(empty);for(const row of records[refs[key]]){const label=refs[key]==='users'?userName(row)+(row.extension?' ('+row.extension+')':''):refs[key]==='departments'?row.name+(row.siteId?' · '+(records.sites.find(s=>s.id===row.siteId)?.name||''):''):row.name;const o=el('option',label);o.value=row.id;s.append(o)}s.value=value;return s}
function openDialog(title,build,apply){
 const dialog=el('dialog',undefined,'d-record-dialog'),form=el('form'),heading=el('h2',title),error=el('p','','d-error'),actions=el('div',undefined,'d-dialog-actions');
 error.setAttribute('role','alert');form.append(heading);const get=build(form);const submit=el('button','Save','d-primary');submit.type='submit';actions.append(button('Cancel',()=>dialog.close()),submit);form.append(error,actions);dialog.append(form);document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove());form.addEventListener('submit',e=>{e.preventDefault();try{apply(get());dialog.close()}catch(ex){error.textContent=ex.message}});dialog.showModal();
}
function handsetMakeModel(grid,draft){
 const make=el('select'),model=el('select'),custom=el('input');
 const blankMake=el('option','Select make');blankMake.value='';make.append(blankMake);
 for(const brand of Object.keys(supportedHandsets)){const o=el('option',brand);o.value=brand;make.append(o)}
 if(draft.make&&!Object.hasOwn(supportedHandsets,draft.make)){const o=el('option',draft.make);o.value=draft.make;make.append(o)}
 make.value=draft.make||'';make.required=true;
 custom.type='text';custom.maxLength=200;custom.value=draft.model||'';custom.placeholder='Enter alternative model';custom.required=false;
 model.dataset.requiredField='record';
 const makeField=wrap('Make',make),modelField=wrap('Model',model),customField=wrap('Alternative model',custom);customField.hidden=true;
 grid.append(makeField,modelField,customField);
 const updateVisibility=()=>{const manual=model.value==='__custom__';customField.hidden=!manual;custom.required=manual;model.required=!manual};
 let initial=true;
 const refresh=({preserve=true}={})=>{
  const previous=model.value==='__custom__'?custom.value.trim():(model.value|| (initial?draft.model||'':''));
  const wasCustom=model.value==='__custom__';
  model.replaceChildren();
  const placeholder=el('option','Select model');placeholder.value='';model.append(placeholder);
  const available=supportedHandsets[make.value]||[];
  for(const item of available){const o=el('option',item);o.value=item;model.append(o)}
  const other=el('option','Other / enter manually');other.value='__custom__';model.append(other);
  if(!make.value){model.value='';model.disabled=true;customField.hidden=true;custom.required=false;model.required=false;initial=false;return}
  model.disabled=false;
  if(available.includes(previous)){model.value=previous;custom.value=''}
  else if(preserve&&previous){model.value='__custom__';custom.value=previous}
  else{model.value='';if(!wasCustom)custom.value=''}
  updateVisibility();initial=false;
 };
 refresh();
 make.addEventListener('change',()=>{model.value='';custom.value='';refresh({preserve:false})});
 model.addEventListener('change',updateVisibility);
 return {make,model,custom,readModel:()=>model.value==='__custom__'?custom.value.trim():model.value};
}
function addFiveHandsets(records,commit){
 openDialog('Add 5 handsets',form=>{
  const grid=el('div',undefined,'d-editor-grid'),template=blankRecord('handsets'),makeModel=handsetMakeModel(grid,template);
  form.append(grid,el('h3','Assigned users'));
  const assignments=el('div',undefined,'d-handset-bulk-users'),users=[];
  for(let i=0;i<5;i++){const user=selectRef(records,'userId','');user.required=true;user.setAttribute('aria-label','Assigned user for handset '+(i+1));users.push(user);assignments.append(wrap('Handset '+(i+1)+' · Assigned user',user))}
  form.append(assignments);
  return ()=>({make:makeModel.make.value,model:makeModel.readModel(),userIds:users.map(user=>user.value)});
 },value=>commit(addHandsets(records,{...blankRecord('handsets'),make:value.make,model:value.model},5,undefined,value.userIds)));
}
function edit(records,type,row,commit){
 openDialog(row?'Edit '+singular[type]:'Add '+singular[type],form=>{
  const draft=row?structuredClone(row):blankRecord(type);const controls={};const grid=el('div',undefined,'d-editor-grid');form.append(grid);
  let readHours=null,handsetFields=null;
  if(type==='handsets')handsetFields=handsetMakeModel(grid,draft);
  for(const key of RECORD_FIELDS[type]){
   if(type==='departments'&&key==='notes')continue;
   if(type==='handsets'&&(key==='make'||key==='model'||key==='siteId'))continue;
   if(key==='officeHours'){readHours=hoursEditor(grid,draft.officeHours);continue}
   if(type==='handsets'&&key==='quantity'&&(!row||row.quantity===1))continue;
   let input;
   if(refs[key])input=selectRef(records,key,draft[key]);
   else if(key==='notes'){input=el('textarea');input.maxLength=2000;input.value=draft[key]}
   else{input=el('input');input.value=draft[key];input.maxLength=200;if(key==='email')input.type='email';if(key==='mobile')input.type='tel';if(key==='quantity'){input.type='number';input.min=1;input.max=1000;input.step=1;input.required=true}}
   if(type==='handsets'&&key==='userId'){input.required=true;input.setAttribute('aria-required','true')}
   if(key==='name'&&['sites','departments'].includes(type))input.dataset.requiredField='record';
   if(type==='users'&&['firstName','lastName'].includes(key))input.dataset.requiredField='one-name';
   controls[key]=input;const field=wrap(labels[key],input);if(key==='notes')field.classList.add('d-full-field');grid.append(field);
  }
  if(type==='users')form.append(el('p','* At least one of First name or Last name is required.','d-required-note'));
  return ()=>{for(const key of RECORD_FIELDS[type])if(controls[key])draft[key]=key==='quantity'?Number(controls[key].value):controls[key].value.trim();if(handsetFields){draft.make=handsetFields.make.value;draft.model=handsetFields.readModel()}if(readHours)draft.officeHours=readHours();return draft}
 },draft=>commit(type==='handsets'&&!row?addHandsets(records,draft,1):upsertRecord(records,type,draft)));
}
function bulk(records,commit){
 openDialog('Bulk add users',form=>{
  form.append(el('p','Paste rows from Excel without headings. Columns: First name, Last name, Email (optional), Preferred extension (optional). Use tabs between columns.'));
  const input=el('textarea');input.rows=8;input.placeholder='Alex\tExample\talex@example.invalid\t101';input.required=true;
  const site=selectRef(records,'siteId',''),dept=selectRef(records,'departmentId','');
  form.append(wrap('Users (tab-separated)',input),wrap('Site for all rows',site),wrap('Department for all rows',dept));
  return ()=>({raw:input.value,defaults:{siteId:site.value,departmentId:dept.value}})
 },v=>commit(bulkUsers(records,v.raw,v.defaults)));
}
function csvImport(records,commit){
 openDialog('Import users from CSV',form=>{
  form.append(el('p','CSV headings: First name, Last name, Email, Mobile, Extension. Email, Mobile and Extension are optional. Maximum 250 rows.'));
  const sample=button('Download CSV template',()=>{const u=URL.createObjectURL(new Blob(['First name,Last name,Email,Mobile,Extension\r\n'],{type:'text/csv'}));const a=el('a');a.href=u;a.download='discovery-users-template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)});form.append(sample);
  const file=el('input');file.type='file';file.accept='.csv,text/csv';file.required=true;
  const site=selectRef(records,'siteId',''),dept=selectRef(records,'departmentId','');
  let raw=null,readError='',generation=0;
  file.addEventListener('change',async()=>{const g=++generation;raw=null;readError='';try{const f=file.files[0];if(!f)return;if(f.size>100000)throw Error('CSV too large');const content=await f.text();if(g===generation)raw=content}catch(e){if(g===generation)readError=e.message}});
  form.append(wrap('CSV file',file),wrap('Site for all rows',site),wrap('Department for all rows',dept));
  return ()=>{if(readError)throw Error(readError);if(raw===null)throw Error('Select a CSV file and allow it to load');return {raw,defaults:{siteId:site.value,departmentId:dept.value}}};
 },v=>commit(importUsersCsv(records,v.raw,v.defaults)));
}
function addUsers(records,count,commit){
 openDialog('Add '+(count===1?'user':count+' users'),form=>{
  const grid=el('div',undefined,'d-record-table-wrap'),table=el('table',undefined,'d-record-table'),head=el('tr');
  for(const key of ['extension','firstName','lastName','email','mobile']){const th=el('th',labels[key]);if(['firstName','lastName'].includes(key))th.dataset.requiredLabel='one-name';head.append(th)}const thead=el('thead');thead.append(head);table.append(thead);const body=el('tbody'),rows=[];
  for(let n=0;n<count;n++){const tr=el('tr'),inputs={};for(const key of ['extension','firstName','lastName','email','mobile']){const td=el('td'),input=el('input');input.maxLength=200;input.setAttribute('aria-label','User '+(n+1)+' '+labels[key]);if(key==='email')input.type='email';if(key==='mobile')input.type='tel';td.append(input);tr.append(td);inputs[key]=input}body.append(tr);rows.push(inputs)}
  table.append(body);grid.append(table);const site=selectRef(records,'siteId',''),dept=selectRef(records,'departmentId','');const assignments=el('div',undefined,'d-user-assignments');assignments.append(wrap('Site',site),wrap('Department',dept));form.append(grid,el('p','* At least one of First name or Last name is required for each user entered.','d-required-note'),assignments);
  return ()=>{let next=records;for(const inputs of rows){const data=Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.value.trim()]));if(!Object.values(data).some(Boolean))continue;next=upsertRecord(next,'users',{...blankRecord('users'),...data,siteId:site.value,departmentId:dept.value})}if(next===records)throw Error('Enter at least one user');return next};
 },commit);
}
function bulkEditUsers(records,ids,commit){
 openDialog('Edit selected users',form=>{
  const site=selectRef(records,'siteId',''),dept=selectRef(records,'departmentId',''),applySite=el('input'),applyDept=el('input');
  applySite.type=applyDept.type='checkbox';site.disabled=dept.disabled=true;
  applySite.addEventListener('change',()=>site.disabled=!applySite.checked);applyDept.addEventListener('change',()=>dept.disabled=!applyDept.checked);
  form.append(wrap('Change site',applySite),wrap('Site',site),wrap('Change department',applyDept),wrap('Department',dept));
  return ()=>{if(!applySite.checked&&!applyDept.checked)throw Error('Select a field to change');return updateUsers(records,records.users.filter(u=>ids.has(u.id)).map(u=>({...u,...(applySite.checked?{siteId:site.value}:{}),...(applyDept.checked?{departmentId:dept.value}:{})})))};
 },commit);
}
export function renderRecords(container,records,type,commit,notify){
 const shell=el('section',undefined,'d-records');const toolbar=el('div',undefined,'d-record-toolbar');const search=el('input');search.type='search';search.placeholder='Search '+type;search.setAttribute('aria-label','Search '+type);const state=viewState[type];search.value=state.query;const selected=new Set();
 toolbar.append(search);
 if(type==='users'){toolbar.append(button('Import CSV',()=>csvImport(records,commit)),button('Paste Excel rows',()=>bulk(records,commit)),button('Add 5 users',()=>addUsers(records,5,commit)),button('Add user',()=>addUsers(records,1,commit),'d-primary'))}
 else if(type==='handsets'){toolbar.append(button('Add 5 handsets',()=>addFiveHandsets(records,commit)),button('Add handset',()=>edit(records,type,null,commit),'d-primary'))}
 else if(type==='departments'){
  toolbar.append(button('Copy from Sites',()=>{try{if(!records.sites.length){notify('Add a site before copying from Sites.');return}const result=copySitesToDepartments(records);if(!result.created){notify('Every site already has a corresponding department.');return}if(!confirm('Copy '+result.created+' site'+(result.created===1?'':'s')+' into departments? Existing site-linked departments will be left unchanged.'))return;commit(result.records);notify(result.created+' departments copied from Sites.')}catch(e){notify('Copy from Sites failed: '+e.message,true)}}),button('Add department',()=>edit(records,type,null,commit),'d-primary'))
 }else toolbar.append(button('Add '+singular[type],()=>edit(records,type,null,commit),'d-primary'));
 shell.append(toolbar);
 const tableArea=el('div',undefined,'d-record-table-wrap');const pager=el('div',undefined,'d-record-pager');shell.append(tableArea,pager);
 function draw(){
  tableArea.replaceChildren();pager.replaceChildren();
  const filtered=records[type].filter(row=>columns[type].some(key=>valueOf(records,row,key).toLowerCase().includes(state.query.trim().toLowerCase())));
  const pages=Math.max(1,Math.ceil(filtered.length/20));state.page=Math.max(0,Math.min(state.page,pages-1));
  if(!filtered.length)tableArea.append(el('p',records[type].length?'No matching records.':'No '+type+' added yet.','d-empty'));
  else{
   const table=el('table',undefined,'d-record-table'+(type==='users'?' d-live-users':'')),thead=el('thead'),header=el('tr');
   const pageRows=filtered.slice(state.page*20,(state.page+1)*20);
   if(type==='users'){const th=el('th'),all=el('input');all.type='checkbox';all.setAttribute('aria-label','Select all users on this page');all.checked=pageRows.every(r=>selected.has(r.id));all.indeterminate=!all.checked&&pageRows.some(r=>selected.has(r.id));all.addEventListener('change',()=>{for(const r of pageRows)all.checked?selected.add(r.id):selected.delete(r.id);draw()});th.append(all);header.append(th)}
   for(const key of columns[type])header.append(el('th',labels[key]));header.append(el('th','Actions','d-record-actions'));thead.append(header);table.append(thead);
   const body=el('tbody');for(const row of filtered.slice(state.page*20,(state.page+1)*20)){
    const tr=el('tr');
    if(type==='users'){const td=el('td'),check=el('input');check.type='checkbox';check.checked=selected.has(row.id);check.setAttribute('aria-label','Select '+userName(row));check.addEventListener('change',()=>{check.checked?selected.add(row.id):selected.delete(row.id);draw()});td.append(check);tr.append(td)}
    for(const key of columns[type]){
     const td=el('td');
     if(type==='users'){
      const input=refs[key]?selectRef(records,key,row[key]):el('input');
      if(!refs[key]){input.value=row[key];input.maxLength=200;if(key==='email')input.type='email';if(key==='mobile')input.type='tel'}
      input.setAttribute('aria-label',userName(row)+' '+labels[key]);
      input.addEventListener('change',()=>{const current=records.users.find(u=>u.id===row.id);try{const next=upsertRecord(records,'users',{...current,[key]:input.value.trim()});commit(next,false);records=next;input.value=next.users.find(u=>u.id===row.id)[key]}catch(e){input.value=current[key];notify('Change rejected: '+e.message,true)}});
      td.append(input);
     }else td.textContent=valueOf(records,row,key)||'—';
     tr.append(td)
    }
    const actions=el('td',undefined,'d-record-actions');const group=el('div',undefined,'d-row-actions');group.append(actionIcon('Edit '+singular[type],'m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z',()=>edit(records,type,records[type].find(r=>r.id===row.id),commit)),actionIcon('Delete '+singular[type],'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7',()=>{if(!confirm('Delete this '+singular[type]+'?'))return;try{commit(deleteRecord(records,type,row.id))}catch(ex){notify('Cannot delete: '+ex.message,true)}},'d-delete'));actions.append(group);tr.append(actions);body.append(tr)
   }table.append(body);tableArea.append(table);
  }
  const prev=button('Previous',()=>{state.page--;draw()}),next=button('Next',()=>{state.page++;draw()});prev.disabled=state.page===0;next.disabled=state.page>=pages-1;
  const count=type==='handsets'?' · '+records.handsets.reduce((n,r)=>n+r.quantity,0)+' devices total':'';
  pager.append(el('span',filtered.length+' of '+records[type].length+' records'+count),prev,el('span',(state.page+1)+' / '+pages),next);if(type==='users'){const b=button('Edit selected ('+selected.size+')',()=>bulkEditUsers(records,selected,commit));b.disabled=!selected.size;const remove=button('Delete',()=>{if(!selected.size)return;if(!confirm('Delete '+selected.size+' selected user'+(selected.size===1?'':'s')+'? This cannot be undone.'))return;try{const next=bulkDeleteUsers(records,[...selected]);commit(next);selected.clear()}catch(e){notify('Cannot delete selected users: '+e.message,true)}} ,'d-button d-delete');remove.disabled=!selected.size;pager.append(b,remove)}
 }
 search.addEventListener('input',()=>{state.query=search.value;state.page=0;draw()});draw();container.append(shell);
}
