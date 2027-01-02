import test from 'node:test';
import assert from 'node:assert/strict';
import {liveStopId,normalizeLivePayload,mergeLiveBoard,fetchLiveDepartures,createLiveCache,LIVE_API} from '../dist/live-departures.js';

const date='2026-12-31',seconds=(h,m)=>h*3600+m*60;
const row=(h,m,head='Pétange, Gare',line='RE')=>({line,kind:'train',head,absolute:seconds(h,m),refs:[[1,2]]});
const item=(time,extra={})=>({name:'Train RE',direction:'Pétange, Gare',date,time,...extra});
const normalize=(...Departure)=>normalizeLivePayload({Departure});
const merge=(rows,items,now=0,all=rows)=>mergeLiveBoard(rows,normalize(...items),date,now,all);
const response=(body,headers={'Content-Type':'application/json'})=>new Response(JSON.stringify(body),{headers});
test('only official nine-digit stop IDs are sent to the fixed, credential-free HTTPS endpoint',async()=>{
 assert.equal(liveStopId(['000200405060']),'200405060');
 for(const stop of [null,[],['200405060'],['000200405060?key=x'],['a']])assert.equal(liveStopId(stop),null);
 let called=0;
 const result=await fetchLiveDepartures('200405060',{fetchImpl:async(url,options)=>{
  called++;assert.equal(url.origin,LIVE_API);assert.equal(url.pathname,'/api/departures');
  assert.deepEqual([...url.searchParams],[['stopId','200405060']]);assert.equal(options.credentials,'omit');
  assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
  return response({Departure:[]});
 }});
 assert.deepEqual(result,[]);assert.equal(called,1);
 await assert.rejects(fetchLiveDepartures('x',{fetchImpl:()=>assert.fail('invalid ID fetched')}));
});
test('scheduled-only records and mismatched or ambiguous destinations never get a live annotation',()=>{
 const rows=[row(12,3),row(12,4,'Longwy, Gare')];
 assert.deepEqual(merge(rows,[item('12:03:00'),item('12:04:00',{rtTime:'12:50:00'})]),rows);
 assert.deepEqual(merge(rows,[item('12:03:00',{rtTime:'12:07:00'}),item('12:03:00',{rtTime:'12:09:00'})]),rows);
 assert.deepEqual(merge(rows,[item('12:03:00',{name:'Bus RE',rtTime:'12:07:00'})]),rows);
 assert.deepEqual(merge(rows,[item('12:03:00',{direction:'',rtTime:'12:07:00'})]),rows);
 assert.deepEqual(merge([rows[0]],[item('12:03:00',{rtTime:'12:07:00'})],0,[rows[0],{...rows[0],rid:42}]),[rows[0]]);
});
test('explicit on-time, early and late predictions retain original trip references and sort by prediction',()=>{
 const rows=[row(12,3),row(12,4),row(12,6)];
 const result=merge(rows,[item('12:03:00',{rtTime:'12:09:00'}),item('12:04:00',{rtTime:'12:04:00'}),item('12:06:00',{rtTime:'12:02:00'})]);
 assert.deepEqual(result.map(x=>x.absolute),[seconds(12,6),seconds(12,4),seconds(12,3)]);
 assert.deepEqual(result.map(x=>x.live.delayMinutes),[-4,0,6]);
 assert.equal(result[2].refs,rows[0].refs);assert.equal(rows[0].live,undefined);
});
test('official train category and train number match the GTFS line ID with or without ProductAtStop',()=>{
 const rows=[row(12,3),row(12,4),row(12,6)];
 const result=merge(rows,[item('12:03:00',{name:'RE 6814',ProductAtStop:{line:'RE'},rtTime:'12:03:00'}),item('12:04:00',{name:'RE 6839',rtTime:'12:05:00'}),item('12:06:00',{name:'RE 6814',ProductAtStop:{line:'RB'},rtTime:'12:07:00'})]);
 assert.equal(result[0].live.delayMinutes,0);assert.equal(result[1].live.delayMinutes,1);assert.equal(result[2].live,undefined);
});
test('cancellations need no prediction; unrelated statuses and invalid timestamps remain scheduled',()=>{
 const rows=[row(12,3),row(12,4),row(12,6)];
 const result=merge(rows,[item('12:03:00',{cancelled:true}),item('12:04:00',{JourneyStatus:'CANCELLED'}),item('12:06:00',{JourneyStatus:'NOT_CANCELLED',rtTime:'99:99:00'})]);
 assert.deepEqual(result.map(x=>x.live),[{cancelled:true},{cancelled:true},undefined]);
 assert.deepEqual(normalize(item('12:03:00',{date:'2026-02-31'}),item('bad'),null),[]);
});
test('delayed past departures stay visible; already departed predictions and past cancellations do not',()=>{
 const rows=[row(11,55),row(11,56),row(12,3),row(12,4)];
 const result=merge(rows,[item('11:55:00',{rtTime:'12:05:00'}),item('11:56:00',{cancelled:true}),item('12:03:00',{rtTime:'11:59:00'})],seconds(12,0));
 assert.deepEqual(result.map(x=>x.absolute),[seconds(12,4),seconds(11,55)]);
});
test('explicit midnight dates and extended GTFS hours are respected; ambiguous date-free crossings remain scheduled',()=>{
 const rows=[row(23,55),row(24,7)];
 const result=merge(rows,[item('23:55:00',{rtDate:'2027-01-01',rtTime:'00:09:00'}),item('24:07:00',{rtDate:'2027-01-01',rtTime:'00:07:00'})]);
 assert.deepEqual(result.map(x=>x.live.actualAbsolute),[seconds(24,7),seconds(24,9)]);assert.equal(result[1].live.delayMinutes,14);
 assert.deepEqual(merge([rows[0]],[item('23:55:00',{rtTime:'00:09:00'})]),[rows[0]]);
});
test('invalid HTTP, content type, oversized or malformed JSON responses fail closed',async()=>{
 const fixtures=[new Response('{}',{status:503}),response({}, {'Content-Type':'text/html'}),response({Departure:'bad'}),response({Departure:Array(251).fill(null)}),new Response('{',{headers:{'Content-Type':'application/json'}}),new Response(' '.repeat(1000001),{headers:{'Content-Type':'application/json'}}),response({}, {'Content-Type':'application/json','Content-Length':'1000001'})];
 for(const fixture of fixtures)await assert.rejects(fetchLiveDepartures('200405060',{fetchImpl:async()=>fixture}));
});
test('cache coalesces requests, expires success and failure, bounds entries and aborts on timeout or clearing',async()=>{
 const stop=['000200405060'],second=['000200405061'],third=['000200405062'];
 let now=0,calls=0,fail=false;
 const cache=createLiveCache({now:()=>now,limit:2,fetchImpl:async()=>{calls++;return fail?new Response('{}',{status:503}):response({Departure:[]});}});
 let first=cache.get(stop);cache.invalidate(stop);assert.equal(cache.get(stop),first);await first.promise;assert.equal(calls,1);
 now=29999;assert.equal(cache.get(stop),first);
 now=30000;fail=true;first=cache.get(stop);await first.promise;assert.equal(first.status,'error');assert.equal(calls,2);
 now=44999;assert.equal(cache.get(stop),first);
 now=45000;fail=false;first=cache.get(stop);await first.promise;
 await cache.get(second).promise;await cache.get(third).promise;
 assert.equal(cache.isCurrent(stop,first),false);assert.equal(calls,5);
 const blocked=createLiveCache({timeout:5,fetchImpl:(_,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))});
 const pending=blocked.get(stop);await pending.promise;assert.equal(pending.status,'error');
 const pending2=blocked.get(second);blocked.clear();await pending2.promise;assert.equal(blocked.isCurrent(second,pending2),false);assert.equal(pending2.status,'error');
});
test('HTTP 429 suspends new requests across stops and manual refresh for Retry-After, while retaining scheduled fallback',async()=>{
 const stop=['000200405060'],second=['000200405059'];
 let time=0,calls=0;
 const cache=createLiveCache({now:()=>time,fetchImpl:async()=>{
  calls++;
  return calls===1?new Response('{}',{status:429,headers:{'Retry-After':'60'}}):response({Departure:[]});
 }});
 const first=cache.get(stop);await first.promise;assert.equal(first.status,'error');assert.equal(calls,1);
 time=16000;cache.invalidate(stop);assert.equal(cache.get(stop),null);assert.equal(cache.get(second),null);
 cache.clear();time=59999;assert.equal(cache.get(second),null);assert.equal(calls,1);
 time=60000;const next=cache.get(second);await next.promise;assert.equal(next.status,'ready');assert.equal(calls,2);
});

test('affected-only view counts verified late or cancelled departures, not early, on-time or unknown rows',async()=>{
 const {liveSummary,affectedDeparture}=await import('../dist/live-departures.js');
 const rows=[{}, {live:{delayMinutes:0,cancelled:false}}, {live:{delayMinutes:-2,cancelled:false}}, {live:{delayMinutes:4,cancelled:false}}, {live:{cancelled:true}}];
 assert.deepEqual(liveSummary(rows),{matched:4,delayed:1,cancelled:1});
 assert.deepEqual(rows.filter(affectedDeparture),rows.slice(-2));
 assert.deepEqual(liveSummary([]),{matched:0,delayed:0,cancelled:0});
});
