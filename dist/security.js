// Security of links, timetable loading and local preferences. No external dependencies.
import {DATA_ASSETS} from './data-manifest.js?v=18';
export const APPROVED_HOSTS = Object.freeze(['www.mobiliteit.lu','mobiliteit.lu','data.public.lu','creativecommons.org']);
export function approvedURL(value) {
  if(typeof value!=='string'||!value.startsWith('https://')||/[\s\\\x00-\x1f\x7f]/u.test(value))return null;
  try {
    const u=new URL(value);
    // Compare the raw authority as well: no credentials, escaped hosts or ambiguous parsing.
    const authority=value.slice(8).split(/[/?#]/,1)[0].toLowerCase();
    if(u.protocol!=='https:'||u.username||u.password||u.port||
      !APPROVED_HOSTS.includes(u.hostname)||![u.hostname,u.hostname+':443'].includes(authority))return null;
    return u.href;
  }catch{return null;}
}
export function secureExternalLink(anchor,value) {
  const url=approvedURL(value);
  if(!url){anchor.removeAttribute('href');return false;}
  anchor.href=url;anchor.target='_blank';anchor.rel='noopener noreferrer';anchor.referrerPolicy='no-referrer';return true;
}
export function dataAsset(path) {
  if(typeof path!=='string'||!/^data\/(?:stops|catalog|routing|lines|board-\d+|shape-\d+)\.json$/.test(path)||!Object.hasOwn(DATA_ASSETS,path))
    throw new Error('Unrecognized timetable asset');
  return DATA_ASSETS[path];
}
export function dataURL(path,base=import.meta.url) {
  const asset=dataAsset(path),url=new URL(path,base);
  url.searchParams.set('v',asset.sha256);
  return url.href;
}
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const text=x=>typeof x==='string'&&x.length<=4096;
const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const arr=(x,f,min=0,max=500000)=>Array.isArray(x)&&x.length>=min&&x.length<=max&&x.every(f);
const tuple=(x,n)=>Array.isArray(x)&&x.length===n;
const lat=x=>Number.isFinite(x)&&Math.abs(x)<=90;
const lon=x=>Number.isFinite(x)&&Math.abs(x)<=180;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const category=x=>['bus','school','night','unclassified','train','tram','other'].includes(x);
const boolean=x=>typeof x==='boolean';
const pair=x=>tuple(x,2)&&int(x[0],0,500000)&&int(x[1],0,10000);
const refs=x=>pair(x)||arr(x,pair,0,5000);
const urlOrBlank=x=>x===''||approvedURL(x)!==null;
const seconds=x=>int(x,0,604800);
function check(ok,path){if(!ok)throw new Error('Invalid timetable schema: '+path);}
export function validateData(path,x,context={}) {
  dataAsset(path);const cat=context.catalog;
  const routeCount=cat?.routes.length??50000, serviceCount=cat?.services.length??50000, headCount=cat?.heads.length??50000, stopCount=context.stops?.length??cat?.stopCount??50000;
  if(path==='data/stops.json'){
    check(arr(x,s=>tuple(s,5)&&text(s[0])&&s[0].length>0&&text(s[1])&&lat(s[2])&&lon(s[3])&&int(s[4],0,9999)&&Object.hasOwn(DATA_ASSETS,'data/board-'+s[4]+'.json'),1,50000)&&new Set(x.map(s=>s[0])).size===x.length,path);
    if(cat)check(x.length===cat.stopCount,path);
  }else if(path==='data/catalog.json'){
    check(isObject(x)&&day(x.first)&&day(x.last)&&day(x.datasetDate)&&x.first<=x.last&&approvedURL(x.source)&&int(x.stopCount,1,50000)&&int(x.routeCount,1,50000)&&seconds(x.maxSeconds),path);
    const days=(Date.parse(x.last)-Date.parse(x.first))/86400000+1;
    check(int(days,1,3660)&&arr(x.services,s=>typeof s==='string'&&s.length===days&&/^[01]+$/.test(s),1,50000)&&arr(x.routes,r=>tuple(r,3)&&text(r[0])&&int(r[1],0,9999)&&text(r[2]),x.routeCount,x.routeCount)&&arr(x.heads,text,1,50000),path);
    check((x.publishedDate===undefined||day(x.publishedDate))&&(x.routeCategories===undefined||arr(x.routeCategories,category,x.routeCount,x.routeCount))&&(x.restrictedSchools===undefined||arr(x.restrictedSchools,boolean,x.routeCount,x.routeCount))&&(x.railStopIds===undefined||arr(x.railStopIds,text,0,50000)),path);
  }else if(path==='data/routing.json'){
    check(isObject(x)&&int(x.stopCount,1,50000)&&x.stopCount===(context.stops?.length??cat?.stopCount??x.stopCount)&&seconds(x.maxSeconds)&&arr(x.heads,text,1,50000),path);
    check(arr(x.patterns,p=>tuple(p,2)&&arr(p[0],i=>int(i,0,x.stopCount-1),2,10000)&&arr(p[1],i=>int(i,0,3),p[0].length,p[0].length),1,50000)&&arr(x.profiles,p=>arr(p,i=>int(i,-604800,604800),4,20000)&&p.length%2===0&&p.every((t,i)=>i===0||t>=p[i-1]),1,50000),path);
    check(arr(x.trips,t=>tuple(t,6)&&int(t[0],0,x.patterns.length-1)&&int(t[1],0,x.profiles.length-1)&&int(t[2],0,routeCount-1)&&int(t[3],0,serviceCount-1)&&int(t[4],0,x.heads.length-1)&&seconds(t[5])&&x.profiles[t[1]].length===x.patterns[t[0]][0].length*2,1,500000),path);
    check(arr(x.minimum,seconds,x.stopCount,x.stopCount)&&arr(x.walk,row=>arr(row,w=>tuple(w,3)&&int(w[0],0,x.stopCount-1)&&seconds(w[1])&&int(w[2],0,10000),0,10000),x.stopCount,x.stopCount),path);
    check(x.transferRules===undefined||arr(x.transferRules,row=>arr(row,r=>tuple(r,3)&&int(r[0],-1,routeCount-1)&&int(r[1],-1,routeCount-1)&&int(r[2],-1,604800),0,10000),x.stopCount,x.stopCount),path);
    check(x.tripShapes===undefined||arr(x.tripShapes,i=>int(i,-1,319999)&& (i<0||Object.hasOwn(DATA_ASSETS,'data/shape-'+Math.floor(i/32)+'.json')),x.trips.length,x.trips.length),path);
  }else if(path==='data/lines.json'){
    check(isObject(x)&&day(x.sourceDate)&&approvedURL(x.schoolSource)&&approvedURL(x.nightSource)&&arr(x.entries,e=>isObject(e)&&(e.rid===null||int(e.rid,0,routeCount-1))&&text(e.code)&&text(e.operator)&&category(e.category)&&boolean(e.restricted)&&arr(e.schools,text,0,5000)&&text(e.summary)&&urlOrBlank(e.url)&&arr(e.stops,i=>int(i,0,stopCount-1),0,50000)&&boolean(e.late),1,50000),path);
  }else if(path.startsWith('data/board-')){
    check(isObject(x)&&Object.keys(x).length<=24&&Object.entries(x).every(([id,groups])=>text(id)&&id!=='__proto__'&&id!=='constructor'&&id!=='prototype'&&arr(groups,g=>Array.isArray(g)&&(g.length===5||g.length===6)&&int(g[0],0,routeCount-1)&&int(g[1],0,headCount-1)&&int(g[2],0,serviceCount-1)&&int(g[3],0,3)&&arr(g[4],seconds,1,50000)&&g[4].every((t,i)=>i===0||t>=g[4][i-1])&&(g.length===5||arr(g[5],refs,g[4].length,g[4].length)),0,50000)),path);
    if(context.stops){const shard=Number(path.match(/board-(\d+)/)[1]);const ids=context.stops.filter(s=>s[4]===shard).map(s=>s[0]);check(ids.length===Object.keys(x).length&&ids.every(id=>Object.hasOwn(x,id)),path);}
  }else if(path.startsWith('data/shape-')){
    check(arr(x,shape=>arr(shape,p=>tuple(p,2)&&lat(p[0])&&lon(p[1]),0,10000),1,32),path);
  }
  return x;
}
export async function verifiedBytes(response,asset,cryptoImpl=globalThis.crypto) {
  if(!response.ok||response.redirected)throw new Error('Timetable unavailable');
  if(!/^application\/(?:json|[^;]+\+json)(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw new Error('Unexpected timetable content type');
  if(!cryptoImpl?.subtle)throw new Error('Secure context required for timetable verification');
  // Stream to enforce the known maximum even when Content-Length is absent or compressed.
  const reader=response.body?.getReader();
  if(!reader)throw new Error('Missing timetable response');
  const bytes=new Uint8Array(asset.bytes);let offset=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>bytes.length)throw new Error('Timetable too large');bytes.set(value,offset);offset+=value.length;}}catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
  if(offset!==bytes.length)throw new Error('Incomplete timetable');
  const sha=Array.from(new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(sha!==asset.sha256)throw new Error('Timetable version mismatch');
  return bytes;
}
export async function fetchJSON(path,context={},options={}) {
  const asset=dataAsset(path),controller=new AbortController(),timeout=options.timeout??20000;
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const response=await (options.fetchImpl??fetch)(dataURL(path),{signal:controller.signal,redirect:'error',cache:'default',credentials:'same-origin'});
    const bytes=await verifiedBytes(response,asset,options.cryptoImpl??globalThis.crypto);
    return validateData(path,JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),context);
  }catch(error){if(controller.signal.aborted)throw new Error('Timetable download timed out');throw error;}finally{clearTimeout(timer);}
}

// Shared, verified immutable graph for the line search and full-route viewer.
let sharedGraph;
export function sharedRoutingData(context={}){
 if(!sharedGraph)sharedGraph=fetchJSON('data/routing.json',context).catch(error=>{sharedGraph=null;throw error;});
 return sharedGraph;
}
