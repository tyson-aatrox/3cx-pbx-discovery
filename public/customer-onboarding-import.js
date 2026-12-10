
const DAY_COLUMNS = [
  ['monday', 2, 'Monday'], ['tuesday', 4, 'Tuesday'], ['wednesday', 6, 'Wednesday'],
  ['thursday', 8, 'Thursday'], ['friday', 10, 'Friday'], ['saturday', 12, 'Saturday'],
  ['sunday', 14, 'Sunday']
];
const STATES = new Set(['ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA']);
const text = value => String(value ?? '').replace(/\u00a0/g, ' ').trim();
const norm = value => text(value).toLocaleLowerCase('en-AU');

function u16(bytes, offset) { return bytes[offset] | (bytes[offset + 1] << 8); }
function u32(bytes, offset) { return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0; }
function decodeXml(value) {
  return value.replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function attrs(source) {
  const result = {};
  for (const match of source.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) result[match[1]] = decodeXml(match[2]);
  return result;
}
function xmlText(source) {
  return [...source.matchAll(/<(?:[\w.-]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?t>/g)].map(match => decodeXml(match[1])).join('');
}
function columnNumber(reference) {
  const letters = String(reference).match(/^[A-Z]+/i)?.[0]?.toUpperCase();
  if (!letters) return 0;
  let result = 0;
  for (const char of letters) result = result * 26 + char.charCodeAt(0) - 64;
  return result;
}
function normalisePath(path) {
  const parts = [];
  for (const part of path.replace(/^\//, '').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop(); else parts.push(part);
  }
  return parts.join('/');
}
async function inflateRaw(data) {
  if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot read compressed Excel workbooks. Please use a current version of Chrome or Edge.');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function readZip(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 22 || bytes.length > 5 * 1024 * 1024) throw new Error('Workbook must be a valid .xlsx file smaller than 5 MB.');
  const min = Math.max(0, bytes.length - 22 - 65535);
  let end = -1;
  for (let i = bytes.length - 22; i >= min; i--) if (u32(bytes, i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('This file is not a valid Excel .xlsx workbook.');
  const entryCount = u16(bytes, end + 10), directorySize = u32(bytes, end + 12), directoryOffset = u32(bytes, end + 16);
  if (entryCount > 1000 || directoryOffset + directorySize > bytes.length) throw new Error('The workbook contains an unsupported ZIP structure.');
  const files = new Map();
  let offset = directoryOffset, totalSize = 0;
  for (let i = 0; i < entryCount; i++) {
    if (u32(bytes, offset) !== 0x02014b50) throw new Error('The workbook ZIP directory is damaged.');
    const flags = u16(bytes, offset + 8), method = u16(bytes, offset + 10);
    const compressedSize = u32(bytes, offset + 20), uncompressedSize = u32(bytes, offset + 24);
    const nameLength = u16(bytes, offset + 28), extraLength = u16(bytes, offset + 30), commentLength = u16(bytes, offset + 32);
    const localOffset = u32(bytes, offset + 42);
    if ((flags & 1) || ![0, 8].includes(method) || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) throw new Error('The workbook uses an unsupported or encrypted ZIP entry.');
    const name = new TextDecoder().decode(bytes.slice(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
    if (!name || name.endsWith('/')) continue;
    if (uncompressedSize > 10 * 1024 * 1024 || totalSize + uncompressedSize > 20 * 1024 * 1024) throw new Error('The workbook expands beyond the permitted size.');
    if (u32(bytes, localOffset) !== 0x04034b50) throw new Error('The workbook contains an invalid ZIP entry.');
    const localNameLength = u16(bytes, localOffset + 26), localExtraLength = u16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.slice(dataStart, dataStart + compressedSize);
    const content = method === 0 ? compressed : await inflateRaw(compressed);
    if (content.length !== uncompressedSize) throw new Error('A workbook component could not be decompressed correctly.');
    totalSize += content.length;
    if (/\.(?:xml|rels)$/i.test(name)) files.set(normalisePath(name), new TextDecoder('utf-8', { fatal: true }).decode(content));
  }
  return files;
}
function readSheet(xml, sharedStrings) {
  const rows = new Map();
  for (const rowMatch of xml.matchAll(/<(?:[\w.-]+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w.-]+:)?row>)/g)) {
    const rowAttrs = attrs(rowMatch[1]), rowNumber = Number(rowAttrs.r);
    if (!Number.isInteger(rowNumber) || rowNumber < 1) continue;
    const cells = new Map();
    for (const cellMatch of (rowMatch[2] || '').matchAll(/<(?:[\w.-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w.-]+:)?c>)/g)) {
      const cellAttrs = attrs(cellMatch[1]), col = columnNumber(cellAttrs.r || '');
      if (!col) continue;
      const body = cellMatch[2] || '';
      let value = '';
      if (cellAttrs.t === 'inlineStr') value = xmlText(body);
      else {
        const raw = body.match(/<(?:[\w.-]+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?v>/)?.[1] ?? '';
        if (cellAttrs.t === 's') value = sharedStrings[Number(raw)] ?? '';
        else if (cellAttrs.t === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
        else value = decodeXml(raw);
      }
      cells.set(col, value);
    }
    rows.set(rowNumber, cells);
  }
  return rows;
}
function cell(sheet, row, col) { return text(sheet.get(row)?.get(col) ?? ''); }
function requireHeaders(sheet, row, expected, name) {
  for (let i = 0; i < expected.length; i++) if (cell(sheet, row, i + 1) !== expected[i]) {
    throw new Error(name + ' worksheet has an unexpected heading in row ' + row + '. Please use the Aatrox Customer Onboarding workbook without changing its worksheet names or headings.');
  }
}
function blankHours() {
  return { timezone: '', days: Object.fromEntries(DAY_COLUMNS.map(([key]) => [key, { status: 'unknown', OfficeStart: '', OfficeEnd: '', BreakStart: '', BreakEnd: '' }])) };
}
function timeValue(raw, label) {
  const value = text(raw);
  if (/^([01]?\d|2[0-3]):[0-5]\d$/.test(value)) {
    const [hour, minute] = value.split(':').map(Number);
    return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
  }
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    const fraction = Number(value);
    if (fraction >= 0 && fraction < 1) {
      const minutes = Math.round(fraction * 1440);
      if (minutes < 1440) return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
    }
  }
  throw new Error(label + ' must be a time such as 09:00 or Closed.');
}
function hasAny(values) { return values.some(value => text(value) !== ''); }
function rejectOverflow(sheet, lastRow, lastColumn, name) {
  for (const [row, cells] of sheet) if (row > lastRow && [...cells].some(([column, value]) => column <= lastColumn && text(value))) {
    throw new Error(name + ' worksheet exceeds the template limit of ' + (lastRow - 4) + ' entries.');
  }
}

export async function parseCustomerOnboardingWorkbook(input) {
  const files = await readZip(input);
  const workbookXml = files.get('xl/workbook.xml'), relsXml = files.get('xl/_rels/workbook.xml.rels');
  if (!workbookXml || !relsXml) throw new Error('The workbook is missing its Excel workbook structure. Please use the Aatrox Customer Onboarding .xlsx file.');
  const sharedStrings = [];
  const sharedXml = files.get('xl/sharedStrings.xml');
  if (sharedXml) for (const match of sharedXml.matchAll(/<(?:[\w.-]+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?si>/g)) sharedStrings.push(xmlText(match[1]));
  const relationships = new Map();
  for (const match of relsXml.matchAll(/<(?:[\w.-]+:)?Relationship\b([^>]*)\/?\s*>/g)) {
    const a = attrs(match[1]);
    if (a.Id && a.Target) relationships.set(a.Id, normalisePath(a.Target.startsWith('/') ? a.Target : 'xl/' + a.Target));
  }
  const sheets = new Map();
  for (const match of workbookXml.matchAll(/<(?:[\w.-]+:)?sheet\b([^>]*)\/?\s*>/g)) {
    const a = attrs(match[1]), path = relationships.get(a['r:id']);
    if (a.name && path && files.has(path)) sheets.set(a.name, readSheet(files.get(path), sharedStrings));
  }
  for (const name of ['Instructions', 'Sites', 'Departments', 'Users', 'Business Hours']) if (!sheets.has(name)) {
    throw new Error('The workbook is missing the "' + name + '" worksheet. Please use the Aatrox Customer Onboarding workbook.');
  }
  const instructions = sheets.get('Instructions'), sitesSheet = sheets.get('Sites'), departmentsSheet = sheets.get('Departments'), usersSheet = sheets.get('Users'), hoursSheet = sheets.get('Business Hours');
  requireHeaders(sitesSheet, 4, ['Site Name', 'Street Address', 'Suburb', 'State', 'Postcode'], 'Sites');
  requireHeaders(departmentsSheet, 4, ['Department Name', 'Site'], 'Departments');
  requireHeaders(usersSheet, 4, ['First Name', 'Last Name', 'Email Address', 'Mobile (Optional)', 'Site', 'Department', 'Extension (Optional)'], 'Users');
  requireHeaders(hoursSheet, 3, ['Department', 'Monday', '', 'Tuesday', '', 'Wednesday', '', 'Thursday', '', 'Friday', '', 'Saturday', '', 'Sunday', ''], 'Business Hours');
  for (const [, startCol] of DAY_COLUMNS) {
    if (cell(hoursSheet, 4, startCol) !== 'Start' || cell(hoursSheet, 4, startCol + 1) !== 'End') {
      throw new Error('Business Hours headings have changed. Please use the Aatrox Customer Onboarding workbook.');
    }
  }
  rejectOverflow(sitesSheet, 204, 5, 'Sites');
  rejectOverflow(departmentsSheet, 204, 2, 'Departments');
  rejectOverflow(usersSheet, 504, 7, 'Users');
  rejectOverflow(hoursSheet, 204, 15, 'Business Hours');
  const customer = { name: cell(instructions, 4, 2), contact: cell(instructions, 5, 2), contactEmail: cell(instructions, 6, 2) };
  if (customer.name.length > 200 || customer.contact.length > 200 || customer.contactEmail.length > 200) throw new Error('Customer details must be 200 characters or fewer.');
  if (customer.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.contactEmail)) throw new Error('Instructions: enter a valid Contact email address.');

  const sites = [], siteByName = new Map();
  for (let row = 5; row <= 204; row++) {
    const values = [1, 2, 3, 4, 5].map(col => cell(sitesSheet, row, col));
    if (!hasAny(values)) continue;
    const [name, street, suburb, state, postcode] = values;
    if (!name) throw new Error('Sites row ' + row + ': Site Name is required.');
    if (name.length > 200 || values.some(value => value.length > 200)) throw new Error('Sites row ' + row + ': each field must be 200 characters or fewer.');
    if (state && !STATES.has(state.toUpperCase())) throw new Error('Sites row ' + row + ': select a valid Australian state or territory.');
    const key = norm(name);
    if (siteByName.has(key)) throw new Error('Sites row ' + row + ': "' + name + '" is duplicated. Each site needs a unique name so departments and users can be matched correctly.');
    const address = [street, suburb, [state.toUpperCase(), postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const site = { name, address, key };
    sites.push(site); siteByName.set(key, site);
  }

  const departments = [], departmentsByName = new Map(), departmentKeys = new Set();
  for (let row = 5; row <= 204; row++) {
    const name = cell(departmentsSheet, row, 1), siteName = cell(departmentsSheet, row, 2);
    if (!name && !siteName) continue;
    if (!name) throw new Error('Departments row ' + row + ': Department Name is required when a site is entered.');
    if (name.length > 200 || siteName.length > 200) throw new Error('Departments row ' + row + ': each field must be 200 characters or fewer.');
    const site = siteName ? siteByName.get(norm(siteName)) : null;
    if (siteName && !site) throw new Error('Departments row ' + row + ': site "' + siteName + '" does not match a name on the Sites worksheet.');
    const key = norm(name) + '|' + (site?.key || '');
    if (departmentKeys.has(key)) throw new Error('Departments row ' + row + ': "' + name + '" is duplicated for this site.');
    departmentKeys.add(key);
    const department = { name, siteName: site?.name || '', key: norm(name), officeHours: blankHours() };
    departments.push(department);
    if (!departmentsByName.has(department.key)) departmentsByName.set(department.key, []);
    departmentsByName.get(department.key).push(department);
  }

  const hoursRows = new Set();
  let hasSchedule = false;
  for (let row = 5; row <= 204; row++) {
    const departmentName = cell(hoursSheet, row, 1);
    const timeCells = Array.from({ length: 14 }, (_, index) => cell(hoursSheet, row, index + 2));
    if (!departmentName && !hasAny(timeCells)) continue;
    if (!departmentName) throw new Error('Business Hours row ' + row + ': select a department for the entered hours.');
    const key = norm(departmentName), matches = departmentsByName.get(key);
    if (!matches?.length) throw new Error('Business Hours row ' + row + ': department "' + departmentName + '" was not found on the Departments worksheet.');
    if (hoursRows.has(key)) throw new Error('Business Hours row ' + row + ': hours for "' + departmentName + '" are listed more than once.');
    hoursRows.add(key);
    const schedule = blankHours();
    for (const [dayKey, startCol, dayLabel] of DAY_COLUMNS) {
      const startRaw = cell(hoursSheet, row, startCol), endRaw = cell(hoursSheet, row, startCol + 1);
      if (!startRaw && !endRaw) continue;
      if (startRaw.toLowerCase() === 'closed' && endRaw.toLowerCase() === 'closed') {
        schedule.days[dayKey].status = 'closed'; hasSchedule = true; continue;
      }
      if (startRaw.toLowerCase() === 'closed' || endRaw.toLowerCase() === 'closed') throw new Error('Business Hours row ' + row + ', ' + dayLabel + ': select Closed in both boxes for a closed day.');
      if (!startRaw || !endRaw) throw new Error('Business Hours row ' + row + ', ' + dayLabel + ': enter both a start and end time, or leave both blank.');
      const start = timeValue(startRaw, 'Business Hours row ' + row + ', ' + dayLabel + ' Start');
      const end = timeValue(endRaw, 'Business Hours row ' + row + ', ' + dayLabel + ' End');
      if (start >= end) throw new Error('Business Hours row ' + row + ', ' + dayLabel + ': the start time must be earlier than the end time.');
      schedule.days[dayKey] = { status: 'open', OfficeStart: start, OfficeEnd: end, BreakStart: '', BreakEnd: '' };
      hasSchedule = true;
    }
    for (const department of matches) department.officeHours = structuredClone(schedule);
  }

  const users = [], extensions = new Set();
  for (let row = 5; row <= 504; row++) {
    const values = Array.from({ length: 7 }, (_, index) => cell(usersSheet, row, index + 1));
    if (!hasAny(values)) continue;
    const [firstName, lastName, email, mobile, siteName, departmentName, extension] = values;
    if (!firstName && !lastName) throw new Error('Users row ' + row + ': enter at least a First Name or Last Name.');
    if (values.some(value => value.length > 200)) throw new Error('Users row ' + row + ': each field must be 200 characters or fewer.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Users row ' + row + ': "' + email + '" is not a valid email address.');
    if (extension && !/^\d{2,5}$/.test(extension)) throw new Error('Users row ' + row + ': extension must contain 2–5 digits.');
    if (extension && extensions.has(extension)) throw new Error('Users row ' + row + ': extension ' + extension + ' is duplicated.');
    if (extension) extensions.add(extension);
    const site = siteName ? siteByName.get(norm(siteName)) : null;
    if (siteName && !site) throw new Error('Users row ' + row + ': site "' + siteName + '" was not found on the Sites worksheet.');
    let department = null;
    if (departmentName) {
      const matches = departmentsByName.get(norm(departmentName)) || [];
      if (!matches.length) throw new Error('Users row ' + row + ': department "' + departmentName + '" was not found on the Departments worksheet.');
      if (site) {
        const exactSite = matches.filter(item => norm(item.siteName) === site.key);
        const shared = matches.filter(item => !item.siteName);
        if (exactSite.length === 1) department = exactSite[0];
        else if (exactSite.length > 1) throw new Error('Users row ' + row + ': department "' + departmentName + '" is ambiguous for site "' + siteName + '".');
        else if (shared.length === 1) department = shared[0];
        else if (matches.length === 1 && !matches[0].siteName) department = matches[0];
        else throw new Error('Users row ' + row + ': department "' + departmentName + '" does not match site "' + siteName + '".');
      } else if (matches.length === 1) department = matches[0];
      else throw new Error('Users row ' + row + ': department "' + departmentName + '" is used at multiple sites. Select the user\'s site to identify the correct department.');
    }
    users.push({ firstName, lastName, email, mobile, extension, siteName: site?.name || '', departmentName: department?.name || '', departmentSiteName: department?.siteName || '' });
  }

  const warnings = [];
  if (hasSchedule) warnings.push('The workbook does not collect time zones. Business hours have been imported as local times with the time zone left for consultation.');
  if (!hasSchedule && departments.length) warnings.push('No business hours were supplied. All department days remain unconfirmed, not marked as closed.');
  return { customer, sites, departments, users, warnings, counts: { sites: sites.length, departments: departments.length, users: users.length, schedules: departments.filter(department => Object.values(department.officeHours.days).some(day => day.status !== 'unknown')).length } };
}

export function mapCustomerOnboardingData(data, { idFactory = () => crypto.randomUUID() } = {}) {
  if (!data || !Array.isArray(data.sites) || !Array.isArray(data.departments) || !Array.isArray(data.users)) throw new Error('The customer workbook data is incomplete.');
  const records = { sites: [], departments: [], users: [], handsets: [] };
  const siteIds = new Map(), departmentIds = new Map();
  for (const site of data.sites) {
    const id = idFactory();
    siteIds.set(site.key, id);
    records.sites.push({ id, name: site.name, address: site.address, contact: '', notes: '' });
  }
  for (const department of data.departments) {
    const id = idFactory(), siteId = department.siteName ? siteIds.get(norm(department.siteName)) || '' : '';
    const key = norm(department.name) + '|' + norm(department.siteName);
    departmentIds.set(key, id);
    records.departments.push({ id, name: department.name, siteId, notes: '', officeHours: structuredClone(department.officeHours || blankHours()) });
  }
  for (const user of data.users) {
    const siteId = user.siteName ? siteIds.get(norm(user.siteName)) || '' : '';
    const departmentKey = norm(user.departmentName) + '|' + norm(user.departmentSiteName);
    let departmentId = user.departmentName ? departmentIds.get(departmentKey) || '' : '';
    if (user.departmentName && !departmentId) {
      const candidates = data.departments.filter(item => norm(item.name) === norm(user.departmentName));
      if (candidates.length === 1) departmentId = departmentIds.get(norm(candidates[0].name) + '|' + norm(candidates[0].siteName)) || '';
    }
    if (user.departmentName && !departmentId) throw new Error('Could not match user "' + [user.firstName, user.lastName].filter(Boolean).join(' ') + '" to department "' + user.departmentName + '".');
    records.users.push({ id: idFactory(), firstName: user.firstName, lastName: user.lastName, email: user.email, mobile: user.mobile, extension: user.extension, siteId, departmentId, notes: '' });
  }
  return {
    customer: { name: data.customer?.name || '', reference: '', contact: data.customer?.contact || '', contactNumber: '', contactEmail: data.customer?.contactEmail || '' },
    records,
    warnings: [...(data.warnings || [])],
    counts: { ...data.counts, sites: records.sites.length, departments: records.departments.length, users: records.users.length }
  };
}
