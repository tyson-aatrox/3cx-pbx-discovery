import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createProject,parseProject,WORKFLOW_SECTIONS,withFindingOverride} from '../public/project-model.js';
import {blankRecord,upsertRecord} from '../public/discovery-records.js';
import {blankDid,blankPort,putTelephony} from '../public/discovery-telephony.js';
import {makeFlow,configurePrompt,configureDigitalReceptionist,putFlow} from '../public/discovery-flow-model.js';
import {createDraftHistory} from '../public/live-flow-draft-model.js';
import {buildHandover,handoverEmailDraft} from '../public/discovery-handover.js';
import {engineeringReview} from '../public/engineering-handoff.js';
function fixture(){
 const p=createProject(),r=p.requirements;
 r.customer={name:'Example & Company',reference:'00123',contact:'Site Contact',contactNumber:'0400000000'};
 const site={...blankRecord('sites'),name:'Main Office',address:'Example Street',notes:'PRIVATE_SITE_NOTE'};
 const dept={...blankRecord('departments'),name:'Reception',siteId:site.id,notes:'PRIVATE_DEPT_NOTE'};
 dept.officeHours.timezone='Australia/Perth';
 const user={...blankRecord('users'),firstName:'Sample User',extension:'0101',email:'private@example.test',departmentId:dept.id,notes:'PRIVATE_USER_NOTE'};
 for(const [k,row] of [['sites',site],['departments',dept],['users',user],['handsets',{...blankRecord('handsets'),make:'Yealink',model:'T54W',userId:user.id,notes:'PRIVATE_HANDSET_NOTE'}]])r.records=upsertRecord(r.records,k,row);
 const did={...blankDid(),number:'0855500100',requirement:'port',main:true,destination:'PRIVATE_DESTINATION',purpose:'PRIVATE_PURPOSE'};
 r.telephony=putTelephony(r.telephony,r.records,'dids',did);
 r.telephony=putTelephony(r.telephony,r.records,'ports',{...blankPort(),name:'Main port',type:'cat-a',provider:'PRIVATE_CARRIER',accountNumber:'PRIVATE_ACCOUNT',accountHolder:'PRIVATE_HOLDER',serviceAddress:'PRIVATE_SERVICE_ADDRESS',dependencies:'PRIVATE_DEPENDENCY',didIds:[did.id]});
 r.sections.services.notes='PRIVATE_SERVICES';r.sections.actions.notes='PRIVATE_ACTIONS';
 const f=makeFlow(r.records,{name:'Welcome',kind:'prompts',didIds:[did.id]}),h=createDraftHistory(f.doc),end=h.add('hangup',300,200);
 h.importDocument(configurePrompt(h.doc,f.entryId,{name:'Welcome message',script:'Welcome <everyone> & thank you',audioReference:'PRIVATE_AUDIO.wav'}));h.connect(f.entryId,end,'After prompt');
 r.callFlows=putFlow([],r.records,r.telephony,{...f,doc:h.doc});
 return parseProject(JSON.stringify(p));
}
test('Customer handover contains only the client-facing configuration summary',()=>{
 const p=fixture(),{html,filename}=buildHandover(p,'customer');
 assert.equal(filename,'Example-Company-customer-handover-r1.html');
 for(const term of ['Example &amp; Company','Reception','Sample User','T54W','Your proposed phone system','Departments &amp; opening hours','Staff &amp; phones','How incoming calls are answered','Call answering groups','Perth time'])assert.ok(html.includes(term),term);
 for(const term of ['Main Office','0101','Australia/Perth','0855500100','Welcome &lt;everyone&gt; &amp; thank you','PRIVATE_','private@example.test',p.projectId,'Engineering findings','Account number','Component ID','Phone numbers','Porting requirements','BLF templates'])assert.ok(!html.includes(term),term);
 assert.match(html,/not an installed configuration/);
});
test('Engineering document includes detailed notes, carrier information, prompt reference, linked details and findings',()=>{
 const p=fixture(),before=structuredClone(p),{html,filename}=buildHandover(p,'engineering');
 assert.equal(filename,'Example-Company-engineering-handover-r1.html');
 for(const term of ['PRIVATE_SITE_NOTE','PRIVATE_DEPT_NOTE','PRIVATE_USER_NOTE','PRIVATE_HANDSET_NOTE','PRIVATE_ACCOUNT','PRIVATE_CARRIER','PRIVATE_HOLDER','PRIVATE_SERVICE_ADDRESS','PRIVATE_DEPENDENCY','PRIVATE_DESTINATION','PRIVATE_PURPOSE','PRIVATE_SERVICES','PRIVATE_ACTIONS','PRIVATE_AUDIO.wav','private@example.test',p.projectId,'Engineering findings','Deployment permitted','INTERNAL ENGINEERING DOCUMENT'])assert.ok(html.includes(term),term);
 for(const term of ['Component ID','Linked record','Unassigned outputs'])assert.ok(!html.includes(term),term);
 assert.deepEqual(p,before);
});
test('Reports escape all supplied content, contain no executable scripts and retain offline print styling',()=>{
 const p=fixture();
 p.requirements.customer.name='<script>alert(1)</script>';
 for(const audience of ['customer','engineering']){
  const {html}=buildHandover(p,audience);
  assert.ok(!html.includes('<script>'));assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html,/Content-Security-Policy/);assert.match(html,/@media print/);assert.doesNotMatch(html,/<script\b|<link\b|<iframe\b/i);
 }
});
test('Blank valid drafts produce clearly labelled review documents; invalid data and unknown audiences reject',()=>{
 const p=createProject();
 assert.match(buildHandover(p,'customer').html,/Company not specified/);
 assert.match(buildHandover(p,'engineering').html,/Requires attention/);
 assert.throws(()=>buildHandover(p,'invalid'));
 p.handoff.deploymentPermitted=true;assert.throws(()=>buildHandover(p,'customer'),/validation errors/);
});
test('Overview contains analytics while Review contains audience-specific previews and original JSON transfer',()=>{
 const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
 assert.match(js,/if\(page==='overview'\)\{\s*renderApprovalOverview\(c,project\);\s*renderEngineeringReview\(c\);\s*\}else if\(page==='review'\)\{\s*renderHandoverReview\(c\)/);
 assert.match(js,/frame.setAttribute\('sandbox',''\);frame.srcdoc=report.html/);
 assert.match(js,/if\(dirty&&!save\(\{updateStatus:false\}\)\)return;\s*try\{\s*previewHandoverReport\(buildHandover/);
 assert.ok(js.includes('download.onclick=()=>downloadHandover(report)'));
 assert.match(js,/a.download='pbx-project-'\+project.projectId\+'.json'/);
});

test('Engineering document retains the original standalone SVG diagram; customer uses readable routed cards',()=>{
 const p=fixture(),engineering=buildHandover(p,'engineering').html,customer=buildHandover(p,'customer').html;
 const svg=engineering.match(/<svg xmlns="http:\/\/www.w3.org\/2000\/svg" class="handover-diagram"[\s\S]*?<\/svg>/)?.[0];
 assert.ok(svg);
 for(const term of ['ENTRY POINT','Welcome message','End Call','After prompt','marker-end="url(#handover-arrow-0)"','#ec4899','#ef4444'])assert.ok(svg.includes(term),term);
 assert.equal((svg.match(/class="handover-node"/g)||[]).length,2);
 assert.equal((svg.match(/class="handover-edge"/g)||[]).length,1);
 assert.doesNotMatch(svg,/PRIVATE_|private@example.test|data-draft-edit|data-edge-remove|<script/);
 assert.ok(engineering.indexOf(svg)<engineering.indexOf('<th>Outcome</th>'));
 assert.match(engineering,/\.handover-flow-diagram\{break-inside:avoid\}/);
 for(const term of ['Incoming call','Welcome message','Recorded message','After the message','Call ends','class="flow-tree"'])assert.ok(customer.includes(term),term);
 assert.doesNotMatch(customer,/ENTRY POINT|After prompt|PRIVATE_|<svg|<script/);
});
test('Every saved flow gets all three period sections; an empty flow is honestly labelled',()=>{
 const p=fixture(),r=p.requirements;
 const second=makeFlow(r.records,{name:'Another flow',kind:'hangup'});
 const empty={...makeFlow(r.records,{name:'Empty flow',kind:'hangup'}),entryId:'',doc:{nodes:[],edges:[],truncated:false}};
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,second);
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,empty);
 const {html}=buildHandover(p,'customer');
 assert.equal((html.match(/class="period (business|after|holiday)"/g)||[]).length,9);
 assert.equal((html.match(/class="flow-tree"/g)||[]).length,6);
 assert.match(html,/No starting point has been documented/);
});

test('Engineering handover omits internal component IDs and reports only configured unassigned outputs',()=>{
 const p=fixture(),r=p.requirements;
 const f=makeFlow(r.records,{name:'Main menu',kind:'ivrs'}),h=createDraftHistory(f.doc),end=h.add('hangup',300,200);
 const configured=configureDigitalReceptionist(h.doc,f.entryId,{name:'Main menu',number:'800',welcomePrompt:'Welcome',description:'',repeatOnInvalid:true,timeoutSeconds:8,menuOptions:[{digit:'1',label:'Sales'},{digit:'2',label:'Support'}]});
 h.importDocument(configured);h.connect(f.entryId,end,'Key 1');
 r.callFlows=putFlow(r.callFlows,r.records,r.telephony,{...f,doc:h.doc});
 const {html}=buildHandover(p,'engineering');
 assert.ok(!html.includes('Component ID'));assert.ok(!html.includes('Linked record'));
 assert.ok(!html.includes('Key 1, No input, Invalid input, Out of office, Break time, Holidays'));
 assert.match(html,/Unassigned outputs/);
 assert.match(html,/Key 2 – Support/);
 assert.match(html,/No input \(8s timeout\)/);
 assert.doesNotMatch(html,/Invalid input, Out of office|Break time, Holidays/);
});

test('Engineering handover records accepted blocker overrides while customer handover excludes them',()=>{
 const p=fixture();
 for(const key of WORKFLOW_SECTIONS)p.requirements.sections[key].status='complete';
 const dept=p.requirements.records.departments[0];
 for(const day of Object.values(dept.officeHours.days))Object.assign(day,{status:'unknown',OfficeStart:'',OfficeEnd:'',BreakStart:'',BreakEnd:''});
 const blocker=engineeringReview(p).findings.find(f=>f.severity==='blocker'&&f.section==='departments'&&f.message.includes('Office hours are not confirmed'));
 assert.ok(blocker);
 const reason='Customer has confirmed this number will be handled outside the current porting scope.';
 const accepted=withFindingOverride(p,blocker,reason,'2026-12-06T01:30:00.000Z');
 const engineering=buildHandover(accepted,'engineering').html;
 const customer=buildHandover(accepted,'customer').html;
 assert.match(engineering,/Accepted blocker overrides/);
 assert.match(engineering,/Blocker · override accepted/);
 assert.ok(engineering.includes(reason));
 assert.ok(engineering.includes('2026-12-06T01:30:00.000Z'));
 assert.ok(!customer.includes(reason));
 assert.ok(!customer.includes('Accepted blocker overrides'));
});


test('Customer and engineering handover email drafts are audience-specific without revision numbers',()=>{
 const p=fixture(),customer=handoverEmailDraft(p,'customer'),engineering=handoverEmailDraft(p,'engineering');
 assert.equal(customer.pdfFilename,'Example-Company-customer-handover-r1.pdf');
 assert.equal(engineering.pdfFilename,'Example-Company-engineering-handover-r1.pdf');
 assert.match(customer.subject,/Customer handover.*Example & Company.*00123/);
 assert.doesNotMatch(customer.subject,/revision|r1/i);
 assert.match(engineering.subject,/Engineering handover.*Example & Company.*00123/);
 assert.doesNotMatch(engineering.subject,/revision|r1/i);
 assert.match(customer.body,/opening hours.*staff and their assigned phones.*how incoming calls will be answered.*who will receive calls/i);
 assert.doesNotMatch(customer.body,/revision|r1/i);
 assert.doesNotMatch(customer.body,/internal consultation|blockers|accepted exceptions|PRIVATE_/i);
 assert.match(engineering.body,/technical requirements.*porting details.*call-flow diagrams.*engineering findings/i);
 assert.doesNotMatch(engineering.body,/revision|r1/i);
 assert.throws(()=>handoverEmailDraft(p,'unknown'));
});

test('Review handover preview exposes HTML, print-to-PDF and email-draft actions without claiming direct send or attachment',()=>{
 const js=readFileSync(new URL('../public/discovery.js',import.meta.url),'utf8');
 assert.ok(js.includes('printWindow.document.write(report.html)'));
 assert.ok(js.includes('printWindow.print()'));
 assert.ok(js.includes("el('button','Print / Save PDF'"));
 assert.ok(js.includes("el('button','Prepare email'"));
 assert.match(js,/mailto:/);
 assert.match(js,/attach the saved PDF before sending/i);
 assert.ok(js.includes('encodeURIComponent(message.value)'));
 assert.doesNotMatch(js,/Attachment:.*pdfFilename/);
 assert.ok(js.includes('download.onclick=()=>downloadHandover(report)'));
});
