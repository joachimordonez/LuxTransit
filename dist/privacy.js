// Keep preference and transit history keys separate; do not touch unrelated origin storage.
const PREFIX='luxtransit.';
export const PERSONAL_KEYS=Object.freeze(['favorites','lines','lastJourney','lastStop']);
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
