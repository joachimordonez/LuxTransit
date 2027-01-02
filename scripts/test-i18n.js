import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {messages,locales,resolveLanguage,readLanguage,initializeLanguage,saveLanguage,t,count,fmtTime,fmtDate,fmtNumber,lbDateFallback,translateStaticUI} from '../dist/i18n.js';
import {clearPersonalData} from '../dist/privacy.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
const placeholders=value=>[...value.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort();
test('all release catalogs contain exactly the same nonempty keys and parameters',()=>{
 const keys=Object.keys(messages.en).sort();
 assert.ok(keys.length>=280);
 for(const [language,catalog] of Object.entries(messages)){
   assert.deepEqual(Object.keys(catalog).sort(),keys,language+': translation completeness');
   for(const [key,value] of Object.entries(catalog)){
     assert.ok(Object.hasOwn(messages.en,key),language+': unexpected key '+key);
     assert.equal(typeof value,'string');
     assert.ok(value.trim(),language+': '+key);
     assert.deepEqual(placeholders(value),placeholders(key),language+': '+key);
   }
   assert.equal(t('Unknown development string',{},language),'Unknown development string');
 }
});
test('browser preferences and local override use supported languages, with English fallback',()=>{
 assert.equal(resolveLanguage(null,['pt-PT','lb-LU','de-DE']),'lb');
 assert.equal(resolveLanguage(null,['FR-lu']),'fr');
 assert.equal(resolveLanguage(null,['zz','es']),'en');
 assert.equal(resolveLanguage('de',['fr']),'de');
 assert.equal(resolveLanguage('invalid',['fr']),'fr');
 const s=storage();assert.equal(readLanguage(s,['de-DE']),'de');
 assert.equal(initializeLanguage(s,['fr-FR']),'fr');assert.equal(readLanguage(s,['de-DE']),'fr');
 assert.equal(saveLanguage('lb',s),true);assert.equal(readLanguage(s,['de-DE']),'lb');
 assert.equal(saveLanguage('xx',s),false);assert.equal(readLanguage(s,[]),'lb');
 clearPersonalData(s);assert.equal(readLanguage(s,[]),'lb');
 assert.equal(saveLanguage('de',{setItem(){throw Error('blocked');}}),false);
});
test('all locales format actual Luxembourg timetable clock without changing the service day',()=>{
 for(const lang of Object.keys(locales)){
   assert.equal(Intl.DateTimeFormat.supportedLocalesOf([locales[lang]]).length,1);
   assert.equal(fmtTime(25*3600+5*60,lang),'01:05');
   assert.equal(fmtTime(0,lang),'00:00');
   assert.equal(fmtTime(-60,lang),'23:59');
   assert.equal(fmtDate('2026-12-31',{},lang),new Intl.DateTimeFormat(locales[lang],{timeZone:'UTC'}).format(new Date('2026-12-31T12:00:00Z')));
 }
 assert.notEqual(fmtDate('2026-12-31',undefined,'fr'),fmtDate('2026-12-31',undefined,'de'));
 assert.equal(fmtNumber(1.5,{},'fr'),'1,5');
 assert.equal(lbDateFallback('2026-12-31',{weekday:'short',day:'numeric',month:'short'}),'Don., 31. Dez.');
});
test('formatting leaves official stop and line identifiers unchanged and handles translated counts',()=>{
 const stop='Luxembourg, Gare Centrale (Tram)',line='E22';
 for(const lang of Object.keys(locales)){
   const label=t('{line} to {destination}, {time}, board at {stop}. View full route',{line,destination:stop,stop,time:'07:00'},lang);
   assert.ok(label.includes(line)&&label.includes(stop));
   assert.notEqual(count(1,'{count} stop','{count} stops',lang),count(2,'{count} stop','{count} stops',lang));
 }
});
test('all literal translation calls and routing-worker messages resolve',()=>{
 for(const file of ['app','planner','lines','trip-details','i18n']){
   for(const match of read('dist/'+file+'.js').matchAll(/\bt\(('[^']*'|"[^"]*")/g)){
     const key=match[1].slice(1,-1);assert.ok(Object.hasOwn(messages.en,key),file+': '+key);
   }
 }
 for(const key of ['Calculating journey…','Loading the route network…','Calculating your journey…','Direct train','Latest departure','Earliest arrival','No vehicle changes','Earlier arrival','Later departure']){
   assert.ok(Object.hasOwn(messages.en,key),key);
 }
});
test('all language modules and translation helper are precached in the security-versioned offline shell',()=>{
 const sw=read('dist/sw.js');
 for(const lang of Object.keys(locales)){
   assert.ok(sw.includes('./locales/'+lang+'.js?v=20'));
   assert.ok(read('dist/i18n.js').includes('./locales/'+lang+'.js?v=20'));
 }
 assert.ok(sw.includes('./i18n.js?v=20'));
 assert.ok(read('dist/index.html').includes('app.js?v=20'));
 assert.match(read('dist/index.html'),/class="brandaccent" data-no-translate>Transit/);
 for(const lang of Object.keys(locales)){
   const fn=lang==='en'?'manifest.webmanifest':'manifest-'+lang+'.webmanifest';
   const manifest=JSON.parse(read('dist/'+fn));
   assert.equal(manifest.id,'./');assert.equal(manifest.lang,lang);assert.equal(manifest.short_name,'LuxTransit');
   assert.ok(sw.includes('./'+fn));
 }
});
