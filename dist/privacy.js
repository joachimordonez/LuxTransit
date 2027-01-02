// Keep preference and transit history keys separate; do not touch unrelated origin storage.
const PREFIX='luxtransit.';
export const PERSONAL_KEYS=Object.freeze(['favorites','lines','lastJourney','lastStop','savedJourneys']);
export function readLocal(key,fallback,storage){try{return JSON.parse((storage??globalThis.localStorage).getItem(PREFIX+key))??fallback;}catch{return fallback;}}
export function writeLocal(key,value,storage){try{(storage??globalThis.localStorage).setItem(PREFIX+key,JSON.stringify(value));return true;}catch{return false;}}
export function removeLocal(key,storage){try{(storage??globalThis.localStorage).removeItem(PREFIX+key);return true;}catch{return false;}}
export function historyEnabled(storage){return readLocal('saveJourneyHistory',true,storage)!==false;}
export function setHistoryEnabled(enabled,storage){
  const saved=writeLocal('saveJourneyHistory',Boolean(enabled),storage);
  const removed=enabled||removeLocal('lastJourney',storage);
  return saved&&removed;
}
export function rememberJourney(from,to,storage){
  if(!historyEnabled(storage))return removeLocal('lastJourney',storage);
  return writeLocal('lastJourney',[from,to],storage);
}
export function restoreJourney(storage){
  if(!historyEnabled(storage)){removeLocal('lastJourney',storage);return null;}
  const value=readLocal('lastJourney',null,storage);
  return Array.isArray(value)&&value.length===2&&value.every(s=>typeof s==='string')?value:null;
}
export function clearPersonalData(storage){
  // Attempt every key even if a single deletion throws.
  return PERSONAL_KEYS.map(key=>removeLocal(key,storage)).every(Boolean);
}

// Explicitly saved journeys are independent of automatic last-journey history.
export const MAX_SAVED_JOURNEYS=50;
export function savedJourneys(storage){
 const value=readLocal('savedJourneys',[],storage),seen=new Set();
 if(!Array.isArray(value))return [];
 return value.filter(j=>{
  if(!j||typeof j.id!=='string'||!j.id||j.id.length>80||seen.has(j.id)||typeof j.name!=='string'||!j.name.trim()||j.name.length>80||typeof j.from!=='string'||typeof j.to!=='string'||j.from===j.to||j.from.length>100||j.to.length>100||!['public','school','train'].includes(j.mode)||typeof j.walk!=='boolean'||typeof j.includeSchool!=='boolean'||(j.lateOnly!==undefined&&typeof j.lateOnly!=='boolean'))return false;
  seen.add(j.id);return true;
 }).slice(0,MAX_SAVED_JOURNEYS);
}
export function updateSavedJourneys(action,storage){
 const items=savedJourneys(storage),i=items.findIndex(j=>j.id===action.id);
 if(action.type==='add'){
  const name=String(action.name??'').trim();
  if(items.length>=MAX_SAVED_JOURNEYS||!name||name.length>80||i>=0||typeof action.id!=='string'||!action.id||action.id.length>80||typeof action.from!=='string'||typeof action.to!=='string'||!action.from||!action.to||action.from.length>100||action.to.length>100||action.from===action.to||!['public','school','train'].includes(action.mode))return false;
  items.push({id:action.id,name,from:action.from,to:action.to,mode:action.mode,walk:!!action.walk,includeSchool:!!action.includeSchool,...(action.lateOnly?{lateOnly:true}:{})});
 }else if(i<0)return false;
 else if(action.type==='rename'){
  const name=String(action.name??'').trim();if(!name||name.length>80)return false;items[i]={...items[i],name};
 }else if(action.type==='delete')items.splice(i,1);
 else if(action.type==='move'){
  const next=i+action.delta;if(![-1,1].includes(action.delta)||next<0||next>=items.length)return false;
  [items[i],items[next]]=[items[next],items[i]];
 }else return false;
 return writeLocal('savedJourneys',items,storage);
}
