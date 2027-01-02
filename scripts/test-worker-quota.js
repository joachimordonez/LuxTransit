import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ALLOWED_ORIGIN,createHandler,projectDepartures} from '../worker/worker.js';

const endpoint='https://luxtransit-api.joachimordonez.workers.dev/api/departures';
const FAKE_SECRET='DUMMY_TEST_SECRET_NOT_A_CREDENTIAL';
const firstStop='200405060',secondStop='200405059';
const row={name:'RE 6814',direction:'Pétange, Gare',date:'2027-01-02',time:'13:03:00',rtDate:'2027-01-02',rtTime:'13:06:00',JourneyStatus:'P',ProductAtStop:{line:'RE',num:'6814',internal:'ignore'}};
const response=(rows=[row])=>new Response(JSON.stringify({Departure:rows,privateMetadata:'not returned'}),{headers:{'Content-Type':'application/json'}});
function fixture({clientLimit=30,upstreamLimit=120,upstream=()=>response(),cacheError=false}={}){
 let time=Date.parse('2027-01-02T12:00:00Z'),calls=0;
 const items=new Map(),clientKeys=[],upstreamKeys=[];
 function limiter(limit,keys){const counts=new Map();return {async limit({key}){keys.push(key);const n=(counts.get(key)??0)+1;counts.set(key,n);return {success:n<=limit};}};}
 const env={MOBILITEIT_API_KEY:FAKE_SECRET,CLIENT_RATE_LIMIT:limiter(clientLimit,clientKeys),UPSTREAM_RATE_LIMIT:limiter(upstreamLimit,upstreamKeys)};
 const cache={async match(request){if(cacheError)throw Error('cache down');return items.get(request.url)?.clone();},async put(request,res){if(cacheError)throw Error('cache down');items.set(request.url,res.clone());}};
 const handle=createHandler({now:()=>time,getCache:()=>cache,fetchImpl:async(url,options)=>{
  calls++;
  assert.equal(url.origin,'https://cdt.hafas.de');assert.equal(url.pathname,'/opendata/apiserver/departureBoard');
  assert.equal(url.searchParams.get('accessId'),FAKE_SECRET);
  assert.match(url.searchParams.get('id'),/^\d{9}$/);
  assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');assert.ok(options.signal);
  return upstream(url,options);
 }});
 const call=async({url=endpoint+'?stopId='+firstStop,method='GET',origin=ALLOWED_ORIGIN,ip='192.0.2.1',headers={}}={})=>{
  const h=new Headers(headers);if(origin!==null)h.set('Origin',origin);if(ip!==null)h.set('CF-Connecting-IP',ip);
  const pending=[];const res=await handle(new Request(url,{method,headers:h}),env,{waitUntil:p=>pending.push(p)});await Promise.all(pending);return res;
 };
 return {call,env,items,clientKeys,upstreamKeys,get calls(){return calls;},advance:ms=>time+=ms};
}
test('deployment metadata preserves the existing secret and configures distinct 30 and 120 rpm bindings',()=>{
 const meta=JSON.parse(readFileSync(new URL('../worker/deployment-metadata.json',import.meta.url)));
 const [secret,client,upstream]=meta.bindings;
 assert.deepEqual(secret,{name:'MOBILITEIT_API_KEY',type:'inherit',version_id:'latest'});
 assert.deepEqual(client.simple,{limit:30,period:60});assert.equal(client.type,'ratelimit');
 assert.deepEqual(upstream.simple,{limit:120,period:60});assert.equal(upstream.type,'ratelimit');
 assert.notEqual(client.namespace_id,upstream.namespace_id);
});
test('input validation, CORS and preflights never consume upstream quota',async()=>{
 const f=fixture();
 for(const url of [endpoint,endpoint+'?stopId=abc',endpoint+'?stopId='+firstStop+'&stopId='+firstStop,endpoint+'?stopId='+firstStop+'&unknown=1'])assert.equal((await f.call({url})).status,400);
 assert.equal((await f.call({url:endpoint+'/other?stopId='+firstStop})).status,404);
 assert.equal((await f.call({method:'POST'})).status,405);
 assert.equal((await f.call({origin:'https://unapproved.example'})).status,403);
 assert.equal((await f.call({method:'OPTIONS'})).status,204);
 assert.equal((await f.call({method:'OPTIONS',origin:null})).status,403);
 assert.equal(f.calls,0);assert.equal(f.clientKeys.length,0);assert.equal(f.upstreamKeys.length,0);
});
test('documented loopback origins receive exact CORS headers on cache hits and throttling',async()=>{
 const f=fixture({clientLimit:4});
 for(const origin of [ALLOWED_ORIGIN,'http://localhost:8080','http://127.0.0.1:8080','http://[::1]:8080']){
  const preflight=await f.call({origin,method:'OPTIONS'});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),origin);
  const res=await f.call({origin});assert.equal(res.status,200);assert.equal(res.headers.get('Access-Control-Allow-Origin'),origin);
  assert.equal(res.headers.get('Vary'),'Origin');assert.deepEqual(await res.json(),{Departure:projectDepartures({Departure:[row]},FAKE_SECRET).Departure});
 }
 assert.equal(f.calls,1,'share public cached results across approved origins');
 const limited=await f.call({origin:'http://localhost:8080'});assert.equal(limited.status,429);assert.equal(limited.headers.get('Access-Control-Allow-Origin'),'http://localhost:8080');assert.equal(limited.headers.get('Retry-After'),'60');
 for(const origin of ['null','http://localhost:8081','http://localhost.evil.example:8080','http://192.168.1.2:8080','https://localhost:8080','https://evil.example']){
  const result=await f.call({origin});assert.equal(result.status,403);assert.equal(result.headers.get('Access-Control-Allow-Origin'),null);
 }
 assert.equal(f.calls,1);assert.equal(f.clientKeys.length,5);
});
test('only sanitized public transport fields are stored and fresh cache hits do not consume upstream quota',async()=>{
 const f=fixture();
 const a=await f.call();
 assert.equal(a.status,200);assert.equal(a.headers.get('X-LuxTransit-Cache'),'MISS');
 const data=await a.json();assert.deepEqual(data,{Departure:[{name:row.name,direction:row.direction,date:row.date,time:row.time,rtDate:row.rtDate,rtTime:row.rtTime,JourneyStatus:'P',ProductAtStop:{line:'RE'}}]});
 assert.equal(a.headers.get('Cache-Control'),'no-store');assert.equal(a.headers.get('Access-Control-Allow-Origin'),ALLOWED_ORIGIN);
 assert.equal(f.items.size,1);const [key,stored]=[...f.items][0];
 assert.ok(key.includes('stopId='+firstStop));assert.ok(!key.includes(FAKE_SECRET));assert.equal(stored.headers.get('Access-Control-Allow-Origin'),null);
 assert.ok(!JSON.stringify(await stored.clone().json()).includes(FAKE_SECRET));
 const b=await f.call({ip:'192.0.2.2',origin:null});assert.equal(b.headers.get('X-LuxTransit-Cache'),'HIT');assert.equal(b.headers.get('Access-Control-Allow-Origin'),null);assert.deepEqual(await b.json(),data);
 assert.equal(f.calls,1);assert.equal(f.clientKeys.length,2);assert.equal(f.upstreamKeys.length,1);
 f.advance(30000);assert.equal((await f.call()).headers.get('X-LuxTransit-Cache'),'MISS');assert.equal(f.calls,2);
});
test('per-client limit applies to cache hits and originless callers and ignores forwarded IP spoofing',async()=>{
 const f=fixture({clientLimit:2});
 assert.equal((await f.call()).status,200);
 assert.equal((await f.call({origin:null,headers:{'X-Forwarded-For':'198.51.100.1'}})).status,200);
 const blocked=await f.call({headers:{'X-Forwarded-For':'198.51.100.2'}});
 assert.equal(blocked.status,429);assert.equal(blocked.headers.get('Retry-After'),'60');assert.equal(blocked.headers.get('Access-Control-Allow-Origin'),ALLOWED_ORIGIN);assert.match(blocked.headers.get('Access-Control-Expose-Headers'),/Retry-After/);
 assert.equal((await f.call({ip:'192.0.2.2'})).status,200);assert.equal(f.calls,1);
 assert.deepEqual(f.clientKeys,['192.0.2.1','192.0.2.1','192.0.2.1','192.0.2.2']);
});
test('upstream safeguard is shared across stops and clients, but cached departures remain available',async()=>{
 const f=fixture({upstreamLimit:1});
 assert.equal((await f.call()).status,200);
 assert.equal((await f.call({url:endpoint+'?stopId='+secondStop,ip:'192.0.2.2'})).status,429);
 assert.equal((await f.call({ip:'192.0.2.3'})).headers.get('X-LuxTransit-Cache'),'HIT');
 assert.deepEqual(f.upstreamKeys,['mobiliteit-departures','mobiliteit-departures']);assert.equal(f.calls,1);
});
test('missing or broken quota binding fails closed; cache failure still respects upstream limiter',async()=>{
 const f=fixture({cacheError:true,upstreamLimit:1});
 assert.equal((await f.call()).status,200);assert.equal((await f.call()).status,429);assert.equal(f.calls,1);
 const g=fixture();delete g.env.CLIENT_RATE_LIMIT;assert.equal((await g.call()).status,503);assert.equal(g.calls,0);
 const h=fixture();h.env.UPSTREAM_RATE_LIMIT={limit(){throw Error('unavailable');}};assert.equal((await h.call()).status,503);assert.equal(h.calls,0);
});
test('provider 429 establishes short-lived cooldown across different stop IDs without exposing upstream error',async()=>{
 let blocked=true;
 const f=fixture({upstream:()=>blocked?new Response('private error '+FAKE_SECRET,{status:429,headers:{'Retry-After':'90'}}):response()});
 const a=await f.call();assert.equal(a.status,429);assert.equal(a.headers.get('Retry-After'),'90');assert.ok(!(await a.text()).includes(FAKE_SECRET));
 f.advance(10000);const b=await f.call({url:endpoint+'?stopId='+secondStop});assert.equal(b.status,429);assert.equal(b.headers.get('Retry-After'),'80');assert.equal(f.calls,1);
 f.advance(80000);blocked=false;assert.equal((await f.call()).status,200);assert.equal(f.calls,2);
});
test('invalid upstream response and secret echoes fail safely and are never cached',async()=>{
 for(const bad of [
  ()=>new Response('{',{headers:{'Content-Type':'application/json'}}),
  ()=>new Response(JSON.stringify({Departure:Array(251).fill(row)}),{headers:{'Content-Type':'application/json'}}),
  ()=>new Response(' '.repeat(1_000_001),{headers:{'Content-Type':'application/json'}}),
  ()=>new Response('bad',{status:503}),
  ()=>response([{...row,direction:FAKE_SECRET}]),
 ]){
  const f=fixture({upstream:bad});const r=await f.call();assert.equal(r.status,502);assert.ok(!(await r.text()).includes(FAKE_SECRET));assert.equal(f.items.size,0);
 }
 const clean=projectDepartures({Departure:[{...row,rtDate:'bad',cancelled:true}, {...row,date:'2027-02-31'}]},FAKE_SECRET);
 assert.equal(clean.Departure.length,1);assert.equal(clean.Departure[0].rtTime,undefined);assert.equal(clean.Departure[0].cancelled,true);
});
