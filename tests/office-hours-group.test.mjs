import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultHours,copyOfficeHoursGroup} from '../public/discovery-hours.js';
test('copy selected weekday to remaining weekdays only',()=>{
 const h=defaultHours();h.days.wednesday.OfficeStart='08:00';h.days.wednesday.OfficeEnd='16:00';h.days.thursday.BreakStart='12:00';h.days.thursday.BreakEnd='13:00';
 const n=copyOfficeHoursGroup(h,'wednesday','weekdays');
 for(const day of ['monday','tuesday','wednesday','thursday','friday']){assert.equal(n.days[day].OfficeStart,'08:00');assert.equal(n.days[day].OfficeEnd,'16:00')}
 assert.deepEqual(n.days.saturday,h.days.saturday);assert.equal(n.days.thursday.BreakStart,'12:00');assert.equal(h.days.monday.OfficeStart,'09:00');
});
test('copy weekday to weekend only and weekend to other weekend',()=>{
 const h=defaultHours();const n=copyOfficeHoursGroup(h,'monday','weekends');assert.equal(n.days.saturday.OfficeStart,'09:00');assert.equal(n.days.sunday.OfficeEnd,'17:00');
 n.days.saturday.OfficeStart='10:00';const q=copyOfficeHoursGroup(n,'saturday','weekends');assert.equal(q.days.sunday.OfficeStart,'10:00');assert.deepEqual(q.days.monday,h.days.monday);
});
test('invalid selection, invalid source and conflicting breaks rejected atomically',()=>{
 const h=defaultHours();h.days.tuesday.BreakStart='12:00';h.days.tuesday.BreakEnd='13:00';
 assert.throws(()=>copyOfficeHoursGroup(h,'','weekdays'));assert.throws(()=>copyOfficeHoursGroup(h,'monday','all'));assert.throws(()=>copyOfficeHoursGroup(h,'sunday','weekdays'),/break hours/);assert.equal(h.days.tuesday.OfficeStart,'09:00');
});
