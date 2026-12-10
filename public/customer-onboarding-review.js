const normalize=value=>String(value??'').trim().toLowerCase();
export function createUserSelection(users){
 const selected=new Set(users.map((_,i)=>i));
 const matching=query=>users.map((user,index)=>({user,index})).filter(({user})=>
  [user.firstName,user.lastName,user.email,user.mobile,user.extension,user.siteName,user.departmentName].map(normalize).join(' ').includes(normalize(query)));
 return {
  matching,
  has:index=>selected.has(index),
  get count(){return selected.size},
  set(index,checked){if(Number.isInteger(index)&&index>=0&&index<users.length){checked?selected.add(index):selected.delete(index)}},
  setMatching(query,checked){for(const {index} of matching(query))checked?selected.add(index):selected.delete(index)},
  selectedData(data){const included=data.users.filter((_,i)=>selected.has(i));return {...data,users:included,counts:{...data.counts,users:included.length}}}
 };
}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function button(label,action){const b=el('button',label,'d-button');b.type='button';b.onclick=action;return b}
export function createOnboardingUserReview(users,onChange=()=>{}){
 const selection=createUserSelection(users),element=el('section',undefined,'d-records d-onboarding-users');
 const toolbar=el('div',undefined,'d-record-toolbar'),search=el('input');search.type='search';search.placeholder='Search users';search.setAttribute('aria-label','Search imported users');
 const total=el('span');toolbar.append(search,total);
 const tableWrap=el('div',undefined,'d-record-table-wrap'),pager=el('div',undefined,'d-record-pager');
 element.append(toolbar,tableWrap,pager);
 let page=0;const pageSize=20;
 function draw(){
  const matching=selection.matching(search.value),pages=Math.max(1,Math.ceil(matching.length/pageSize));page=Math.min(Math.max(0,page),pages-1);
  total.textContent=selection.count+' of '+users.length+' selected';
  tableWrap.replaceChildren();pager.replaceChildren();
  if(!matching.length)tableWrap.append(el('p',users.length?'No matching users.':'No users supplied.','d-empty'));
  else{
   const table=el('table',undefined,'d-record-table'),head=el('thead'),header=el('tr'),th=el('th'),all=el('input');
   all.type='checkbox';all.setAttribute('aria-label','Select all matching users');all.title='Select all matching users';
   all.checked=matching.every(({index})=>selection.has(index));all.indeterminate=!all.checked&&matching.some(({index})=>selection.has(index));
   all.onchange=()=>{selection.setMatching(search.value,all.checked);draw()};
   th.append(all);header.append(th);for(const name of ['User','Email','Extension','Site','Department'])header.append(el('th',name));head.append(header);table.append(head);
   const body=el('tbody');
   for(const {user,index} of matching.slice(page*pageSize,(page+1)*pageSize)){
    const row=el('tr'),td=el('td'),check=el('input'),name=[user.firstName,user.lastName].filter(Boolean).join(' ');
    check.type='checkbox';check.checked=selection.has(index);check.setAttribute('aria-label','Include '+name);check.onchange=()=>{selection.set(index,check.checked);draw()};td.append(check);row.append(td);
    for(const value of [name,user.email,user.extension,user.siteName,user.departmentName])row.append(el('td',value||'Not specified'));body.append(row);
   }table.append(body);tableWrap.append(table);
  }
  const previous=button('Previous',()=>{page--;draw()}),next=button('Next',()=>{page++;draw()});previous.disabled=page===0;next.disabled=page>=pages-1;
  pager.append(el('span',matching.length+' matching users'),previous,el('span',(page+1)+' / '+pages),next);
  onChange(selection.count);
 }
 search.oninput=()=>{page=0;draw()};draw();
 return {element,selectedData:data=>selection.selectedData(data)};
}
