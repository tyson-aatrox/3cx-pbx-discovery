import {DAYS,defaultHours,TIME_FIELDS,deriveDay,copyOfficeHoursGroup} from './discovery-hours.js?v=2.3.0';
import {departmentTimezoneChoices} from './timezone-options.js';
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
export function hoursEditor(parent,initial){
 const h=structuredClone(initial||defaultHours()),section=el('section');section.className='d-hours-editor d-full-field';
 section.append(el('h3','Office hours'));
 const tz=el('select'),empty=el('option','Not specified');empty.value='';tz.append(empty);
 for(const [value,name] of departmentTimezoneChoices(h.timezone)){const o=el('option',name);o.value=value;tz.append(o)}tz.value=h.timezone;
 const label=el('label','Time zone');label.className='d-field';label.append(tz);section.append(label);
 const info=el('details'),summary=el('summary','i');info.className='pbx-info';summary.setAttribute('aria-label','Office hours help');const explanation=el('div','Leave both office time fields blank for a closed day. Tick one source day and select Copy Weekdays or Copy Weekends. Only office start and end are copied; break hours are preserved.');explanation.className='pbx-info-content';info.append(summary,explanation);section.querySelector('h3').append(info);
 const table=el('table');table.className='d-hours-table';const header=el('tr');for(const name of ['Day','Open','Close','Break start','Break end',''])header.append(el('th',name));const head=el('thead');head.append(header);table.append(head);const body=el('tbody');const controls={},checks={};
 function action(text,fn){const b=el('button',text);b.type='button';b.className='d-button';b.addEventListener('click',fn);return b}
 let source='';
 const copyBar=el('div');copyBar.className='d-hours-copy-toolbar';
 const error=el('p');error.className='d-error d-hours-copy-message';error.setAttribute('role','alert');
 const read=()=>({timezone:tz.value,days:Object.fromEntries(DAYS.map(([key])=>[key,deriveDay(Object.fromEntries(Object.entries(controls[key]).map(([field,input])=>[field,input.value])))]))});
 function syncRequired(c){const office=Object.values(c).some(i=>i.value),brk=!!(c.BreakStart.value||c.BreakEnd.value);for(const field of TIME_FIELDS){if(field.startsWith('Office')?office:brk)c[field].dataset.requiredField='paired';else delete c[field].dataset.requiredField}}
 function copy(group){
  try{
   const next=copyOfficeHoursGroup(read(),source,group);
   const keys=(group==='weekdays'?DAYS.slice(0,5):DAYS.slice(5)).map(([key])=>key).filter(key=>key!==source);
   for(const key of keys)for(const field of ['OfficeStart','OfficeEnd'])controls[key][field].value=next.days[key][field];
   for(const key of keys)syncRequired(controls[key]);
   error.textContent='';
  }catch(e){error.textContent=e.message}
 }
 const weekdays=action('Copy Weekdays',()=>copy('weekdays')),weekends=action('Copy Weekends',()=>copy('weekends'));
 const sync=()=>{for(const [key] of DAYS)checks[key].checked=key===source;weekdays.disabled=weekends.disabled=!source;error.textContent=''};
 copyBar.append(weekdays,weekends);section.append(copyBar,error);
 for(const [key,day] of DAYS){
  const row=el('tr'),c={},dayCell=el('td'),dayLabel=el('label'),check=el('input');
  dayLabel.className='d-hours-day';check.type='checkbox';check.setAttribute('aria-label','Select '+day+' as source day');checks[key]=check;
  check.addEventListener('change',()=>{source=check.checked?key:'';sync()});
  dayLabel.append(check,document.createTextNode(day));dayCell.append(dayLabel);row.append(dayCell);
  for(const field of TIME_FIELDS){const i=el('input');i.type='time';i.value=h.days[key][field];i.setAttribute('aria-label',day+' '+field);const cell=el('td');cell.append(i);row.append(cell);c[field]=i}
  const cell=el('td'),clear=action('Clear',()=>{for(const i of Object.values(c))i.value='';syncRequired(c)});clear.setAttribute('aria-label','Clear '+day+' hours');cell.append(clear);row.append(cell);controls[key]=c;syncRequired(c);for(const i of Object.values(c))i.addEventListener('input',()=>syncRequired(c));body.append(row)
 }
 sync();table.append(body);const wrap=el('div');wrap.className='d-record-table-wrap';wrap.append(table);section.append(wrap);parent.append(section);
 return read;
}
