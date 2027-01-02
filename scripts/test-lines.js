import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {filterLines,lineDayTimes,lineWindowTimes,availableLineRoutes} from '../dist/lines.js';import {nextDepartures,daysBetween} from '../dist/timetable.js';import {findJourneys} from '../dist/routing.js';
const read=n=>JSON.parse(fs.readFileSync(new URL('../dist/data/'+n+'.json',import.meta.url)));const lines=read('lines').entries,stops=read('stops'),cat=read('catalog'),graph=read('routing');
test('school, night and external-only classifications are explicit',()=>{const school=filterLines(lines,stops,'E31','school');assert.equal(school[0].code,'E31');assert.ok(school[0].schools.some(x=>x.includes('Arts et Métiers')));assert.ok(school[0].restricted);const n=filterLines(lines,stops,'CN1','night')[0];assert.equal(n.code,'CN1');assert.notEqual(n.rid,null);const e=filterLines(lines,stops,'LNB EA','night')[0];assert.equal(e.code,'LNB EA');assert.equal(e.rid,null);assert.ok(e.url.startsWith('https://www.mobiliteit.lu/'));assert.equal(lines.filter(e=>e.category==='night').length,42);});
test('exact line search works with repeated operators and school names',()=>{assert.equal(filterLines(lines,stops,'643')[0].code,'643');assert.ok(filterLines(lines,stops,'Guillaume Kroll','school').some(e=>e.schools.some(s=>s.includes('Guillaume Kroll'))));assert.ok(filterLines(lines,stops,'Esch-sur-Alzette','night').some(e=>e.code==='LNB EA'));});
test('line timetable obeys service calendar including school holiday',()=>{const e=lines.find(e=>e.code==='E31'&&e.operator==='RGTR');const trip=graph.trips.find(t=>t[2]===e.rid);const pi=trip[0],seq=graph.patterns[pi][0],stop=seq[0];const flags=cat.services[trip[3]],idx=flags.indexOf('1');const date=new Date(Date.parse(cat.first+'T00:00:00Z')+idx*86400000).toISOString().slice(0,10);const times=lineDayTimes(graph,cat,e.rid,pi,stop,date);assert.ok(times.length>0);assert.ok(times.every((x,i)=>x.time>=0&&x.time<86400&&(i===0||x.time>=times[i-1].time)));});
test('departure board exact line and late-hours filter',()=>{const st=stops.find(s=>s[1]==='Luxembourg, Gare Centrale routière');const board=read('board-'+st[4])[st[0]];const found=nextDepartures(board,cat,'2026-12-30',0,'late',100);assert.ok(found.length);assert.ok(found.every(d=>d.kind==='bus'&&(d.absolute%86400>=22*3600||d.absolute%86400<6*3600)));const chosen=found[0].line;const exact=nextDepartures(board,cat,'2026-12-30',0,'all',100,chosen);assert.ok(exact.length&&exact.every(d=>d.line===chosen));});
test('line search stop, date, and time filters match scheduled E22 at Nospelt',async()=>{const {availableLineRoutes}=await import('../dist/lines.js');const e=lines.find(e=>e.code==='E22'&&e.operator==='RGTR');assert.ok(e);const results=availableLineRoutes(graph,cat,stops,'2027-01-08',6*3600,'Nospelt');assert.ok(results.has(e.rid));const holidays=availableLineRoutes(graph,cat,stops,'2026-12-30',6*3600,'Nospelt');assert.ok(!holidays.has(e.rid));});

// 22:00 on the 30th to 22:00 on the 31st: yesterday's overnight service,
// today's overnight service, and tomorrow's daytime services retain exact offsets.
test('unchecked line search covers the full rolling 24-hour window and service calendars',()=>{
 const g={maxSeconds:108000,patterns:[[[0,1],[3,3]]],profiles:[[0,0,600,600]],heads:['Destination'],trips:[
 [0,0,0,0,0,21*3600],[0,0,0,0,0,22*3600],[0,0,0,0,0,25*3600],
 [0,0,1,1,0,8*3600],[0,0,2,1,0,22*3600],[0,0,3,2,0,23*3600]]};
 const c={first:'2026-12-30',last:'2026-12-31',services:['10','01','00']},s=[['A','Origin'],['B','Destination']],start=22*3600,end=start+86400;
 assert.deepEqual(lineWindowTimes(g,c,0,0,0,'2026-12-30',start,end).map(x=>[x.time,x.serviceOffset]),[[79200,0],[90000,0]]);
 assert.deepEqual(lineWindowTimes(g,c,1,0,0,'2026-12-30',start,end).map(x=>[x.time,x.serviceOffset]),[[115200,1]]);
 assert.deepEqual([...availableLineRoutes(g,c,s,'2026-12-30',start,'Origin',end)].sort(),[0,1]);
 assert.deepEqual([...availableLineRoutes(g,c,s,'2026-12-30',start,'Origin')],[0]);
 assert.equal(lineDayTimes(g,c,0,0,0,'2026-12-31')[0].serviceOffset,-1);
 assert.deepEqual([...availableLineRoutes(g,c,s,'2026-12-30',start,'Destination',end)],[]);
});
test('actual 824 late search includes tomorrow departures and opens their exact scheduled trips',()=>{
 const route=lines.find(e=>e.code==='824'&&e.rid!==null),pi=graph.trips.find(t=>t[2]===route.rid)[0],si=graph.patterns[pi][0][0];
 const result=lineWindowTimes(graph,cat,route.rid,pi,si,'2026-12-30',22*3600,46*3600);
 assert.ok(result.some(x=>x.time>=86400));assert.ok(result.every(x=>x.time>=22*3600&&x.time<46*3600));
 for(const row of result)for(const [ti,pos] of row.refs){const [p,pr,r,sid,hid,first]=graph.trips[ti];assert.equal(r,route.rid);assert.equal(graph.patterns[p][0][pos],si);assert.equal(first+graph.profiles[pr][2*pos+1]+row.serviceOffset*86400,row.time);assert.equal(cat.services[sid][daysBetween('2026-12-30',cat.first)+row.serviceOffset],'1');}
});
test('late-hours rail and tram entries use actual pickup times in the selected window',()=>{
 const station=stops.find(s=>s[1]==='Luxembourg, Gare Centrale'),board=read('board-'+station[4])[station[0]];
 const late=nextDepartures(board,cat,'2027-01-02',22*3600,'late',100);
 assert.ok(late.some(x=>x.kind==='train'));assert.ok(late.every(x=>x.absolute%86400>=79200||x.absolute%86400<21600));
 const filtered=filterLines(lines,stops,'','late');assert.ok(filtered.some(e=>e.category==='train'));assert.ok(filtered.some(e=>e.category==='tram'));
 const g={maxSeconds:90000,patterns:[[[0,1],[3,3]]],profiles:[[0,0,600,600]],heads:['Destination'],trips:[[0,0,0,0,0,22*3600],[0,0,1,0,0,12*3600],[0,0,2,1,0,22*3600]]};
 const c={first:'2026-12-30',last:'2026-12-31',services:['10','01']},s=[['A','Origin'],['B','Destination']];
 assert.deepEqual([...availableLineRoutes(g,c,s,'2026-12-30',null,'Origin',86400,true)],[0]);
 assert.deepEqual([...availableLineRoutes(g,c,s,'2026-12-30',null,'Destination',86400,true)],[]);
});
