import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=n=>readFileSync(new URL('../public/'+n,import.meta.url),'utf8');
test('Required indicators follow native required and semantic marker attributes with light/dark colours',()=>{
 const css=file('discovery-finish.css');
 assert.ok(css.includes(':required:not(:disabled):not([readonly])'));
 assert.ok(css.includes('[data-required-field]:not([readonly]):not(:disabled)'));
 assert.ok(css.includes('content:" *";color:var(--discovery-required)'));
 assert.ok(css.includes('--discovery-required:#dc2626'));
 assert.ok(css.includes('--discovery-required:#ff7078'));
});
test('Existing mandatory call-flow values and handover requirements are marked; extensions remain optional',()=>{
 const js=file('discovery-flow-editor.js');
 for(const id of ['flowDepartmentRef','flowDepartmentName','flowUserRef','flowUserName','flowPromptName','flowPromptScript','flowPromptAudio','flowIvrName','flowIvrWelcome','flowIvrTimeout','flowRgName','flowRgDepartment','flowRgSeconds','flowQueueName','flowQueueDepartment','flowQueueRingSeconds','flowQueueMaxWait','flowQueueAnnouncementInterval'])
  assert.match(js,new RegExp('data-required-field="[^"]+" id="'+id+'"'));
 for(const id of ['flowUserNumber','flowIvrNumber','flowRgNumber','flowQueueNumber','flowQueueIntro','flowQueueMusic'])assert.doesNotMatch(js,new RegExp('data-required-field="[^"]+" id="'+id+'"'));
 assert.ok(js.includes('Either announcement wording or an audio reference is required for handover'));
});
