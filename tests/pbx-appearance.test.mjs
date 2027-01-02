import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const code=readFileSync(new URL('../public/pbx-appearance.js',import.meta.url),'utf8');
const file=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');

function mount(jar,storage=new Map(),blocked=false){
 const attrs={},span={},svg={},listeners={},host={append(b){this.button=b}};
 const button={setAttribute(k,v){attrs[k]=v},querySelector(s){return s==='span'?span:svg},addEventListener(k,v){listeners[k]=v}};
 const root={dataset:{}},document={documentElement:root,readyState:'complete',createElement(){return button},querySelector(s){return s==='.pbx-rail-bottom'?host:null}};
 Object.defineProperty(document,'cookie',{get(){if(blocked)throw Error('blocked');return jar.value||''},set(v){if(blocked)throw Error('blocked');jar.value=v.split(';')[0]}});
 runInNewContext(code,{document,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},location:{protocol:'https:'},window:{addEventListener(k,v){listeners[k]=v}}});
 return {root,button,span,attrs,click:()=>listeners.click(),focus:()=>listeners.focus(),storage};
}

test('Light default, switching, same-host cross-port preference and refresh persistence',()=>{
 const jar={},discovery=mount(jar),secondTab=mount(jar);
 assert.equal(discovery.root.dataset.pbxTheme,'light');assert.equal(discovery.span.textContent,'Dark mode');
 discovery.click();assert.equal(discovery.root.dataset.pbxTheme,'dark');assert.equal(discovery.attrs['aria-pressed'],'true');
 assert.equal(mount(jar).root.dataset.pbxTheme,'dark');secondTab.focus();assert.equal(secondTab.root.dataset.pbxTheme,'dark');
 secondTab.click();discovery.focus();assert.equal(discovery.root.dataset.pbxTheme,'light');assert.equal(discovery.attrs['aria-pressed'],'false');
});

test('Invalid theme cookie ignored; storage fallback survives unavailable cookies',()=>{
 const jar={value:'aatrox_pbx_builder_theme=invalid'},storage=new Map();
 const a=mount(jar,storage,true);assert.equal(a.root.dataset.pbxTheme,'light');a.click();
 assert.equal(mount(jar,storage,true).root.dataset.pbxTheme,'dark');
});

test('Standalone Discovery entry pages load the shared appearance theme before content',()=>{
 for(const page of ['index','discovery']){
  const html=file(page+'.html');
  assert.ok(html.includes('pbx-appearance.js?v=1'));
  assert.ok(html.includes('pbx-appearance.css?v=1'));
  assert.ok(html.includes('pbx-dark-discovery.css?v=5.1.38'));
  assert.ok(html.indexOf('pbx-appearance.js')<html.indexOf('</head>'));
 }
 const css=file('pbx-dark-discovery.css');
 assert.ok(css.includes('html[data-pbx-theme=dark]'));
 assert.ok(css.includes('--workspace:#111827'));
 assert.ok(css.includes('--panel:#1f2937'));
 assert.ok(file('pbx-appearance.css').includes('.d-handover-preview iframe{background:#fff;color-scheme:light}'));
});