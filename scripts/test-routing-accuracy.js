import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {findJourneys,buildConnections,scanConnections,pageJourneyRequest} from '../dist/routing.js';
const date='2026-12-30';
function fixture(rows,walk=[],minimum=[],categories=[]){
 const count=Math.max(...rows.flatMap(r=>r[0]))+1,g={stopCount:count,patterns:[],profiles:[],trips:[],heads:['B'],minimum:Array.from({length:count},(_,i)=>minimum[i]??180),walk:Array.from({length:count},(_,i)=>walk[i]??[]),maxSeconds:0};
 const c={first:date,last:'2026-12-31',services:['11','10','01'],routes:[],routeCategories:categories,restrictedSchools:categories.map(x=>x==='school')};
 for(const [i,[sequence,times,route=0,flags=sequence.map(()=>3),service=0]] of rows.entries()){g.patterns.push([sequence,flags]);g.profiles.push(times.flatMap(t=>[t-times[0],t-times[0]]));g.trips.push([i,i,route,service,0,times[0]]);g.maxSeconds=Math.max(g.maxSeconds,times.at(-1));c.routes[route]=['L'+route,3,'Test'];}
 return[g,c];
}
test('cross-stop transfer respects both interchange minima in both directions',()=>{
 const [g,c]=fixture([[[0,1],[100,200]],[[2,3],[330,400],1],[[2,3],[520,600],1]],[[],[[2,120,0]],[[1,120,0]],[]],[180,300,180,180]);
 const o={from:0,to:3,date,seconds:0,walk:true};
 assert.equal(scanConnections(g,c,buildConnections(g,c,date,0),o).legs.at(-1).depart,520);
 assert.ok(findJourneys(g,c,{...o,seconds:610,arriveBy:true}).every(j=>j.legs.at(-1).depart===520));
});
test('a short walk cannot suppress a valid school-only journey',()=>{
 const [g,c]=fixture([[[0,1],[200,300]]],[[[1,120,10]],[[0,120,10]]],[],['school']);
 assert.equal(scanConnections(g,c,buildConnections(g,c,date,0),{from:0,to:1,date,seconds:0,schoolOnly:true,walk:true})?.arrival,300);
});
test('capped scan preserves later label with fewer boardings',()=>{
 const [g,c]=fixture([[[0,1],[10,20]],[[1,2],[200,300]],[[0,2],[50,400]],[[2,3],[650,700]],[[3,4],[900,1000]]]);
 assert.equal(scanConnections(g,c,buildConnections(g,c,date,0),{from:0,to:4,date,seconds:0,walk:false,maxRides:3})?.rides,3);
});
test('route-scoped transfer rules override generic minimum and reverse direction',()=>{
 const [g,c]=fixture([[[0,1],[10,100],0],[[0,1],[20,110],1],[[1,2],[170,240],2],[[1,2],[400,500],2]]);
 g.transferRules=[[],[[1,2,60]],[]];const o={from:0,to:2,date,seconds:0,walk:false};
 assert.ok(findJourneys(g,c,o).some(j=>j.legs[0].line==='L1'&&j.arrival===240));
 assert.ok(findJourneys(g,c,{...o,seconds:250,arriveBy:true}).some(j=>j.legs[0].line==='L1'&&j.arrival===240));
});
test('paging is strictly chronological to the second',()=>{
 const [g,c]=fixture([100,170,240,310,380,450,520].map(t=>[[0,1],[t,t+10]]));
 for(const arriveBy of [false,true]){const o={from:0,to:1,date,seconds:arriveBy?500:100,walk:false,arriveBy},direction=arriveBy?-1:1,metric=j=>arriveBy?j.arrival:j.departure;
 const page=pageJourneyRequest(o,findJourneys(g,c,o),direction),next=findJourneys(g,c,page);assert.ok(next.length);assert.ok(next.every(j=>direction*(metric(j)-page.page.boundary)>0));}
});
test('official transfer rules and 31 December Kleinbettingen trains persist',()=>{
 const read=n=>JSON.parse(fs.readFileSync(new URL('../dist/data/'+n+'.json',import.meta.url))),g=read('routing'),c=read('catalog'),stops=read('stops');
 assert.equal(g.transferRules.flat().length,239);assert.equal(g.transferRules.flat().filter(r=>r[2]===0).length,237);
 const from=stops.findIndex(s=>s[1]==='Luxembourg, Gare Centrale'),to=stops.findIndex(s=>s[1]==='Kleinbettingen, Gare');
 assert.deepEqual(findJourneys(g,c,{from,to,date:'2026-12-31',seconds:16200,walk:true}).map(j=>[j.departure,j.arrival]),[[16740,17880],[19500,20640],[21300,22380]]);
});

test('late-only route search applies to each boarding, including reverse scans and rides past 06:00',()=>{
 const h=3600;
 const [g,c]=fixture([[[0,1,2],[5*h+50*60,6*h+5*60,6*h+20*60]],[[1,3],[6*h+10*60,6*h+25*60],1],[[1,3],[5*h+30*60,5*h+45*60],1]],[[[2,60,10]],[],[],[]]);
 c.routes[0][1]=2;
 for(const arriveBy of [false,true]){
  const o={from:0,to:2,date,seconds:arriveBy?7*h:5*h,arriveBy,lateOnly:true,walk:true};
  const journeys=findJourneys(g,c,o);assert.ok(journeys.length);assert.ok(journeys.every(j=>j.rides===1&&j.departure===5*h+50*60&&j.arrival===6*h+20*60));
  assert.equal(findJourneys(g,c,{...o,to:3,walk:false}).length,0);
 }
});
test('actual late trains from Luxembourg to Kleinbettingen and school E22 obey timetable',()=>{
 const read=n=>JSON.parse(fs.readFileSync(new URL('../dist/data/'+n+'.json',import.meta.url))),g=read('routing'),c=read('catalog'),stops=read('stops');
 const station=name=>stops.findIndex(s=>s[1]===name);
 const from=station('Luxembourg, Gare Centrale'),to=station('Kleinbettingen, Gare');
 const trains=findJourneys(g,c,{from,to,date:'2027-01-02',seconds:22*3600,lateOnly:true,trainOnly:true,walk:false});
 assert.ok(trains.length);assert.ok(trains.every(j=>j.legs.every(l=>l.kind==='train'&&(l.depart%86400>=79200||l.depart%86400<21600))));
 const school={from:station('Nospelt, Beim Gliesener'),to:station('Limpertsberg, Theater (Bus)'),seconds:6*3600+7*60,schoolOnly:true,walk:false};
 const schoolDay=findJourneys(g,c,{...school,date:'2027-01-08'});assert.ok(schoolDay.some(j=>j.legs.some(l=>l.line==='E22')));
 assert.equal(findJourneys(g,c,{...school,date:'2026-12-30'}).length,0);
});
