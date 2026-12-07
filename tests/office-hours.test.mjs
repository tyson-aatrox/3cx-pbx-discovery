import test from 'node:test';
import assert from 'node:assert/strict';
import {DAYS,defaultHours,blankHours,deriveDay,replicateOfficeHours,validateHours,hoursSummary} from '../public/discovery-hours.js';
import {blankRecord} from '../public/discovery-records.js';
import {createProject,parseProject} from '../public/project-model.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('new department weekdays 9–5, weekends closed, no breaks, timezone unspecified',()=>{
 const h=blankRecord('departments',id(1)).officeHours;
 assert.deepEqual(h,defaultHours());assert.equal(h.timezone,'');assert.deepEqual(validateHours(h),[]);
 for(const [key] of DAYS.slice(0,5))assert.deepEqual(h.days[key],{status:'open',OfficeStart:'09:00',OfficeEnd:'17:00',BreakStart:'',BreakEnd:''});
 for(const [key] of DAYS.slice(5))assert.deepEqual(h.days[key],{status:'closed',OfficeStart:'',OfficeEnd:'',BreakStart:'',BreakEnd:''});
 assert.equal(hoursSummary(h),'5 / 7 days open');
});
test('status derived from times; partially entered hours and orphan breaks rejected',()=>{
 const h=defaultHours();h.days.monday=deriveDay({OfficeStart:'',OfficeEnd:'',BreakStart:'',BreakEnd:''});assert.equal(h.days.monday.status,'closed');assert.deepEqual(validateHours(h),[]);
 h.days.monday=deriveDay({OfficeStart:'09:00',OfficeEnd:'',BreakStart:'',BreakEnd:''});assert.ok(validateHours(h).length);
 h.days.monday=deriveDay({OfficeStart:'',OfficeEnd:'',BreakStart:'12:00',BreakEnd:'13:00'});assert.ok(validateHours(h).length);
});
test('replicate arbitrary source to selected days without changing breaks or other days',()=>{
 const h=defaultHours();h.days.tuesday={status:'open',OfficeStart:'08:30',OfficeEnd:'18:00',BreakStart:'12:00',BreakEnd:'13:00'};
 h.days.thursday.BreakStart='12:30';h.days.thursday.BreakEnd='13:30';
 const next=replicateOfficeHours(h,'tuesday',['thursday','saturday']);
 assert.equal(next.days.thursday.OfficeStart,'08:30');assert.equal(next.days.thursday.OfficeEnd,'18:00');assert.equal(next.days.thursday.BreakStart,'12:30');assert.equal(next.days.saturday.status,'open');assert.equal(next.days.saturday.BreakStart,'');assert.deepEqual(next.days.wednesday,h.days.wednesday);assert.equal(h.days.saturday.status,'closed');
});
test('replicating closed day clears office times but prevents orphan break loss',()=>{
 const h=defaultHours();const next=replicateOfficeHours(h,'sunday',['monday']);assert.equal(next.days.monday.status,'closed');
 h.days.monday.BreakStart='12:00';h.days.monday.BreakEnd='13:00';assert.throws(()=>replicateOfficeHours(h,'sunday',['monday']),/break hours/);
 assert.throws(()=>replicateOfficeHours(h,'sunday',['sunday']));assert.throws(()=>replicateOfficeHours(h,'sunday',[]));
});
test('existing schema 3 schedules unchanged on import, including unknown days and custom breaks',()=>{
 const p=createProject(id(1));const h=blankHours();h.timezone='Australia/Perth';h.days.friday={status:'open',OfficeStart:'10:00',OfficeEnd:'15:00',BreakStart:'12:00',BreakEnd:'12:30'};
 p.requirements.records.departments.push({...blankRecord('departments',id(2)),name:'Existing',officeHours:h});
 assert.deepEqual(parseProject(JSON.stringify(p)),p);
});
