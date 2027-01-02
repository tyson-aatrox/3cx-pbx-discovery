
import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {parseCustomerOnboardingWorkbook, mapCustomerOnboardingData} from '../public/customer-onboarding-import.js';

const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const inline = (ref, value) => '<x:c r="' + ref + '" t="inlineStr"><x:is><x:t>' + esc(value) + '</x:t></x:is></x:c>';
const numeric = (ref, value) => '<x:c r="' + ref + '" t="n"><x:v>' + value + '</x:v></x:c>';
const row = (number, cells) => '<x:row r="' + number + '">' + cells.join('') + '</x:row>';
const sheet = rows => '<?xml version="1.0"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>' + rows.join('') + '</x:sheetData></x:worksheet>';

function makeWorkbook(options={}) {
  const partialClosed=!!options.partialClosed, duplicateExtension=!!options.duplicateExtension, unknownSite=!!options.unknownSite, badHours=!!options.badHours, badHeader=!!options.badHeader;
  const instructions = sheet([
    row(4,[inline('A4','Business name'),inline('B4','Example Pty Ltd')]),
    row(5,[inline('A5','Contact name'),inline('B5','Alex Example')]),
    row(6,[inline('A6','Contact email'),inline('B6','alex@example.com')])
  ]);
  const siteHead=['Site Name','Street Address','Suburb','State','Postcode'];
  if(badHeader)siteHead[0]='Location Name';
  const sites = sheet([
    row(4,siteHead.map((v,i)=>inline(String.fromCharCode(65+i)+'4',v))),
    row(5,[inline('A5','Perth HQ'),inline('B5','10 Example Street'),inline('C5','Perth'),inline('D5','WA'),inline('E5','6000')])
  ]);
  const departments = sheet([
    row(4,[inline('A4','Department Name'),inline('B4','Site')]),
    row(5,[inline('A5','Sales'),inline('B5',options.legacyDepartmentSite?'Legacy unknown site':'Perth HQ')]),
    row(6,[inline('A6',options.duplicateDepartment?'Sales':'Accounts'),inline('B6','Perth HQ')])
  ]);
  const userHead=['First Name','Last Name','Email Address','Mobile (Optional)','Site','Department','Extension (Optional)'];
  const users = sheet([
    row(4,userHead.map((v,i)=>inline(String.fromCharCode(65+i)+'4',v))),
    row(5,[inline('A5','Alex'),inline('B5','Example'),inline('C5','alex@example.com'),inline('D5','0412345678'),inline('E5',unknownSite?'Unknown Site':'Perth HQ'),inline('F5','Sales'),inline('G5','101')]),
    row(6,[inline('A6','Sam'),inline('B6','Example'),inline('C6',''),inline('D6',''),inline('E6','Perth HQ'),inline('F6','Accounts'),inline('G6',duplicateExtension?'101':'')])
  ]);
  const dayHeadings=[inline('A3','Department'),inline('B3','Monday'),inline('D3','Tuesday'),inline('F3','Wednesday'),inline('H3','Thursday'),inline('J3','Friday'),inline('L3','Saturday'),inline('N3','Sunday')];
  const timeHeaders=['B','C','D','E','F','G','H','I','J','K','L','M','N','O'];
  const hours = sheet([
    row(3,dayHeadings),
    row(4,[inline('A4','Department')].concat(timeHeaders.map((col,i)=>inline(col+'4',i%2===0?'Start':'End')))),
    row(5,[inline('A5','Sales'),numeric('B5',0.375),numeric('C5',badHours?0.25:0.7083333333),inline('D5','09:00'),inline('E5','17:00'),inline('F5','09:00'),inline('G5','17:00')].concat(
      partialClosed?[inline('L5','Closed')]:[inline('L5','Closed'),inline('M5','Closed')],
      [inline('N5','Closed'),inline('O5','Closed')]
    ))
  ]);
  const sheets=[instructions,sites,departments,users,hours];
  const names=['Instructions','Sites','Departments','Users','Business Hours'];
  const workbook='<?xml version="1.0"?><x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheets>' +
    names.map((name,i)=>'<x:sheet name="' + name + '" sheetId="' + (i+1) + '" r:id="rId' + (i+1) + '"/>').join('') +
    '</x:sheets></x:workbook>';
  const rels='<?xml version="1.0"?><Relationships>' +
    names.map((_,i)=>'<Relationship Id="rId' + (i+1) + '" Target="/xl/worksheets/sheet' + (i+1) + '.xml"/>').join('') +
    '</Relationships>';
  return zip({
    'xl/workbook.xml':workbook,
    'xl/_rels/workbook.xml.rels':rels,
    'xl/worksheets/sheet1.xml':sheets[0],
    'xl/worksheets/sheet2.xml':sheets[1],
    'xl/worksheets/sheet3.xml':sheets[2],
    'xl/worksheets/sheet4.xml':sheets[3],
    'xl/worksheets/sheet5.xml':sheets[4]
  });
}
function zip(files) {
  const locals=[], central=[];
  let offset=0;
  for (const [name,content] of Object.entries(files)) {
    const filename=Buffer.from(name), raw=Buffer.from(content), compressed=deflateRawSync(raw);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);
    local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(filename.length,26);
    locals.push(local,filename,compressed);
    const dir=Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50,0);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);dir.writeUInt16LE(8,10);
    dir.writeUInt32LE(compressed.length,20);dir.writeUInt32LE(raw.length,24);dir.writeUInt16LE(filename.length,28);dir.writeUInt32LE(offset,42);
    central.push(dir,filename);
    offset+=local.length+filename.length+compressed.length;
  }
  const directory=Buffer.concat(central), end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);
  end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,directory,end]);
}

