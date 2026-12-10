import {supportedHandsets} from './handset-model.js';
export const layouts={'Yealink|T53W':{capacity:21,perPage:7,physical:8},'Yealink|T54W':{capacity:27,perPage:9,physical:10},'Yealink|T46U':{capacity:27,perPage:9,physical:10}};
export const keyTypes=['None','Line','BLF','Speed Dial','Custom Speed Dial','Shared Parking','Queue Login','Queue Logout','Change Status'];
export const blankBLF=()=>({templates:[],assignments:[]});
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const str=(v,n)=>typeof v==='string'&&v.length<=n;
export const emptyKey=()=>({type:'None',label:'',target:''});
export function blankTemplate(name,make,model,id=crypto.randomUUID()){
 const layout=layouts[make+'|'+model];
 return {id,name:name.trim(),make,model,keys:Array.from({length:layout?.capacity||1},emptyKey)};
}
export function validateBLF(blf,records){
 if(!exact(blf,['templates','assignments'])||!Array.isArray(blf.templates)||!Array.isArray(blf.assignments)||blf.templates.length>200||blf.assignments.length>1000)return ['Invalid BLF collections'];
 const errors=[],ids=new Set(),names=new Set(),users=new Set(records.users.map(u=>u.id));
 for(const t of blf.templates){
  if(!exact(t,['id','name','make','model','keys'])||!uuid(t.id)||!str(t.name,200)||!t.name.trim()||!str(t.make,100)||!str(t.model,100)||!Array.isArray(t.keys)||!t.keys.length||t.keys.length>100){errors.push('Invalid BLF template');continue}
  if(ids.has(t.id)||names.has(t.name.trim().toLowerCase()))errors.push('Duplicate BLF template');ids.add(t.id);names.add(t.name.trim().toLowerCase());
  const layout=layouts[t.make+'|'+t.model],soft=t.make==='Softclient'&&t.model==='';if(!soft&&!supportedHandsets[t.make]?.includes(t.model))errors.push('Unsupported handset model');
  if(layout&&t.keys.length>layout.capacity)errors.push('Template exceeds model capacity');
  for(const k of t.keys){
   if(!exact(k,['type','label','target'])||!keyTypes.includes(k.type)||!str(k.label,200)||!str(k.target,200)){errors.push('Invalid BLF key');continue}
   if(k.type==='None'&&(k.label||k.target))errors.push('Unassigned key must be empty');
   if(['BLF','Speed Dial'].includes(k.type)&&!users.has(k.target))errors.push('BLF destination user is missing');
   if(k.type==='Custom Speed Dial'&&!/^[+*#0-9]+$/.test(k.target))errors.push('Enter a valid dial string');
   if(['Line','Queue Login','Queue Logout'].includes(k.type)&&k.target)errors.push('This action does not require a destination');
   if(k.type==='Change Status'&&!['Available','Away','Do Not Disturb','Lunch','Business Trip'].includes(k.target))errors.push('Select a presence profile');
   if(k.type==='Shared Parking'&&!/^SP[0-9]+$/.test(k.target))errors.push('Enter a shared parking slot (SP followed by a number)');
  }
 }
 const assigned=new Set();for(const a of blf.assignments){if(!exact(a,['userId','templateId'])||!users.has(a.userId)||!ids.has(a.templateId)||assigned.has(a.userId))errors.push('Invalid or duplicate BLF assignment');else assigned.add(a.userId)}
 return errors;
}
export function assignBLF(blf,userId,templateId){
 return {...blf,assignments:[...blf.assignments.filter(a=>a.userId!==userId),...(templateId?[{userId,templateId}]:[])]};
}
export function compatibility(template,handset){
 const layout=layouts[handset.make+'|'+handset.model];if(!layout)return 'Layout not yet verified';
 const excess=template.keys.slice(layout.capacity).filter(k=>k.type!=='None').length;
 return excess?excess+' configured keys exceed capacity':'';
}
