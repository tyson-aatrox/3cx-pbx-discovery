import {approvalStatus,compareApproval,displayValue,recordApproval,withdrawApproval,buildCustomerChanges} from './discovery-approval.js?v=5.1.44';
import {parseProject} from './project-model.js?v=5.1.44';
import {buildHandover} from './discovery-handover.js?v=5.1.44';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function button(label,fn,primary=false){const b=el('button',label,primary?'d-primary':'d-button');b.type='button';b.onclick=fn;return b}
const statuses={pending:'Awaiting approval',approved:'Approved',changed:'Changes require approval',withdrawn:'Approval withdrawn'};
const statusText=status=>statuses[status.state];
const approvalDate=a=>a.approvalDate.split('-').reverse().join('/');
function badge(status){const b=el('span',statusText(status),'d-approval-status');b.dataset.state=status.state;return b}
function localDate(){const now=new Date(),pad=n=>String(n).padStart(2,'0');return now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())}
function field(form,label,{type='text',value='',max=200,placeholder=''}={}){
 const input=el(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;else input.rows=3;
 input.value=value;input.required=true;input.maxLength=max;input.placeholder=placeholder;
 if(type==='date')input.max=localDate();
 const wrap=el('label',undefined,'d-field');wrap.append(el('span',label),input);form.append(wrap);return input;
}
function modal(title,description,build,submitLabel,apply){
 const dialog=el('dialog',undefined,'d-record-dialog d-approval-dialog'),form=el('form'),error=el('p','','d-error');
 error.setAttribute('role','alert');form.append(el('h2',title),el('p',description,'d-approval-muted'));
 const read=build(form),actions=el('div',undefined,'d-dialog-actions'),submit=el('button',submitLabel,'d-primary');
 submit.type='submit';actions.append(button('Cancel',()=>dialog.close()),submit);form.append(error,actions);
 form.onsubmit=e=>{e.preventDefault();try{apply(read());dialog.close()}catch(err){error.textContent=err.message}};
 dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
}
function openApproval(project,commit){
 modal('Record customer approval','Record the customer’s confirmation of the handover for saved revision '+project.revision+'. The full requirements will be preserved for engineering. This is an internal record, not an electronic signature.',form=>{
  const approver=field(form,'Approved by',{placeholder:'Customer representative'});
  const approvalDate=field(form,'Approval date',{type:'date',value:localDate()});
  const recordedBy=field(form,'Recorded by',{placeholder:'Aatrox team member'});
  const reference=field(form,'Approval evidence / reference',{type:'textarea',max:1000,placeholder:'Email, project ticket or meeting reference'});
  const label=el('label',undefined,'d-approval-confirm'),checkbox=el('input');checkbox.type='checkbox';checkbox.required=true;
  label.append(checkbox,el('span','I have verified that the customer approved this exact saved revision.'));form.append(label);
  return ()=>({approver:approver.value,approvalDate:approvalDate.value,recordedBy:recordedBy.value,reference:reference.value,confirmed:checkbox.checked});
 },'Customer Approved',details=>commit(recordApproval(project,details),'Customer approval recorded.'));
}
function openWithdrawal(project,commit){
 modal('Withdraw customer approval','The original approval and snapshot will be retained. This marks the design as requiring approval again.',form=>{
  const recordedBy=field(form,'Recorded by'),reason=field(form,'Reason',{type:'textarea',max:1000});
  return ()=>({recordedBy:recordedBy.value,reason:reason.value});
 },'Withdraw approval',details=>commit(withdrawApproval(project,details),'Customer approval withdrawn.'));
}
export function renderApprovalOverview(container,project){
 const status=approvalStatus(project),card=el('section',undefined,'d-approval-overview'),left=el('div'),link=el('a','Manage approval','d-approval-link');
 left.append(el('strong','Customer approval'),badge(status));
 if(status.latest)left.append(el('span','Revision '+status.latest.snapshot.revision+' · '+approvalDate(status.latest),'d-approval-muted'));
 link.href='#review';card.append(left,link);container.append(card);
}
export function renderApprovalPanel(container,project,report,{prepare,commit,preview,exportSnapshot}){
 const status=approvalStatus(project),card=el('section',undefined,'d-approval-panel'),head=el('div',undefined,'d-approval-header'),title=el('div',undefined,'d-approval-title');
 title.append(el('h2','Customer approval'),badge(status));head.append(title);
 const record=button('Customer Approved',()=>{const saved=prepare();if(saved)openApproval(saved,commit)},true);
 record.disabled=!report.ready||status.state==='approved';
 const actions=el('div',undefined,'d-approval-actions');actions.append(record);head.append(actions);card.append(head);
 if(!report.ready)card.append(el('p','Resolve outstanding blockers and complete consultation before recording approval.','d-approval-muted'));
 if(status.state==='pending')card.append(el('p','Record the customer’s approval of the saved design to establish a baseline for engineering and future changes.','d-approval-muted'));
 if(!status.latest){container.append(card);return}
 const latest=status.latest;
 if(status.state==='changed')card.append(el('p','The current requirements differ from approved revision '+latest.snapshot.revision+'. Review the changes and obtain updated approval.','d-approval-warning'));
 if(status.state==='withdrawn')card.append(el('p','The latest approval was withdrawn. Record a new approval before handing requirements to engineering.','d-approval-warning'));
 if(status.state==='approved')card.append(el('p','The current requirements match the approved design.','d-approval-muted'));
 const history=el('div',undefined,'d-approval-history'),historyLabel=el('label',undefined,'d-field'),select=el('select');select.setAttribute('aria-label','Approved revision to compare');
 for(const a of [...project.approvals].reverse()){const option=el('option','Revision '+a.snapshot.revision+' · '+approvalDate(a)+' · '+a.approver+(a.withdrawal?' (withdrawn)':''));option.value=a.id;select.append(option)}
 select.value=latest.id;historyLabel.append(el('span','Compare with approved revision'),select);history.append(historyLabel);card.append(history);
 const content=el('div',undefined,'d-approval-content');card.append(content);
 function refresh(){
  const selected=project.approvals.find(a=>a.id===select.value)||latest,comparison=compareApproval(project,selected);
  content.replaceChildren();
  const metadata=el('dl',undefined,'d-approval-meta');
  for(const [k,v] of [['Approved revision',String(selected.snapshot.revision)],['Approved by',selected.approver],['Approval date',approvalDate(selected)],['Recorded by',selected.recordedBy],['Evidence reference',selected.reference]]){const cell=el('div');cell.append(el('dt',k),el('dd',v));metadata.append(cell)}
  content.append(metadata);
  if(selected.withdrawal){const w=el('p','Withdrawn by '+selected.withdrawal.recordedBy+': '+selected.withdrawal.reason,'d-approval-warning');content.append(w)}
  const controls=el('div',undefined,'d-approval-actions');
  controls.append(button('View approved handover',()=>preview(buildHandover(parseProject(JSON.stringify(selected.snapshot)),'customer'))));
  const compare=button('Customer change summary',()=>{const saved=prepare();if(saved)preview(buildCustomerChanges(saved,selected))},true);
  controls.append(compare);
  const exportButton=button('Export approved revision '+selected.snapshot.revision+' (JSON)',()=>exportSnapshot(selected));
  // Only the latest non-withdrawn baseline is eligible for engineering handoff.
  exportButton.disabled=selected.id!==latest.id||!!selected.withdrawal;
  controls.append(exportButton);
  if(selected.id===latest.id&&!selected.withdrawal)controls.append(button('Withdraw approval',()=>{const saved=prepare();if(saved)openWithdrawal(saved,commit)}));
  content.append(controls);
  content.append(el('p','Approved revision JSON is the Builder-compatible requirements file. Full project Export retains approval history.','d-approval-muted'));
  const metrics=el('div',undefined,'d-approval-metrics');
  for(const [label,value] of [['Customer-facing changes',comparison.customer.length],['Requirements changed',comparison.engineering.length]]){const m=el('div');m.append(el('strong',String(value)),el('span',label));metrics.append(m)}
  content.append(metrics);
  const detail=el('details',undefined,'d-approval-diff');detail.append(el('summary','View requirements comparison'));
  const filter=el('select');filter.setAttribute('aria-label','Comparison audience');for(const [v,l] of [['customer','Customer-facing changes'],['engineering','All requirements changes']]){const o=el('option',l);o.value=v;filter.append(o)}
  const search=el('input');search.type='search';search.placeholder='Search changes';search.setAttribute('aria-label','Search changes');
  const bar=el('div',undefined,'d-approval-actions');bar.append(filter,search);
  const body=el('div',undefined,'d-approval-results');detail.append(bar,body);content.append(detail);
  let page=0;
  function draw(){
   body.replaceChildren();
   const list=(filter.value==='engineering'?comparison.engineering:comparison.customer).filter(c=>(c.name+' '+c.category+' '+c.type+' '+JSON.stringify(c.details)).toLowerCase().includes(search.value.trim().toLowerCase()));
   const pages=Math.max(1,Math.ceil(list.length/15));page=Math.min(page,pages-1);
   if(!list.length){body.append(el('p','No matching changes.','d-approval-muted'));return}
   for(const c of list.slice(page*15,(page+1)*15)){
    const item=el('article',undefined,'d-approval-change'),heading=el('div',undefined,'d-approval-change-title'),tone=el('span',c.type,'d-approval-change-type');tone.dataset.type=c.type;
    heading.append(tone,el('strong',c.name),el('span',c.category,'d-approval-muted'));item.append(heading);
    if(filter.value==='engineering')item.append(el('p',c.details.join(', '),'d-approval-muted'));
    else for(const d of c.details){
     const row=el('div',undefined,'d-approval-change-values');row.append(el('strong',d.field),el('div',displayValue(d.before),'d-approval-before'),el('div',displayValue(d.after),'d-approval-after'));item.append(row)
    }
    body.append(item);
   }
   if(pages>1){const pager=el('div',undefined,'d-record-pager'),prev=button('Previous',()=>{page--;draw()}),next=button('Next',()=>{page++;draw()});prev.disabled=page===0;next.disabled=page>=pages-1;pager.append(el('span','Page '+(page+1)+' of '+pages),prev,next);body.append(pager)}
  }
  filter.onchange=search.oninput=()=>{page=0;draw()};draw();
 }
 select.onchange=refresh;refresh();container.append(card);
}
