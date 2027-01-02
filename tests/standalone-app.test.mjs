import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const shell=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const worker=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const config=readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8');
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const vite=readFileSync(new URL('../vite.config.js',import.meta.url),'utf8');
const docker=readFileSync(new URL('../Dockerfile',import.meta.url),'utf8');

test('React entry points use the built CSS and JS, and deploy workflows build assets',()=>{
 for(const file of ['index.html','discovery.html']){
  const entry=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
  assert.ok(entry.includes('href="assets/discovery-react.css?v=5.1.42"'));
  assert.ok(entry.includes('src="assets/discovery-react.js?v=5.1.42"'));
 }
 assert.ok(vite.includes('assets/discovery-react.css'));
 assert.ok(server.includes('pathname === "/" ? "index.html"'));
 assert.equal(pkg.scripts.prestart,'npm run build:ui');
 assert.equal(JSON.parse(config).build.command,'npm run build:ui');
 assert.ok(docker.includes('RUN npm run build:ui'));
});

test('Standalone Discovery opens directly and does not link back to PBX Builder operating modes',()=>{
 assert.ok(html.includes('<title>PBX Discovery | Preview 5.1.42</title>'));
 assert.ok(shell.includes('PBX DISCOVERY'));
 assert.ok(!html.includes('Operating modes'));
 assert.ok(shell.includes('/discovery.js?v=5.1.42'));
});

test('AWS preview server exposes only health and static GET/HEAD handling, with no PBX write endpoints',()=>{
 assert.ok(server.includes('url.pathname === "/health"'));
 assert.ok(server.includes('req.method !== "GET" && req.method !== "HEAD"'));
 assert.ok(!server.includes('/api/generate-backup'));
 assert.ok(!server.includes('spawn('));
});

test('Cloudflare Worker uses pbx-discovery name and enables workers.dev while disabling preview URLs',()=>{
 assert.ok(worker.includes('env.ASSETS.fetch(request)'));
 assert.ok(config.includes('"name": "pbx-discovery"'));
 assert.ok(config.includes('"workers_dev": true'));
 assert.ok(config.includes('"preview_urls": false'));
 assert.ok(config.includes('"directory": "./public"'));
 assert.equal(pkg.name,'pbx-discovery');
});
test('Release identity agrees between UI, package, Worker, server and container',()=>{
 const v=pkg.version;
 assert.match(html,new RegExp('Preview '+v.replaceAll('.','\\.')));
 assert.equal(JSON.parse(config).vars.APP_VERSION,v);
 assert.ok(server.includes('"'+v+'"'));assert.ok(worker.includes('"'+v+'"'));
 assert.ok(docker.includes('APP_VERSION='+v));
 const compose=readFileSync(new URL('../compose.yaml',import.meta.url),'utf8');
 assert.ok(compose.includes('image: pbx-discovery:'+v));assert.ok(compose.includes('APP_VERSION: "'+v+'"'));
});
