import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const editor=readFileSync(new URL('../public/discovery-flow-editor.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery-flow.css',import.meta.url),'utf8');
const model=readFileSync(new URL('../public/live-flow-draft-model.js',import.meta.url),'utf8');
const ivr=editor.slice(editor.indexOf('function digitalReceptionistSettings'),editor.indexOf('function connectionListHTML'));
test('Digital Receptionist presents ten fixed labelled keys, no add/remove controls or route summary',()=>{
 for(const id of ['flowIvrName','flowIvrNumber','flowIvrWelcome','flowIvrRepeat','flowIvrTimeout'])assert.ok(ivr.includes(id),id);
 assert.ok(ivr.includes('Array.from({length:10}'));
 assert.ok(ivr.includes('aria-label="Menu key '));
 assert.ok(ivr.includes('placeholder="Unused"'));
 assert.doesNotMatch(ivr,/Routing destinations|flowIvrRoutes|data-ivr-remove|add-option|<select/);
 assert.ok(ivr.includes("filter(option=>option.label!=='')"));
});
test('Key changes preserve undoable commits; deleting connected keys requires confirmation',()=>{
 assert.ok(editor.includes('configureDigitalReceptionist(before,selected,readIvrSettings())'));
 assert.ok(editor.includes('history.importDocument(doc)'));
 assert.ok(editor.includes('if(removed&&!window.confirm('));
 assert.ok(model.includes("node.row.menuOptions.map(o=>'Key '+o.digit)"));
});
test('Fixed keypad uses responsive two-column layout',()=>{
 assert.ok(css.includes('.flow-ivr-keypad'));
 assert.ok(css.includes('grid-template-columns:repeat(2,minmax(0,1fr))'));
 assert.ok(css.includes('grid-template-rows:repeat(5,auto)'));
});
