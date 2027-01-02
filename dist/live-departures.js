import {DAY,daysBetween,shiftDate,fold} from './timetable.js?v=21';

export const LIVE_API='https://luxtransit-api.joachimordonez.workers.dev';
export const LIVE_LOOKBACK=2*3600;
const MAX_BYTES=1000000,MAX_ROWS=250;
export function liveStopId(stop){return /^000(\d{9})$/.exec(stop?.[0]??'')?.[1]??null;}
function stamp(date,time){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof time!=='string')return null;
 const ms=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)return null;
 const m=/^(\d{2}):([0-5]\d)(?::([0-5]\d))?$/.exec(time);
 if(!m||Number(m[1])>47)return null;
 const seconds=Number(m[1])*3600+Number(m[2])*60+Number(m[3]??0);
 return {date:shiftDate(date,Math.floor(seconds/DAY)),seconds:seconds%DAY};
}
const absolute=(s,base)=>daysBetween(s.date,base)*DAY+s.seconds;
const lineKey=value=>fold(value.replace(/^(bus|tram|train)\s+/i,'')).replace(/ /g,'');
const clean=value=>typeof value==='string'&&value.length<=200&&value.trim()!==''?value:null;
const key=(line,head,seconds)=>JSON.stringify([lineKey(line),fold(head),Math.floor(seconds/60)]);
export function normalizeLivePayload(payload){
 if(!Array.isArray(payload?.Departure)||payload.Departure.length>MAX_ROWS)throw Error('Invalid live response');
 return payload.Departure.flatMap(item=>{
  const name=clean(item?.name),direction=clean(item?.direction),planned=stamp(item?.date,item?.time);
  if(!name||!direction||!planned)return [];
  // The live API names trains by category and train number (RE 6814);
  // ProductAtStop.line is the published line ID shared with GTFS.
  const rail=/^(TGV|TER|RE|RB|IC)\s+\d+$/i.exec(name);
  const line=clean(item.ProductAtStop?.line)??(rail?.[1]??name);
  const kind=rail?'train':/^(bus|tram|train)\s+/i.exec(name)?.[1]?.toLowerCase();
  const cancelled=item.cancelled===true||['CANCELLED','CANCELED','CANCEL'].includes(typeof item.JourneyStatus==='string'?item.JourneyStatus.toUpperCase():'');
  let actual=stamp(item.rtDate??item.date,item.rtTime);
  // A date-free clock change across midnight is ambiguous. Never guess its day.
  if(actual&&item.rtDate==null&&Math.abs(absolute(actual,planned.date)-planned.seconds)>12*3600)actual=null;
  return [{line,kind,direction,planned,actual,cancelled}];
 });
}
async function boundedJSON(response){
 if(!response.ok||!/^application\/(?:json|[\w.+-]+\+json)(?:\s*;|$)/i.test(response.headers.get('Content-Type')??''))throw Error('Live response unavailable');
 const length=Number(response.headers.get('Content-Length'));
 if(length>MAX_BYTES||!response.body)throw Error('Invalid live response size');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>MAX_BYTES)throw Error('Invalid live response size');
   body+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 }catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
}
class LiveQuotaError extends Error{
 constructor(retryAfter){super('Live request limit reached');const value=/^\d+$/.test(retryAfter??'')?Number(retryAfter):60;this.retryAfter=Math.min(86400,Math.max(1,value||60));}
}
export async function fetchLiveDepartures(stopId,{fetchImpl=globalThis.fetch,signal}={}){
 if(!/^\d{9}$/.test(stopId))throw Error('Invalid stop ID');
 const url=new URL('/api/departures',LIVE_API);url.searchParams.set('stopId',stopId);
 const response=await fetchImpl(url,{headers:{Accept:'application/json'},cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
 if(response.status===429)throw new LiveQuotaError(response.headers.get('Retry-After'));
 return normalizeLivePayload(await boundedJSON(response));
}
// Bounded, memory-only cache: no live data in localStorage or the service worker.
export function createLiveCache({fetchImpl=globalThis.fetch,now=Date.now,limit=32,timeout=8000}={}){
 const entries=new Map();let retryAt=0;
 function invalidate(stop){const id=liveStopId(stop),record=entries.get(id);if(record?.status!=='loading')entries.delete(id);}
 function clear(){for(const record of entries.values())record.controller.abort();entries.clear();}
 function get(stop){
  const id=liveStopId(stop);if(!id)return null;
  let record=entries.get(id);
  if(record&&(record.status==='loading'||now()<record.expiresAt)){entries.delete(id);entries.set(id,record);return record;}
  // One shared cooldown applies across stop changes, even manual Refresh.
  if(now()<retryAt)return null;
  // Evict the oldest completed record first; do not generate duplicate in-flight work.
  if(entries.has(id))entries.delete(id);
  if(entries.size>=limit){
   const victim=[...entries].find(([,r])=>r.status!=='loading');
   if(!victim)return null;
   entries.delete(victim[0]);
  }
  const controller=new AbortController();
  record={status:'loading',departures:[],expiresAt:Infinity,checkedAt:null,controller,refreshScheduled:false};
  entries.set(id,record);
  record.promise=(async()=>{
   const timer=setTimeout(()=>controller.abort(),timeout);
   try{
    const items=await fetchLiveDepartures(id,{fetchImpl,signal:controller.signal});
    if(controller.signal.aborted)throw Error('Aborted');
    record.departures=items;record.checkedAt=now();record.status='ready';record.expiresAt=now()+30000;
   }catch(error){
    if(error instanceof LiveQuotaError)retryAt=Math.max(retryAt,now()+error.retryAfter*1000);
    record.status='error';record.departures=[];record.expiresAt=now()+15000;
   }
   finally{clearTimeout(timer);}
   return record;
  })();
  return record;
 }
 return {get,invalidate,clear,isCurrent:(stop,record)=>entries.get(liveStopId(stop))===record};
}
function index(items,keyFn){
 const map=new Map();
 for(const item of items){const k=keyFn(item);const list=map.get(k)??[];list.push(item);map.set(k,list);}
 return map;
}
// Match by line, scheduled minute AND destination. Ambiguous matches in either
// dataset remain scheduled. Keep the original GTFS time and trip references.
export function annotateLiveDepartures(departures,liveItems,baseDate,allScheduled=departures){
 const liveIndex=index(liveItems,item=>key(item.line,item.direction,absolute(item.planned,baseDate)));
 const scheduledIndex=index(allScheduled,item=>key(item.line,item.head,item.absolute));
 return departures.map(item=>{
  const k=key(item.line,item.head,item.absolute),matches=liveIndex.get(k);
  let live=null;
  if(matches?.length===1&&scheduledIndex.get(k)?.length===1){
   const match=matches[0];
   // Explicit vehicle type, where supplied, must agree as well.
   const kind=match.kind;
   if(!kind||kind===item.kind){
    if(match.cancelled)live={cancelled:true};
    else if(match.actual){
     const actualAbsolute=absolute(match.actual,baseDate),delayMinutes=Math.floor(actualAbsolute/60)-Math.floor(absolute(match.planned,baseDate)/60);
     live={cancelled:false,actualAbsolute,delayMinutes};
    }
   }
  }
  return live?{...item,live}:item;
 });
}
export function mergeLiveBoard(departures,liveItems,baseDate,nowSeconds,allScheduled=departures,limit=150){
 const merged=annotateLiveDepartures(departures,liveItems,baseDate,allScheduled).filter(item=>{
  if(item.absolute<nowSeconds&&(!item.live||item.live.cancelled))return false;
  return !item.live||item.live.cancelled||item.live.actualAbsolute>=nowSeconds;
 });
 const time=item=>item.live&&!item.live.cancelled?item.live.actualAbsolute:item.absolute;
 return merged.sort((a,b)=>time(a)-time(b)||a.absolute-b.absolute).slice(0,limit);
}

// Count only explicit, unambiguously matched updates; unknown rows are not on time.
export function liveSummary(departures){
 const summary={matched:0,delayed:0,cancelled:0};
 for(const item of departures){if(!item.live)continue;summary.matched++;if(item.live.cancelled)summary.cancelled++;else if(item.live.delayMinutes>0)summary.delayed++;}
 return summary;
}
export function affectedDeparture(item){return !!(item.live&&(item.live.cancelled||item.live.delayMinutes>0));}
