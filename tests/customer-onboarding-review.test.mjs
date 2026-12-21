import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createUserSelection} from '../public/customer-onboarding-review.js';
import {mapCustomerOnboardingData,parseCustomerOnboardingWorkbook} from '../public/customer-onboarding-import.js';
const users=Array.from({length:45},(_,i)=>({firstName:'User',lastName:String(i),departmentName:i%2?'Sales':'Accounts',email:'',mobile:'',extension:String(100+i),siteName:'HQ',departmentSiteName:'HQ'}));
test('user selection persists across searches and select-all applies to all matching users',()=>{
 const s=createUserSelection(users);assert.equal(s.count,45);s.set(0,false);assert.equal(s.count,44);assert.equal(s.matching('sales').length,22);
 s.setMatching('sales',false);assert.equal(s.count,22);assert.equal(s.has(1),false);assert.equal(s.has(2),true);
 s.setMatching('sales',true);assert.equal(s.count,44);assert.equal(s.has(0),false);s.setMatching('',false);assert.equal(s.count,0);s.setMatching('',true);assert.equal(s.count,45);
});
test('filtering imported users preserves all other workbook requirements',()=>{
 const data={customer:{name:'Example'},sites:[{name:'HQ',key:'hq',address:''}],departments:[{name:'Sales',siteName:'HQ'},{name:'Accounts',siteName:'HQ'}],users,warnings:[],counts:{sites:1,departments:2,users:45,schedules:0}};
 const s=createUserSelection(users);s.setMatching('',false);s.set(1,true);
 const filtered=s.selectedData(data);assert.equal(data.users.length,45);assert.equal(filtered.counts.users,1);assert.deepEqual(filtered.departments,data.departments);
 const mapped=mapCustomerOnboardingData(filtered);assert.equal(mapped.records.users.length,1);assert.equal(mapped.records.users[0].departmentId,mapped.records.departments[0].id);assert.equal(mapped.records.sites.length,1);assert.equal(mapped.records.departments.length,2);
});
test('approved download asset parses and both entry pages expose download and import',async()=>{
 const asset=readFileSync(new URL('../public/Aatrox-Customer-Onboarding-v1.3.xlsx',import.meta.url));const parsed=await parseCustomerOnboardingWorkbook(asset);assert.equal(parsed.counts.users,0);
 const shell=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
 for(const name of ['index.html','discovery.html']){const html=readFileSync(new URL('../public/'+name,import.meta.url),'utf8');assert.match(html,/assets\/discovery-react\.js/)}
 assert.match(shell,/id="downloadCustomerWorkbook"/);assert.match(shell,/id="importCustomerWorkbook"/);
 const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');assert.ok(js.includes('mapCustomerOnboardingData(userReview.selectedData(data))'));assert.ok(js.includes("a.download='Aatrox-Customer-Onboarding-v1.3.xlsx'"));
});
