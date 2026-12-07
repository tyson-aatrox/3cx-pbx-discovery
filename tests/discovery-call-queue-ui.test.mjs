import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const editor=readFileSync(new URL('../public/discovery-flow-editor.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery-flow.css',import.meta.url),'utf8');
const model=readFileSync(new URL('../public/discovery-flow-model.js',import.meta.url),'utf8');
test('Call Queue inspector exposes general, polling, member and caller-experience settings',()=>{
 for(const id of ['flowQueueName','flowQueueNumber','flowQueueDepartment','flowQueueStrategy','flowQueueRingSeconds','flowQueueMaxWait','flowQueueMaxCallers','flowQueueIntro','flowQueueIntroFull','flowQueueMusic','flowQueueComfort','flowQueueComfortInterval','flowQueueAnnouncement','flowQueueAnnouncementInterval','flowQueueWrapUp','flowQueueSla'])assert.ok(editor.includes(id),id);
 assert.ok(editor.includes("n.kind==='queues'&&!n.imported?callQueueSettings"));
 assert.ok(editor.includes('No answer / overflow'));
});
test('Call Queue settings auto-apply through undoable history and member ordering is strategy-aware',()=>{
 assert.ok(editor.includes('configureCallQueue(history.doc,selected,data,graph)'));
 assert.ok(editor.includes('history.importDocument(doc)'));
 assert.ok(editor.includes('queueMemberOrderApplies(data.strategy)'));
 assert.ok(editor.includes('data-member-id='));
 assert.ok(editor.includes("memberChecklist(row,'q',ordered)"));
});
test('Call Queue settings panel has responsive member rows and compact three-column timing fields',()=>{
 assert.ok(css.includes('.flow-member-row'));
 assert.ok(css.includes('.flow-three-fields'));
 assert.ok(css.includes('@media(max-width:420px)'));
});
