import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eligibleBoardings,checkJourneyLive,legKey} from '../dist/journey-live.js';
import {normalizeLivePayload} from '../dist/live-departures.js';
import {DAY} from '../dist/timetable.js';
const date='2026-12-30',clock={date:'2026-12-31',seconds:120};
const stops=Array.from({length:7},(_,i)=>['000'+String(200405060+i),'Stop '+i]);
const catalog={first:date,last:'2026-12-31',maxSeconds:90000,routes:[['E22',3,'RGTR'],['RE',2,'CFL']],heads:['Destination'],services:['10'],routeCategories:['school','train']};
const school={kind:'bus',category:'school',from:0,to:1,rid:0,tripIndex:1,position:0,serviceOffset:0,depart:DAY+300,arrive:DAY+600};
const train={kind:'train',from:1,to:2,rid:1,tripIndex:2,position:1,serviceOffset:0,depart:DAY+900,arrive:DAY+1500};
const paths=[{legs:[school,train]},{legs:[school]}];
const rows=[{name:'Bus E22',direction:'Destination',date:clock.date,time:'00:05:00',rtDate:clock.date,rtTime:'00:12:00'},{name:'RE 1234',direction:'Destination',date:clock.date,time:'00:15:00',cancelled:true}];
const groups=stop=>stop===stops[0]?[[0,0,0,0,[DAY+300],[[1,0]]]]:[[1,0,0,0,[DAY+900],[[2,1]]]];
const ready=items=>({status:'ready',departures:normalizeLivePayload({Departure:items}),promise:Promise.resolve()});
test('planner checks unique near-now stops, exact school and rail references, including overnight cancellation',async()=>{
 const requests=[],original=JSON.stringify(paths);
 const updates=await checkJourneyLive(paths,stops,catalog,date,clock,{getGroups:async stop=>groups(stop),getLive:stop=>{requests.push(stop[0]);return ready(rows);}});
 assert.deepEqual(requests,[stops[0][0],stops[1][0]]);
 assert.deepEqual(updates.get(legKey(school)),{cancelled:false,actualAbsolute:DAY+720,delayMinutes:7});
 assert.deepEqual(updates.get(legKey(train)),{cancelled:true});
 assert.equal(JSON.stringify(paths),original,'scheduled journey and arrival times must not be mutated');
});
test('only four eligible public boarding stop IDs; prioritize first rides and never query distant journeys',()=>{
 const lots=stops.map((_,i)=>({legs:[{...school,from:i}]}));lots.push({legs:[{...school,depart:DAY+3*3600}]});
 assert.equal(eligibleBoardings(lots,stops,date,clock).size,4);
 assert.equal(eligibleBoardings(paths,stops,date,{date:'2027-01-02',seconds:0}).size,0);
 assert.equal(eligibleBoardings(paths,[['not-public'],['invalid']],date,clock).size,0);
});
test('ambiguous scheduled refs, wrong direction, failed proxy and aborted searches stay scheduled',async()=>{
 const run=(getGroups,getLive,isCurrent)=>checkJourneyLive([{legs:[school]}],stops,catalog,date,clock,{getGroups,getLive,isCurrent});
 assert.equal((await run(async()=>[[0,0,0,0,[DAY+300],[[[1,0],[9,0]]]]],()=>ready(rows))).size,0);
 assert.equal((await run(async()=>groups(stops[0]),()=>ready([{...rows[0],direction:'Different'}]))).size,0);
 assert.equal((await run(async()=>groups(stops[0]),()=>null)).size,0);
 assert.equal((await run(async()=>{throw Error('offline')},()=>{assert.fail('never call live without schedule')})).size,0);
 let calls=0;
 const canceled=await run(async()=>groups(stops[0]),()=>{calls++;return ready(rows)},()=>false);
 assert.equal(canceled.size,0);assert.equal(calls,0);
});
