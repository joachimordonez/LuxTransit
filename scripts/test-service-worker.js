import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {dataURL} from '../dist/security.js';
const scope='https://test.example/app/',origin='https://test.example';
const key=r=>typeof r==='string'?new URL(r,scope).href:r instanceof URL?r.href:r.url;
test('service worker caches only verified release assets, reuses bytes offline, rejects corrupted responses and removes old caches',async()=>{
 const handlers=new Map(),storage=new Map(),requests=[];let offline=false,corrupt=false,activated=false,claimed=false;
 const oldFetch=globalThis.fetch,oldCaches=globalThis.caches,oldSelf=globalThis.self,oldCrypto=globalThis.crypto;
 const raw=path=>readFileSync(new URL('../dist/'+path,import.meta.url));
 const response=path=>new Response(corrupt?Buffer.from('bad'):raw(path),{headers:{'Content-Type':'application/json'}});
 globalThis.self={registration:{scope},location:{origin},addEventListener:(n,fn)=>handlers.set(n,fn),skipWaiting:async()=>{activated=true;},clients:{claim:async()=>{claimed=true;}}};
 if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
 globalThis.fetch=async input=>{const url=new URL(key(input));requests.push(url.href);if(offline)throw new Error('offline');return response(url.pathname.slice(new URL(scope).pathname.length));};
 globalThis.caches={open:async name=>{if(!storage.has(name))storage.set(name,new Map());const m=storage.get(name);return {addAll:async list=>{for(const r of list){const path=new URL(key(r)).pathname.slice(new URL(scope).pathname.length);m.set(key(r),new Response(path?raw(path):'shell'));}},match:async r=>m.get(key(r))?.clone(),put:async(r,res)=>m.set(key(r),res.clone()),delete:async r=>m.delete(key(r))};},keys:async()=>[...storage.keys()],delete:async k=>storage.delete(k)};
 try{
  storage.set('luxtransit-old',new Map());storage.set('unrelated',new Map());
  await import('../dist/sw.js');
  const lifecycle=async(type,data)=>{let p;handlers.get(type)({data,waitUntil:x=>p=x});if(p)await p;};
  await lifecycle('install');assert.equal(activated,false);assert.equal(requests.length,2);
  await lifecycle('message',{type:'ACTIVATE_UPDATE'});assert.equal(activated,true);
  await lifecycle('activate');assert.ok(claimed);assert.ok(!storage.has('luxtransit-old'));assert.ok(storage.has('unrelated'));
  const load=async(url,mode='cors')=>{let p;const req={url,method:'GET',mode};handlers.get('fetch')({request:req,respondWith:x=>p=x});return p?await p:undefined;};
  const board=dataURL('data/board-0.json',scope);
  assert.equal((await load(board)).status,200);assert.equal(requests.length,3);
  offline=true;assert.equal((await load(board)).status,200);assert.equal(requests.length,3);
  for(const lang of ['en','lb','fr','de']){
   const file='locales/'+lang+'.js';
   const cached=await load(scope+file+'?v=21');
   assert.equal(await cached.text(),raw(file).toString());
   const manifest=lang==='en'?'manifest.webmanifest':'manifest-'+lang+'.webmanifest';
   assert.equal(await (await load(scope+manifest)).text(),raw(manifest).toString());
  }
  assert.equal(await (await load(scope+'i18n.js?v=21')).text(),raw('i18n.js').toString());
  assert.equal(await (await load(scope+'live-departures.js?v=21')).text(),raw('live-departures.js').toString());
  assert.equal(await (await load(scope+'journey-live.js?v=21')).text(),raw('journey-live.js').toString());
  assert.equal(await load('https://luxtransit-api.joachimordonez.workers.dev/api/departures?stopId=200405060'),undefined);
  assert.equal(requests.length,3,'language assets should require no network while offline');
  assert.equal((await load(dataURL('data/board-1.json',scope))).status,503);
  assert.equal(await load(scope+'data/board-0.json?v=wrong'),undefined);assert.equal(await load('https://outside.example/data/board-0.json'),undefined);
  offline=false;corrupt=true;const bad=dataURL('data/board-2.json',scope);assert.equal((await load(bad)).status,503);
  corrupt=false;assert.equal((await load(bad)).status,200);
  assert.equal(await (await load(scope,'navigate')).text(),'shell');
 }finally{globalThis.fetch=oldFetch;globalThis.caches=oldCaches;globalThis.self=oldSelf;if(!oldCrypto)delete globalThis.crypto;}
});