test('imports customer, sites, departments, users and department hours',async()=>{
  const parsed=await parseCustomerOnboardingWorkbook(makeWorkbook());
  assert.deepEqual(parsed.counts,{sites:1,departments:2,users:2,schedules:1});
  assert.deepEqual(parsed.customer,{name:'Example Pty Ltd',contact:'Alex Example',contactEmail:'alex@example.com'});
  assert.equal(parsed.sites[0].address,'10 Example Street, Perth, WA 6000');
  assert.equal(parsed.departments[0].officeHours.days.monday.OfficeStart,'09:00');
  assert.equal(parsed.departments[0].officeHours.days.monday.OfficeEnd,'17:00');
  assert.equal(parsed.departments[0].officeHours.days.saturday.status,'closed');
  assert.equal(parsed.departments[0].officeHours.days.thursday.status,'unknown');
  assert.equal(parsed.departments[1].officeHours.days.monday.status,'unknown');
  assert.equal(parsed.departments[0].officeHours.timezone,'');
  assert.match(parsed.warnings[0],/does not collect time zones/);
  let next=0;
  const mapped=mapCustomerOnboardingData(parsed,{idFactory:()=> '00000000-0000-4000-8000-' + String(++next).padStart(12,'0')});
  assert.equal(mapped.customer.contactEmail,'alex@example.com');
  assert.equal(mapped.records.users[0].mobile,'0412345678');
  assert.equal(mapped.records.users[0].siteId,mapped.records.sites[0].id);
  assert.equal(mapped.records.users[0].departmentId,mapped.records.departments[0].id);
  assert.equal(mapped.records.departments[0].siteId,'');
  assert.equal(mapped.records.departments[0].officeHours.days.saturday.status,'closed');
  assert.deepEqual(mapped.records.handsets,[]);
});
test('blank days remain unknown, not closed',async()=>{
  const parsed=await parseCustomerOnboardingWorkbook(makeWorkbook());
  assert.equal(parsed.departments[0].officeHours.days.thursday.status,'unknown');
});
test('rejects one-sided Closed selections and invalid time order',async()=>{
  await assert.rejects(parseCustomerOnboardingWorkbook(makeWorkbook({partialClosed:true})),/select Closed in both boxes/);
  await assert.rejects(parseCustomerOnboardingWorkbook(makeWorkbook({badHours:true})),/start time must be earlier/);
});
test('rejects unknown site references and duplicate extensions',async()=>{
  await assert.rejects(parseCustomerOnboardingWorkbook(makeWorkbook({unknownSite:true})),/site "Unknown Site" was not found/);
  await assert.rejects(parseCustomerOnboardingWorkbook(makeWorkbook({duplicateExtension:true})),/extension 101 is duplicated/);
});
test('rejects non-workbook files and changed worksheet headings',async()=>{
  await assert.rejects(parseCustomerOnboardingWorkbook(Buffer.from('not an xlsx')),/valid \.xlsx/);
  await assert.rejects(parseCustomerOnboardingWorkbook(makeWorkbook({badHeader:true})),/unexpected heading/);
});
test('legacy department site column does not restrict logical departments; ambiguous names reject',async()=>{
 const parsed=await parseCustomerOnboardingWorkbook(makeWorkbook({legacyDepartmentSite:true}));
 assert.equal(mapCustomerOnboardingData(parsed).records.departments[0].siteId,'');
 assert.ok(parsed.warnings.some(w=>w.includes('independent')));
 await assert.rejects(parseCustomerOnboardingWorkbook(makeWorkbook({duplicateDepartment:true})),/Department names must be unique/);
});
