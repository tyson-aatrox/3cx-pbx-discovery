import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../public/discovery-telephony-ui.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/discovery.css',import.meta.url),'utf8');
const finishCss=readFileSync(new URL('../public/discovery-finish.css',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const shell=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
const index=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('DID and port tables expose per-record blocker findings and individual override actions',()=>{
 assert.ok(ui.includes("reviewCell(isDid?'did':'port',r.id)"));assert.ok(ui.includes('f.entityType===entityType'));assert.ok(ui.includes('d-tel-finding-status'));assert.ok(ui.includes("finding.overridden?'Revoke':'Override'"));assert.ok(ui.includes('Review status'));
 assert.ok(js.includes('onOverride:openFindingOverride'));assert.ok(js.includes('onRevoke:revokeFindingOverride'));
 assert.ok(finishCss.includes('.d-tel-finding-status[data-status=blocker]'));
});
test('Phone Numbers provides a section-scoped Override all action with a mandatory shared reason',()=>{
 for(const term of ["button('Override all ('+activeFindings.length+')'","review.onOverrideAll?.(activeFindings)"])assert.ok(ui.includes(term),term);
 for(const term of ["function openBulkFindingOverride(findings)","Reason for accepting all exceptions *","Accept all overrides","current.length!==targetIds.size","section==='numbers'","withFindingOverride(candidate,finding,value)"])assert.ok(js.includes(term),term);
 assert.ok(finishCss.includes('.d-findings-override-list'));
});
test('DID table supports select-all-matching with persistent selection across pagination',()=>{
 for(const term of ["const selectedDids=new Set()","Select all matching phone numbers","selectedDids.add(r.id)","selectedDids.delete(r.id)","selectedDids.size+' selected'","button('Bulk edit'","button('Clear selection'","const pageRows=rows.slice(v.page*20,(v.page+1)*20)","for(const row of rows){if(shouldSelect)selectedDids.add(row.id);else selectedDids.delete(row.id)}","selectRow.dataset.didSelectId=r.id","rowCheckbox.checked=selectedDids.has(rowCheckbox.dataset.didSelectId)","selectPage.checked=allSelected","selectPage.indeterminate=someSelected&&!allSelected"])assert.ok(ui.includes(term),term);
});
test('Bulk edit offers no-change department and requirement fields plus a conditional existing-port dropdown',()=>{
 for(const term of ["'__unchanged':'No change'","field('Department',department)","field('Requirement',requirement)","portOptions={'':'Leave unassigned'}","portOptions[port.id]=port.name","requirement.value!=='port'","No existing ports are available","applyBulkEditDids(t,records,ids,changes)"])assert.ok(ui.includes(term),term);
});
test('Bulk selection controls use compact existing builder styling without button shadows',()=>{
 for(const term of ['.d-bulk-selection','.d-tel-select-cell','.d-bulk-port-field','.d-bulk-selection button{box-shadow:none}','.d-tel-select-cell .d-tel-check{font-size:0}'])assert.ok(css.includes(term),term);
});
test('Preview cache versions are aligned across entry pages and the bulk-edit UI modules',()=>{
 assert.ok(shell.includes('Preview 5.1.42'));
 assert.ok(html.includes('discovery.css?v=5.1.32'));assert.ok(shell.includes('/discovery.js?v=5.1.42'));
 assert.ok(index.includes('discovery.css?v=5.1.32'));
 assert.ok(ui.includes("discovery-telephony.js?v=3.3.0"));
 assert.ok(js.includes("discovery-telephony-ui.js?v=5.1.42"));assert.ok(js.includes("engineering-handoff.js?v=5.1.42"));assert.ok(js.includes("discovery-handover.js?v=5.1.42"));
});
