import en from './locales/en.js?v=19';
import lb from './locales/lb.js?v=19';
import fr from './locales/fr.js?v=19';
import de from './locales/de.js?v=19';
import {readLocal,writeLocal} from './privacy.js?v=19';
export const messages=Object.freeze({en,lb,fr,de});
export const locales=Object.freeze({en:'en-GB',lb:'lb-LU',fr:'fr-LU',de:'de-LU'});
export function resolveLanguage(saved,preferred=[]){
  if(typeof saved==='string'&&Object.hasOwn(messages,saved))return saved;
  for(const candidate of preferred){const code=typeof candidate==='string'?candidate.toLowerCase().split('-')[0]:'';if(Object.hasOwn(messages,code))return code;}
  return 'en';
}
export function readLanguage(storage,preferred=globalThis.navigator?.languages??[globalThis.navigator?.language]){
  return resolveLanguage(readLocal('language',null,storage),preferred);
}
export function saveLanguage(language,storage){return Object.hasOwn(messages,language)&&writeLocal('language',language,storage);}
export function initializeLanguage(storage,preferred=globalThis.navigator?.languages??[globalThis.navigator?.language]){
  const saved=readLocal('language',null,storage),selected=resolveLanguage(saved,preferred);
  if(saved!==selected)saveLanguage(selected,storage);
  return selected;
}
export const language=initializeLanguage();
export function t(key,params={},lang=language){
  const value=messages[lang]?.[key]??en[key]??key;
  return value.replace(/\{(\w+)\}/g,(match,name)=>Object.hasOwn(params,name)?String(params[name]):match);
}
const lbNative=Intl.DateTimeFormat.supportedLocalesOf(['lb-LU']).length>0;
const lbMonth=['Jan.','Feb.','Mäe.','Abr.','Mee','Jun.','Jul.','Aug.','Sep.','Okt.','Nov.','Dez.'];
const lbWeek=['Son.','Méi.','Dën.','Mët.','Don.','Fre.','Sam.'];
// Some Chromium builds omit Luxembourgish ICU data. Use the same calendar
// and short labels as the Luxembourgish Unicode CLDR data for app dates.
export function lbDateFallback(date,options){
  const day=new Date(date+'T12:00:00Z');
  const chunks=[];
  if(options.weekday)chunks.push(lbWeek[day.getUTCDay()]+',');
  if(options.day)chunks.push(day.getUTCDate()+'.');
  if(options.month)chunks.push(lbMonth[day.getUTCMonth()]);
  if(options.year)chunks.push(String(day.getUTCFullYear()));
  return chunks.length?chunks.join(' '):day.getUTCDate()+'.'+(day.getUTCMonth()+1)+'.'+day.getUTCFullYear();
}
const formatterCache=new Map();
function formatter(kind,locale,options){
 const key=kind+':'+locale+':'+JSON.stringify(options);
 if(!formatterCache.has(key)){formatterCache.set(key,new Intl[kind](locale,options));if(formatterCache.size>32)formatterCache.delete(formatterCache.keys().next().value);}
 return formatterCache.get(key);
}
export function fmtNumber(value,options={},lang=language){return formatter('NumberFormat',lang==='lb'&&!lbNative?'de-LU':locales[lang]??locales.en,options).format(value);}
export function count(n,one,many,lang=language){return t(n===1?one:many,{count:fmtNumber(n,{},lang)},lang);}
export function fmtDate(date,options={year:'numeric',month:'short',day:'numeric'},lang=language){
  if(lang==='lb'&&!lbNative)return lbDateFallback(date,options);
  return formatter('DateTimeFormat',locales[lang]??locales.en,{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
}
export function fmtTime(seconds,lang=language){
  return formatter('DateTimeFormat',locales[lang]??locales.en,{timeZone:'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(((seconds%86400+86400)%86400)*1000));
}
export function relativeDay(offset){return offset===0?t('Today'):offset===1?t('Tomorrow'):t('+{count} days',{count:fmtNumber(offset)});}
// Translate only the initial static DOM. Never translate subsequently rendered official GTFS names.
export function translateStaticUI(doc=document,lang=language){
  doc.documentElement.lang=lang;
  const manifest=doc.querySelector('link[rel=manifest]');if(manifest)manifest.setAttribute('href',lang==='en'?'manifest.webmanifest':'manifest-'+lang+'.webmanifest');
  const walker=doc.createTreeWalker(doc.documentElement,4);
  while(walker.nextNode()){
    const n=walker.currentNode,raw=n.nodeValue,key=raw.trim();
    if(Object.hasOwn(en,key)&&!n.parentElement.closest('script,style,[data-no-translate]'))n.nodeValue=raw.replace(key,t(key,{},lang));
  }
  for(const e of doc.querySelectorAll('[aria-label],[title],[placeholder],meta[name="description"]')){
    for(const a of ['aria-label','title','placeholder','content']){const k=e.getAttribute(a);if(k&&Object.hasOwn(en,k))e.setAttribute(a,t(k,{},lang));}
  }
}
