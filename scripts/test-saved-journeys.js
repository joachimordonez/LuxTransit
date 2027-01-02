import {test} from 'node:test';
import assert from 'node:assert/strict';
import {savedJourneys,updateSavedJourneys,clearPersonalData,setHistoryEnabled,rememberJourney,restoreJourney,writeLocal,readLocal,MAX_SAVED_JOURNEYS} from '../dist/privacy.js';
const storage=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
const journey=(id,name=id)=>({type:'add',id,name,from:'A',to:'B',mode:'train',walk:false,includeSchool:false});
test('explicit saves persist preferences independently of automatic history',()=>{
 const s=storage();setHistoryEnabled(false,s);
 assert.ok(updateSavedJourneys(journey('a','School'),s));rememberJourney('A','B',s);
 assert.equal(restoreJourney(s),null);
 assert.deepEqual(savedJourneys(s),[{id:'a',name:'School',from:'A',to:'B',mode:'train',walk:false,includeSchool:false}]);
 assert.ok(updateSavedJourneys(journey('b','Work'),s));
 assert.ok(updateSavedJourneys({type:'rename',id:'a',name:'  Home  '},s));
 assert.ok(updateSavedJourneys({type:'move',id:'a',delta:1},s));
 assert.deepEqual(savedJourneys(s).map(x=>x.name),['Work','Home']);
 assert.ok(updateSavedJourneys({type:'delete',id:'b'},s));assert.equal(savedJourneys(s).length,1);
 writeLocal('language','lb',s);writeLocal('theme','og',s);assert.ok(clearPersonalData(s));assert.equal(savedJourneys(s).length,0);assert.equal(readLocal('language',null,s),'lb');assert.equal(readLocal('theme',null,s),'og');
});
test('malformed, duplicated, overly long and failed writes are rejected',()=>{
 const s=storage();assert.equal(updateSavedJourneys(journey('a',''),s),false);
 assert.ok(updateSavedJourneys(journey('a','<img onerror=alert(1)>'),s));
 assert.equal(savedJourneys(s)[0].name,'<img onerror=alert(1)>');
 assert.equal(updateSavedJourneys(journey('a','duplicate'),s),false);
 assert.equal(updateSavedJourneys({type:'move',id:'a',delta:-1},s),false);
 assert.equal(updateSavedJourneys({type:'rename',id:'a',name:'x'.repeat(81)},s),false);
 writeLocal('savedJourneys',[null,{},...savedJourneys(s),...savedJourneys(s)],s);assert.equal(savedJourneys(s).length,1);
 for(let i=1;i<MAX_SAVED_JOURNEYS;i++)assert.ok(updateSavedJourneys(journey(String(i)),s));
 assert.equal(updateSavedJourneys(journey('extra'),s),false);
 assert.equal(updateSavedJourneys(journey('x'),{getItem:()=>null,setItem(){throw Error('quota')}}),false);
});
test('late-hours preference round trips, while existing saved journeys remain valid',()=>{
 const s=storage();assert.ok(updateSavedJourneys(journey('old'),s));assert.ok(updateSavedJourneys({...journey('late'),lateOnly:true},s));
 assert.equal(savedJourneys(s)[0].lateOnly,undefined);assert.equal(savedJourneys(s)[1].lateOnly,true);
 writeLocal('savedJourneys',[{...savedJourneys(s)[1],lateOnly:'true'}],s);assert.equal(savedJourneys(s).length,0);
});
