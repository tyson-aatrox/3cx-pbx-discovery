import {blankDid,blankPort,putTelephony,removeTelephony,addNumbers,bulkEditDids as applyBulkEditDids,expandNumberRange,parseNumberList,numberKey,PORT_TYPE_LABELS} from './discovery-telephony.js?v=3.3.0';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const requirementLabels={unknown:'Not specified',port:'Port',retain:'Retain',new:'New number'};
const methodLabels={unknown:'Not specified',together:'All together',staged:'Staged migration'};
const views={dids:{query:'',page:0,filter:''},ports:{query:'',page:0}};
let active='dids';
const selectedDids=new Set();
export function resetTelephonyViews(){active='dids';selectedDids.clear();for(const v of Object.values(views)){v.query='';v.page=0}views.dids.filter=''}
export function selectTelephonyView(view){if(Object.hasOwn(views,view))active=view}
function button(label,fn,cls='d-button'){const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b}
function iconButton(label,path,fn,cls=''){const b=button('',fn,'d-record-icon '+cls);b.setAttribute('aria-label',label);b.title=label;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',path);svg.append(p);b.append(svg);return b}
const pencil='m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z',trash='M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7';
function field(label,control,wide=false){const w=el('label',undefined,'d-field'+(wide?' d-full-field':''));w.append(el('span',label),control);return w}
function input(value='',max=200,type='text'){const i=el('input');i.type=type;i.value=value;i.maxLength=max;return i}
function select(options,value=''){const s=el('select');for(const [key,label] of Object.entries(options)){const o=el('option',label);o.value=key;s.append(o)}s.value=value;return s}
function refSelect(records,type,value=''){const options={'':'Not specified'};for(const r of records[type])options[r.id]=r.name;return select(options,value)}
function info(label,help){const d=el('details',undefined,'d-info'),s=el('summary','i');s.setAttribute('aria-label',label);d.append(s,el('p',help));return d}
function checkbox(label,value){const l=el('label',undefined,'d-tel-check'),i=el('input');i.type='checkbox';i.checked=value;l.append(i,document.createTextNode(label));return [l,i]}
function dialog(title,build,apply){
 const d=el('dialog',undefined,'d-record-dialog d-tel-dialog'),f=el('form'),h=el('h2',title),err=el('p','','d-error'),actions=el('div',undefined,'d-dialog-actions');err.setAttribute('role','alert');
 f.append(h);const get=build(f);const save=el('button','Save','d-primary');save.type='submit';actions.append(button('Cancel',()=>d.close()),save);f.append(err,actions);d.append(f);document.body.append(d);
 d.addEventListener('close',()=>d.remove());f.addEventListener('submit',e=>{e.preventDefault();try{apply(get());d.close()}catch(e){err.textContent=e.message}});d.showModal();
}
function didFields(parent,records,draft,batch=false){
 const grid=el('div',undefined,'d-editor-grid'),controls={};parent.append(grid);
 const add=(k,label,i,wide=false)=>{controls[k]=i;grid.append(field(label,i,wide))};
 if(!batch){const n=input(draft.number,40,'tel');n.placeholder='Not allocated for new number';n.addEventListener('blur',()=>{if(n.value.trim())try{n.value=numberKey(n.value)}catch{}});add('number','Phone number',n)}
 const requirement=select(requirementLabels,draft.requirement);requirement.dataset.requiredField='handover';add('requirement','Requirement',requirement);
 if(!batch){const sync=()=>{if(requirement.value==='new')delete controls.number.dataset.requiredField;else controls.number.dataset.requiredField='record'};requirement.addEventListener('change',sync);sync();}
 add('departmentId','Department',refSelect(records,'departments',draft.departmentId));
 add('destination','Intended destination',input(draft.destination),true);
 const checks=el('div',undefined,'d-full-field d-tel-flags');
 for(const [k,label] of [['main','Main business number'],['outboundCallerId','Present as outbound caller ID']]){const [l,c]=checkbox(label,draft[k]);checks.append(l);controls[k]=c}
 grid.append(checks);
 return ()=>Object.fromEntries(Object.entries(controls).map(([k,i])=>[k,i.type==='checkbox'?i.checked:i.value.trim()]));
}
function editDid(t,records,row,commit){
 dialog(row?'Edit number':'Add number',f=>{const draft=row?structuredClone(row):blankDid();const read=didFields(f,records,draft);return ()=>({...draft,...read()})},v=>commit(putTelephony(t,records,'dids',v)));
}
function batchDids(t,records,mode,commit){
 dialog(mode==='range'?'Add number range':'Import numbers',f=>{
  let readNumbers;
  if(mode==='range'){
   const grid=el('div',undefined,'d-editor-grid'),a=input('',40,'tel'),b=input('',40,'tel');a.required=b.required=true;grid.append(field('First number',a),field('Last number',b));f.append(grid);readNumbers=()=>expandNumberRange(a.value.trim(),b.value.trim());
  }else{
   const raw=el('textarea');raw.rows=6;raw.placeholder='One number per line, or CSV with a DID / Phone number column';raw.maxLength=100000;raw.dataset.requiredField='record';
   const file=el('input');file.type='file';file.accept='.csv,.txt,text/csv,text/plain';let generation=0,loading=false,readError='';
   file.addEventListener('change',async()=>{const g=++generation;loading=true;readError='';try{const v=file.files[0];if(v){if(v.size>100000)throw Error('File too large');const content=await v.text();if(g===generation)raw.value=content}}catch(e){if(g===generation)readError=e.message}finally{if(g===generation)loading=false}});
   f.append(field('CSV file',file),field('Numbers / CSV',raw));
   const template=button('Download CSV template',()=>{const u=URL.createObjectURL(new Blob(['Phone number\r\n'],{type:'text/csv'}));const a=el('a');a.href=u;a.download='discovery-dids-template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)});f.append(template);
   readNumbers=()=>{if(loading)throw Error('File is still loading');if(readError)throw Error(readError);return parseNumberList(raw.value)};
  }
  f.append(el('h3','Shared number requirements'));const read=didFields(f,records,blankDid(),true);
  return ()=>({numbers:readNumbers(),defaults:read()});
 },v=>commit(addNumbers(t,records,v.numbers,v.defaults)));
}
function bulkEditDids(t,records,ids,commit){
 dialog('Bulk edit '+ids.length+' phone numbers',f=>{
  const grid=el('div',undefined,'d-editor-grid'),department=select({'__unchanged':'No change','':'Unassigned',...Object.fromEntries(records.departments.map(d=>[d.id,d.name]))},'__unchanged');
  const requirement=select({'__unchanged':'No change',...requirementLabels},'__unchanged');
  grid.append(field('Department',department),field('Requirement',requirement));f.append(grid);
  const portWrap=el('div',undefined,'d-bulk-port-field'),portOptions={'':'Leave unassigned'};
  for(const port of t.ports)portOptions[port.id]=port.name+' · '+PORT_TYPE_LABELS[port.type];
  const port=select(portOptions,'');
  portWrap.append(field('Port',port),el('p',t.ports.length?'Choose an existing port to assign all selected numbers. Leave blank to keep them unassigned.':'No existing ports are available. Create a port under Porting requirements; these numbers will remain unassigned.','d-bulk-port-help'));
  port.disabled=!t.ports.length;portWrap.hidden=true;f.append(portWrap);
  requirement.addEventListener('change',()=>{portWrap.hidden=requirement.value!=='port'});
  f.append(el('p','Only the fields changed above will be applied. Existing values are retained for fields set to No change.','d-bulk-edit-note'));
  return ()=>{const changes={};if(department.value!=='__unchanged')changes.departmentId=department.value;if(requirement.value!=='__unchanged'){changes.requirement=requirement.value;if(requirement.value==='port')changes.portId=port.value}if(!Object.keys(changes).length)throw Error('Choose a department or requirement to update.');return changes};
 },changes=>{
  const next=applyBulkEditDids(t,records,ids,changes),previous=[...selectedDids];selectedDids.clear();
  try{commit(next)}catch(e){for(const id of previous)selectedDids.add(id);throw e}
 });
}
function editPort(t,records,row,commit){
 dialog(row?'Edit port':'Add port',f=>{
  const draft=row?structuredClone(row):blankPort(),grid=el('div',undefined,'d-editor-grid'),controls={};f.append(grid);
  for(const [k,label,max] of [['name','Port name',200],['provider','Current provider',200],['accountNumber','Account number',200],['accountHolder','Account holder',200],['serviceAddress','Service address',500]]){
   const i=input(draft[k],max);if(k==='name')i.required=true;controls[k]=i;grid.append(field(label,i,k==='serviceAddress'));
  }
  controls.type=select(PORT_TYPE_LABELS,draft.type);grid.append(field('Porting type',controls.type));
  controls.preferredDate=input(draft.preferredDate,10,'date');grid.append(field('Preferred porting date',controls.preferredDate));
  controls.method=select(methodLabels,draft.method);grid.append(field('Porting method',controls.method));
  controls.dependencies=el('textarea');controls.dependencies.value=draft.dependencies;controls.dependencies.maxLength=2000;controls.dependencies.rows=3;grid.append(field('Associated services / dependencies',controls.dependencies,true));
  const own=new Set(draft.didIds),reserved=new Map();
  for(const g of t.ports)if(g.id!==draft.id)for(const id of g.didIds)reserved.set(id,g.name);
  const portDids=t.dids.filter(d=>d.requirement==='port'&&d.number),chosen=new Set(own);
  const selection=el('section',undefined,'d-port-selection'),title=el('h3','Numbers to port'),toolbar=el('div',undefined,'d-record-toolbar'),search=input('',200,'search'),list=el('div',undefined,'d-port-list'),count=el('span',undefined,'d-port-count');
  title.dataset.requiredLabel='handover';search.placeholder='Search numbers';search.setAttribute('aria-label','Search numbers to port');
  function filtered(){const q=search.value.trim().toLowerCase();return portDids.filter(d=>(d.number+' '+d.destination).toLowerCase().includes(q))}
  function draw(){list.replaceChildren();count.textContent=chosen.size+' selected';const rows=filtered();
   if(!rows.length)list.append(el('p',portDids.length?'No matching numbers':'No numbers marked Port. Add them in DID management first.','d-empty'));
   for(const d of rows){const label=d.number+(d.destination?' · '+d.destination:'')+(reserved.has(d.id)?' · Assigned to '+reserved.get(d.id):'');const [l,c]=checkbox(label,chosen.has(d.id));c.disabled=reserved.has(d.id);c.addEventListener('change',()=>{c.checked?chosen.add(d.id):chosen.delete(d.id);count.textContent=chosen.size+' selected'});list.append(l)}
  }
  toolbar.append(search,button('Select all matching',()=>{for(const d of filtered())if(!reserved.has(d.id))chosen.add(d.id);draw()}),button('Clear selection',()=>{chosen.clear();draw()}));search.addEventListener('input',draw);selection.append(title,toolbar,list,count);f.append(selection);draw();
  return ()=>({...draft,...Object.fromEntries(Object.entries(controls).map(([k,i])=>[k,i.value.trim()])),didIds:[...chosen]});
 },v=>commit(putTelephony(t,records,'ports',v)));
}
export function renderTelephony(container,t,records,commit,notify,review={}){
 const root=el('section',undefined,'d-telephony'),tabs=el('div',undefined,'d-tel-tabs'),content=el('div');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Phone number management');
 function render(){
  tabs.replaceChildren();content.replaceChildren();content.id='discovery-telephone-panel';content.setAttribute('role','tabpanel');content.setAttribute('aria-label',active==='dids'?'DID management':'Porting requirements');
  for(const [type,label] of [['dids','DID management'],['ports','Porting requirements']]){
   const b=button(label,()=>{active=type;render()},'d-tel-tab');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(type===active));b.tabIndex=type===active?0:-1;b.setAttribute('aria-controls','discovery-telephone-panel');tabs.append(b);
  }
  const type=active,v=views[type],isDid=type==='dids',shell=el('section',undefined,'d-records'),toolbar=el('div',undefined,'d-record-toolbar'),search=input(v.query,200,'search');
  search.placeholder=isDid?'Search numbers':'Search ports';search.setAttribute('aria-label',search.placeholder);
  toolbar.append(search);let filter;
  if(isDid){filter=select({'':'All requirements',...requirementLabels},v.filter);filter.setAttribute('aria-label','Filter requirement');toolbar.append(filter,button('Import CSV',()=>batchDids(t,records,'csv',commit)),button('Add range',()=>batchDids(t,records,'range',commit)),button('Add number',()=>editDid(t,records,null,commit),'d-primary'))}
  else toolbar.append(button('Add port',()=>editPort(t,records,null,commit),'d-primary'));
  const reviewBar=el('div',undefined,'d-tel-review-bar'),selectionBar=el('div',undefined,'d-bulk-selection');
  const numberFindings=(review.findings||[]).filter(f=>f.section==='numbers'&&f.severity==='blocker'&&f.subject!=='Consultation status');
  const activeFindings=numberFindings.filter(f=>!f.overridden),acceptedFindings=numberFindings.filter(f=>f.overridden);
  if(activeFindings.length){
   reviewBar.append(el('span',activeFindings.length+' outstanding blocker'+(activeFindings.length===1?'':'s')+(acceptedFindings.length?' · '+acceptedFindings.length+' accepted override'+(acceptedFindings.length===1?'':'s'):''),'d-tel-review-summary'));
   reviewBar.append(button('Override all ('+activeFindings.length+')',()=>review.onOverrideAll?.(activeFindings),'d-primary'));
  }else if(acceptedFindings.length)reviewBar.append(el('span','No active blockers · '+acceptedFindings.length+' accepted override'+(acceptedFindings.length===1?'':'s'),'d-tel-review-summary d-tel-review-summary-clear'));
  else reviewBar.append(el('span','No outstanding Phone Numbers blockers.','d-tel-review-summary d-tel-review-summary-clear'));
  const tableWrap=el('div',undefined,'d-record-table-wrap'),pager=el('div',undefined,'d-record-pager');shell.append(toolbar,reviewBar,selectionBar,tableWrap,pager);content.append(shell);
  const dept=id=>records.departments.find(r=>r.id===id)?.name||'—';
  const groupFor=id=>t.ports.find(g=>g.didIds.includes(id))?.name||'—';
  const columns=isDid?['Phone number','Department','Requirement','Destination','Main','Caller ID','Port','Review status']:['Port','Porting type','Provider','Account holder','Numbers','Preferred date','Method','Review status'];
  function cells(r){return isDid?[r.number||'Not allocated',dept(r.departmentId),requirementLabels[r.requirement],r.destination||'—',r.main?'Yes':'—',r.outboundCallerId?'Yes':'—',groupFor(r.id)]:[r.name,PORT_TYPE_LABELS[r.type],r.provider||'—',r.accountHolder||'—',String(r.didIds.length),r.preferredDate||'—',methodLabels[r.method]]}
  function reviewCell(entityType,entityId){
   const td=el('td',undefined,'d-tel-review-cell'),items=(review.findings||[]).filter(f=>f.entityType===entityType&&f.entityId===entityId&&f.severity==='blocker');
   if(!items.length){td.append(el('span','—','d-tel-review-empty'));return td}
   const stack=el('div',undefined,'d-tel-findings');
   for(const finding of items){
    const item=el('div',undefined,'d-tel-finding'),status=el('span',finding.overridden?'Accepted':'Blocker','d-tel-finding-status');
    status.dataset.status=finding.overridden?'accepted':'blocker';
    const detail=el('div',undefined,'d-tel-finding-detail');
    detail.append(el('span',finding.message,'d-tel-finding-message'));
    if(finding.overridden)detail.append(el('small','Reason: '+finding.overrideReason,'d-tel-finding-reason'));
    const action=button(finding.overridden?'Revoke':'Override',()=>finding.overridden?review.onRevoke?.(finding):review.onOverride?.(finding),'d-tel-finding-action');
    item.append(status,detail,action);stack.append(item);
   }
   td.append(stack);return td;
  }
  function renderSelectionBar(){
   selectionBar.replaceChildren();
   if(isDid&&selectedDids.size){
    selectionBar.append(el('span',selectedDids.size+' selected','d-bulk-selected'));
    selectionBar.append(button('Bulk edit',()=>bulkEditDids(t,records,[...selectedDids],next=>commit(next)),'d-primary'));
    selectionBar.append(button('Clear selection',()=>{selectedDids.clear();draw()}));
   }
  }
  function draw(){
   tableWrap.replaceChildren();pager.replaceChildren();
   if(isDid)for(const id of [...selectedDids])if(!t.dids.some(d=>d.id===id))selectedDids.delete(id);
   renderSelectionBar();
   const q=v.query.trim().toLowerCase(),rows=t[type].filter(r=>(!isDid||!v.filter||r.requirement===v.filter)&&cells(r).some(c=>c.toLowerCase().includes(q)));
   const pages=Math.max(1,Math.ceil(rows.length/20));v.page=Math.max(0,Math.min(v.page,pages-1));
   if(!rows.length)tableWrap.append(el('p',t[type].length?'No matching records':isDid?'No numbers added yet.':'No ports added yet.','d-empty'));
   else{
    const table=el('table',undefined,'d-record-table d-tel-table'),head=el('thead'),hr=el('tr');
    const pageRows=rows.slice(v.page*20,(v.page+1)*20);
    if(isDid){
     const all=rows.length>0&&rows.every(r=>selectedDids.has(r.id)),some=rows.some(r=>selectedDids.has(r.id));
     const [selectLabel,selectPage]=checkbox('Select all matching',all);selectPage.indeterminate=some&&!all;selectPage.setAttribute('aria-label','Select all matching phone numbers');
     selectPage.addEventListener('change',()=>{
      const shouldSelect=selectPage.checked;
      for(const row of rows){if(shouldSelect)selectedDids.add(row.id);else selectedDids.delete(row.id)}
      // Update every visible checkbox in place. Do not replace the table while
      // the master checkbox's native change event is still being dispatched.
      for(const rowCheckbox of table.querySelectorAll('tbody input[data-did-select-id]')){
       rowCheckbox.checked=selectedDids.has(rowCheckbox.dataset.didSelectId);
      }
      const allSelected=rows.length>0&&rows.every(row=>selectedDids.has(row.id));
      const someSelected=rows.some(row=>selectedDids.has(row.id));
      selectPage.checked=allSelected;
      selectPage.indeterminate=someSelected&&!allSelected;
      renderSelectionBar();
     });
     const th=el('th');th.className='d-tel-select-cell';th.append(selectLabel);hr.append(th);
    }
    for(const c of columns)hr.append(el('th',c));hr.append(el('th','Actions','d-record-actions'));head.append(hr);table.append(head);const body=el('tbody');
    for(const r of pageRows){
     const tr=el('tr');
     if(isDid){const [selectLabel,selectRow]=checkbox('Select '+(r.number||'unallocated number'),selectedDids.has(r.id));selectRow.dataset.didSelectId=r.id;selectRow.setAttribute('aria-label','Select '+(r.number||'unallocated number'));selectRow.addEventListener('change',()=>{selectRow.checked?selectedDids.add(r.id):selectedDids.delete(r.id);draw()});const td=el('td',undefined,'d-tel-select-cell');td.append(selectLabel);tr.append(td)}
     for(const c of cells(r))tr.append(el('td',c));
     tr.append(reviewCell(isDid?'did':'port',r.id));
     const actions=el('td',undefined,'d-record-actions'),group=el('div',undefined,'d-row-actions');
     group.append(iconButton('Edit',pencil,()=>isDid?editDid(t,records,r,commit):editPort(t,records,r,commit)),iconButton('Delete',trash,()=>{if(!confirm(isDid?'Delete this number?':'Delete this port? Its numbers will remain in DID management.'))return;try{commit(removeTelephony(t,records,type,[r.id]))}catch(e){notify('Cannot delete: '+e.message,true)}},'d-delete'));actions.append(group);tr.append(actions);body.append(tr);
    }
    table.append(body);tableWrap.append(table);
   }
   const prev=button('Previous',()=>{v.page--;draw()}),next=button('Next',()=>{v.page++;draw()});prev.disabled=v.page===0;next.disabled=v.page>=pages-1;pager.append(el('span',rows.length+' of '+t[type].length+' records'),prev,el('span',(v.page+1)+' / '+pages),next);
  }
  search.addEventListener('input',()=>{v.query=search.value;v.page=0;draw()});if(filter)filter.addEventListener('change',()=>{v.filter=filter.value;v.page=0;draw()});
  draw();
  const total=t.dids.filter(d=>d.requirement==='port').length,assigned=t.ports.reduce((sum,g)=>sum+g.didIds.length,0);
  if(!isDid)content.append(el('p',assigned+' of '+total+' numbers marked Port assigned to ports.','d-tel-summary'));
 }
 tabs.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();active=e.key==='Home'?'dids':e.key==='End'?'ports':active==='dids'?'ports':'dids';render();tabs.querySelector('[aria-selected=true]')?.focus()});
 root.append(tabs,content);container.append(root);render();
}
