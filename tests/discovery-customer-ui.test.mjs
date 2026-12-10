import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
test('customer details use two-column layout, requested labels and telephone input',()=>{
 assert.ok(js.includes("[['name','Company Name'],['reference','Project Ticket #'],['contact','Site Contact Name'],['contactNumber','Site Contact Number'],['contactEmail','Site Contact Email']]"));
 assert.ok(js.includes("input.type=k==='contactNumber'?'tel':k==='contactEmail'?'email':'text'"));
 assert.ok(js.includes("field(grid,label,input)"));
 assert.match(css,/\.d-customer-grid\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
});
