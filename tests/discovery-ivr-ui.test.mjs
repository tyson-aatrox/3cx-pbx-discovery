import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const editor=readFileSync(new URL('../public/discovery-flow-editor.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery-flow.css',import.meta.url),'utf8');
const model=readFileSync(new URL('../public/live-flow-draft-model.js',import.meta.url),'utf8');

test('Digital Receptionist inspector exposes the consultation fields and menu option controls',()=>{
 for(const id of ['flowIvrName','flowIvrNumber','flowIvrWelcome','flowIvrRepeat','flowIvrTimeout'])assert.ok(editor.includes(id),id);
 assert.ok(editor.includes('data-ivr-action="add-option"'));
 assert.ok(editor.includes('data-ivr-remove='));
 assert.ok(editor.includes('Menu option / outcome'));
 assert.ok(editor.includes('Routing destinations'));
 assert.ok(editor.includes("n.kind==='ivrs'&&!n.imported?digitalReceptionistSettings"));
});

test('Digital Receptionist menu changes use undoable document commits and prune removed outputs',()=>{
 assert.ok(editor.includes('configureDigitalReceptionist(before,selected,readIvrSettings())'));
 assert.ok(editor.includes('history.importDocument(doc)'));
 assert.ok(editor.includes('refreshIvrRoutingUI()'));
 assert.ok(editor.includes('connection(s) to removed menu options also removed'));
 assert.ok(model.includes("node.row.menuOptions.map(o=>'Key '+o.digit)"));
});

test('Digital Receptionist settings use compact responsive rows and accessible remove controls',()=>{
 assert.ok(css.includes('.flow-ivr-option'));
 assert.ok(css.includes('.flow-ivr-remove'));
 assert.ok(css.includes('@media(max-width:420px)'));
 assert.ok(editor.includes('aria-label="Remove menu option'));
});
