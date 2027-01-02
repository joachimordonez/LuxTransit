export const DAY=86400;
export const isLateHour=seconds=>{const time=((seconds%DAY)+DAY)%DAY;return time>=22*3600||time<6*3600;};
const clockFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Luxembourg',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export const luxClock=(now=new Date())=>{const parts=Object.fromEntries(clockFormatter.formatToParts(now).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));return {date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`,seconds:Number(parts.hour)*3600+Number(parts.minute)*60+Number(parts.second)};};
const dayMillis=d=>Date.parse(`${d}T00:00:00Z`);
export const shiftDate=(d,n)=>new Date(dayMillis(d)+n*86400000).toISOString().slice(0,10);
export const daysBetween=(a,b)=>Math.round((dayMillis(a)-dayMillis(b))/86400000);
export const mode=t=>t===0?'tram':t===2?'train':t===3?'bus':'other';
export const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const normalizedStops=new WeakMap(),stopCollator=new Intl.Collator('fr');
export function searchStops(stops,query,limit=50,railIds=null){
 const q=fold(query),tokens=q.split(' ').filter(Boolean);if(!tokens.length)return [];
 let indexed=normalizedStops.get(stops);if(!indexed){indexed=stops.map(stop=>[stop,fold(stop[1])]);normalizedStops.set(stops,indexed);}
 const matches=[];
 for(const [stop,name] of indexed){const score=name===q?0:name.startsWith(q)?(railIds?.has(stop[0])?1:2):tokens.every(t=>name.includes(t))?3:Infinity;if(Number.isFinite(score))matches.push({stop,score});}
 return matches.sort((a,b)=>a.score-b.score||stopCollator.compare(a.stop[1],b.stop[1])).slice(0,limit).map(r=>r.stop);
}
export function distance(lat1,lon1,lat2,lon2){const r=Math.PI/180;const dLat=(lat2-lat1)*r,dLon=(lon2-lon1)*r;const a=Math.sin(dLat/2)**2+Math.cos(lat1*r)*Math.cos(lat2*r)*Math.sin(dLon/2)**2;return 6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));}
export function nextDepartures(groups,catalog,baseDate,seconds,filter='all',limit=100,line='',routeId=null){
 const anchor=daysBetween(baseDate,catalog.first);if(!Number.isFinite(anchor)||anchor<0||anchor>daysBetween(catalog.last,catalog.first))return[];
 const lookback=Math.max(1,Math.floor(catalog.maxSeconds/DAY)),hits=[],until=seconds+3*DAY;
 for(const [rid,hid,sid,pickup,times,tripRefs] of groups){
  const route=catalog.routes[rid],kind=mode(route[1]),category=catalog.routeCategories?.[rid]??kind;
  const special=['school','night','late'].includes(filter);
  if(routeId!==null&&rid!==routeId)continue;
  if(line&&fold(route[0]).replace(/ /g,'')!==fold(line).replace(/ /g,''))continue;
  if(filter!=='all'&&!special&&kind!==filter)continue;
  if((filter==='school'||filter==='night')&&category!==filter)continue;
  if(filter==='late'&&!['bus','train','tram'].includes(kind))continue;
  const service=catalog.services[sid];
  for(let offset=-lookback;offset<=3;offset++){
   const idx=anchor+offset;if(idx<0||idx>=service.length||service[idx]!=='1')continue;
   for(const [i,t] of times.entries()){
    const absolute=t+offset*DAY;if(absolute<seconds||absolute>=until)continue;
    if(filter==='late'&&!isLateHour(absolute))continue;
    const raw=tripRefs?.[i]??[], refs=typeof raw[0]==='number'?[raw]:[...raw];
    hits.push({line:route[0],kind,category,agency:route[2],head:catalog.heads[hid],absolute,pickup,rid,sid,scheduled:t,serviceOffset:offset,refs});
   }
  }
 }
 hits.sort((a,b)=>a.absolute-b.absolute||a.line.localeCompare(b.line,undefined,{numeric:true})||a.head.localeCompare(b.head));
 const seen=new Map(),out=[];
 for(const x of hits){
  const key=JSON.stringify([x.absolute,x.rid,x.head,x.pickup,x.serviceOffset]);const previous=seen.get(key);
  if(previous){for(const r of x.refs)if(!previous.refs.some(v=>v[0]===r[0]&&v[1]===r[1]))previous.refs.push(r);continue;}
  if(out.length>=limit)break;seen.set(key,x);out.push(x);
 }
 return out;
}
export function nearbyStops(stops,selected,radius=500,limit=24){
 return stops.filter(s=>s[0]!==selected[0]).map(stop=>({stop,meters:Math.round(distance(selected[2],selected[3],stop[2],stop[3]))})).filter(x=>x.meters<=radius).sort((a,b)=>a.meters-b.meters).slice(0,limit);
}
export function formatTime(absolute){const sec=((absolute%DAY)+DAY)%DAY;return `${String(Math.floor(sec/3600)).padStart(2,'0')}:${String(Math.floor(sec%3600/60)).padStart(2,'0')}`;}
export function dayLabel(offset){return offset===0?'Today':offset===1?'Tomorrow':`+${offset} days`;}

// Exact scheduled-second page cursors; search toward the requested side.
export function pageJourneyRequest(context,journeys,direction){
 const times=journeys.map(j=>context.arriveBy?j.arrival:j.departure);
 const boundary=times.length?(direction<0?Math.min(...times):Math.max(...times)):(context.page?.boundary??context.seconds);
 return {...context,seconds:boundary+direction,page:{direction:direction>0?1:-1,boundary}};
}
