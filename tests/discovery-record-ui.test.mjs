import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../public/discovery-record-ui.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
const handover=readFileSync(new URL('../public/discovery-handover.js',import.meta.url),'utf8');
test('Departments do not expose site relationships or copy-from-sites actions',()=>{
 assert.doesNotMatch(ui,/Copy from Sites|copySitesToDepartments/);
 assert.ok(ui.includes("departments:['name','officeHours']"));
 assert.ok(ui.includes("type==='departments'&&(key==='notes'||key==='siteId')"));
});
test('Users can be bulk deleted using an action labelled Delete',()=>{
 assert.match(ui,/bulkDeleteUsers\(records,\[\.\.\.selected\]\)/);
 assert.match(ui,/const remove=button\('Delete'/);
 assert.match(ui,/Delete '\+selected\.size\+' selected user/);
});
test('Handset Make and Model use standard selects and preserve manual model entry',()=>{
 assert.match(ui,/function handsetMakeModel/);
 assert.match(ui,/const make=el\('select'\),model=el\('select'\),custom=el\('input'\)/);
 assert.match(ui,/Other \/ enter manually/);
 assert.match(ui,/wrap\('Alternative model',custom\)/);
 assert.match(ui,/custom\.required=manual/);
 assert.match(ui,/input\.required=true/);
});
test('Handsets do not expose Site or Quantity on individual add, and Assigned user is required',()=>{
 assert.match(ui,/handsets:\['make','model','quantity','userId'\]/);
 assert.match(ui,/key==='make'\|\|key==='model'\|\|key==='siteId'/);
 assert.match(ui,/key==='quantity'&&\(!row\|\|row\.quantity===1\)/);
 assert.match(ui,/Handset '\+\(i\+1\)\+' · Assigned user/);
 assert.match(ui,/function addFiveHandsets/);
 assert.match(ui,/addHandsets\(records,\{\.\.\.blankRecord\('handsets'\),make:value\.make,model:value\.model\},5,undefined,value\.userIds\)/);
});
test('Handover handset tables omit the obsolete Site field',()=>{
 assert.match(handover,/\['Make','Model','Qty','Assigned user','Notes'\]/);
 assert.doesNotMatch(handover,/\['Make','Model','Qty','Site','Assigned user'/);
});
test('Handset custom model and bulk user controls use consistent form styling',()=>{
 assert.match(css,/\.d-handset-bulk-users/);
 assert.match(css,/\.d-record-dialog \.d-field\[hidden\]\{display:none!important\}/);
});
