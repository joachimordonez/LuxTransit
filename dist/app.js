import {t,fmtNumber,fmtDate,fmtTime,count as plural,relativeDay,language,saveLanguage,translateStaticUI} from './i18n.js?v=16';
import {fetchJSON,validateData,secureExternalLink} from './security.js?v=16';
import {readLocal as load,writeLocal as save,historyEnabled,setHistoryEnabled,clearPersonalData,removeLocal} from './privacy.js?v=16';
import {luxClock,fold,searchStops,distance,nextDepartures,DAY,shiftDate,nearbyStops} from './timetable.js?v=16';
import {initPlanner} from './planner.js?v=16';
import {initLines} from './lines.js?v=16';
import {createTripViewer} from './trip-details.js?v=16';
translateStaticUI();
const $=id=>document.getElementById(id); const els={search:$('search'),results:$('results'),fav:$('favorites'),favEmpty:$('fav-empty'),favCount:$('fav-count'),star:$('favorite'),name:$('board-name'),sub:$('board-sub'),list:$('departures'),status:$('board-status'),searchStatus:$('search-status'),date:$('date'),time:$('time'),more:$('more')};
const state={stops:[],catalog:null,selected:null,groups:null,filter:'all',planning:false,visible:12,queryMode:'popular',near:[],request:0,loading:false,error:null,routeId:null,renderId:0};
const TYPE={bus:t('Bus'),tram:t('Tram'),train:t('Train'),other:t('Transport')};const POPULAR=['Luxembourg, Gare Centrale','Luxembourg, Gare Centrale (Tram)','Luxembourg, Gare Centrale routière','Esch-sur-Alzette, Gare','Luxembourg, Hamilius','Kirchberg, Luxexpo'];
const PIN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
const RIGHT='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
let favorites=new Set((Array.isArray(load('favorites',[]))?load('favorites',[]):[]).filter(s=>typeof s==='string'));
let boardInitialized=false,locationRequest=0;let shardCache=new Map(),liveCache=new Map();let installPrompt=null;let planner=null;let lines=null;let tripViewer=null;
const node=(tag,cls,content)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content!==undefined)n.textContent=content;return n;};

function standalone(){return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;}
function clock(){const c=luxClock();$('clock').textContent=fmtTime(c.seconds); $('today').textContent=fmtDate(c.date,{weekday:'short',day:'numeric',month:'short'});if(document.visibilityState==='visible'&&!state.planning&&state.groups&&!$('departure-view').hidden&&!$('trip-dialog').open&&!document.activeElement?.closest('#departures'))renderDepartures();}
function stopButton(stop,km){const b=node('button','stoprow'+(state.selected?.[0]===stop[0]?' current':''));b.type='button';b.innerHTML=PIN;const n=node('span','stoptext');n.append(node('strong','',stop[1]));if(km!==undefined)n.append(node('small','',km<1000?t('{distance} m away',{distance:fmtNumber(Math.round(km/10)*10)}):t('{distance} km away',{distance:fmtNumber(km/1000,{minimumFractionDigits:1,maximumFractionDigits:1})})));b.append(n);const svg=node('span');svg.innerHTML=RIGHT;b.append(svg.firstChild);b.addEventListener('click',()=>selectStop(stop,true));return b;}
function renderResults(){els.results.dataset.mode=state.queryMode==='nearby'?'nearby':els.search.value.trim()?'search':'popular';els.results.replaceChildren();if(state.queryMode==='nearby'){els.searchStatus.textContent=state.near.length?t('{count} closest stops',{count:fmtNumber(state.near.length)}):t('No stops found nearby');for(const [stop,km] of state.near)els.results.append(stopButton(stop,km));return;}if(els.search.value.trim()){const r=searchStops(state.stops,els.search.value,50,new Set(state.catalog?.railStopIds??[]));els.searchStatus.textContent=r.length===50?t('First 50 matches'):plural(r.length,'{count} matching stop','{count} matching stops');for(const stop of r)els.results.append(stopButton(stop));return;}els.searchStatus.textContent=t('Popular stops');const results=POPULAR.map(name=>state.stops.find(s=>s[1]===name)).filter(Boolean);for(const stop of results.slice(0,4))els.results.append(stopButton(stop));}
function renderFavorites(){els.fav.replaceChildren();const st=state.stops.filter(s=>favorites.has(s[0]));for(const stop of st)els.fav.append(stopButton(stop));els.favEmpty.hidden=st.length>0;els.favCount.textContent=st.length?fmtNumber(st.length):'';const saved=state.selected&&favorites.has(state.selected[0]);els.star.classList.toggle('savedstar',!!saved);els.star.disabled=!state.selected;els.star.setAttribute('aria-label',saved?t('Remove stop from favourites'):t('Add stop to favourites'));els.star.title=saved?t('Remove from favourites'):t('Add to favourites');els.star.setAttribute('aria-pressed',String(!!saved));}
function showState(message){els.list.replaceChildren(node('div','state',message));els.status.textContent='';els.more.hidden=true;}
function getShard(key,force=false){if(force)shardCache.delete(key);if(shardCache.has(key)){const cached=shardCache.get(key);shardCache.delete(key);shardCache.set(key,cached);return cached;}if(!shardCache.has(key)){const p=fetchJSON(`data/board-${key}.json`,{catalog:state.catalog,stops:state.stops}).catch(e=>{shardCache.delete(key);throw e});shardCache.set(key,p);while(shardCache.size>16)shardCache.delete(shardCache.keys().next().value);}return shardCache.get(key);}
const LIVE_API="https://luxtransit-api.joachimordonez.workers.dev";
function liveStopId(stop){const match=/^000(\d{9})$/.exec(stop?.[0]??"");return match?.[1]??null;}
function canonicalLiveStamp(date,time){
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof time!=="string")return null;
 const dateMs=Date.parse(date+"T00:00:00Z");
 if(!Number.isFinite(dateMs)||new Date(dateMs).toISOString().slice(0,10)!==date)return null;
 const match=/^(\d{2}):([0-5]\d)(?::([0-5]\d))?$/.exec(time);
 if(!match)return null;
 let hour=Number(match[1]),day=date;
 if(hour>47)return null;
 if(hour>=24){day=shiftDate(date,Math.floor(hour/24));hour%=24;}
 return {date:day,time:String(hour).padStart(2,"0")+":"+match[2]};
}
function liveLine(value){return fold(String(value??"").replace(/^(bus|tram|train)\s*/i,"")).replace(/\s+/g,"");}
function getLiveRecord(stop,force=false){
 const apiStopId=liveStopId(stop);if(!apiStopId)return null;
 if(force)liveCache.delete(stop[0]);
 const now=Date.now();let record=liveCache.get(stop[0]);
 if(record&&now<record.expiresAt)return record;
 record={status:"loading",departures:[],expiresAt:now+15000,promise:null,refreshScheduled:false,checkedAt:null};
 record.promise=(async()=>{
  try{
   const url=new URL("/api/departures",LIVE_API);url.searchParams.set("stopId",apiStopId);
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
   let response,body;
   try{response=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",redirect:"error",signal:controller.signal});body=await response.text();}
   finally{clearTimeout(timer);}
   if(!response.ok||body.length>1000000)throw new Error("Live request unavailable");
   const payload=JSON.parse(body);
   if(!Array.isArray(payload?.Departure))throw new Error("Invalid live response");
   record.departures=payload.Departure.slice(0,250).filter(item=>item&&typeof item==="object").map(item=>({
    name:typeof item.name==="string"?item.name:"",
    direction:typeof item.direction==="string"?item.direction:"",
    date:item.date,time:item.time,rtDate:item.rtDate,rtTime:item.rtTime,
    cancelled:item.cancelled===true||(typeof item.JourneyStatus==="string"&&/cancel/i.test(item.JourneyStatus))
   }));
   record.status="ready";record.checkedAt=fmtTime(luxClock().seconds);record.expiresAt=Date.now()+30000;
  }catch{record.status="error";record.departures=[];record.expiresAt=Date.now()+15000;}
  return record;
 })();
 liveCache.set(stop[0],record);return record;
}
function applyLiveDepartures(departures,liveItems,baseDate){
 const byKey=new Map();
 for(const item of liveItems){
  const stamp=canonicalLiveStamp(item.date,item.time),line=liveLine(item.name);
  if(!stamp||!line)continue;
  const key=line+"|"+stamp.date+"|"+stamp.time,items=byKey.get(key)??[];
  items.push(item);byKey.set(key,items);
 }
 return departures.map(item=>{
  const seconds=((item.absolute%DAY)+DAY)%DAY;
  const scheduled=shiftDate(baseDate,Math.floor(item.absolute/DAY))+"|"+
   String(Math.floor(seconds/3600)).padStart(2,"0")+":"+String(Math.floor(seconds%3600/60)).padStart(2,"0");
  const candidates=byKey.get(liveLine(item.line)+"|"+scheduled)??[];
  let match=null;
  if(candidates.length===1)match=candidates[0];
  else if(candidates.length>1){
   const direction=fold(item.head),directed=candidates.filter(candidate=>candidate.direction&&fold(candidate.direction)===direction);
   if(directed.length===1)match=directed[0];
  }
  if(!match)return item;
  const planned=canonicalLiveStamp(match.date,match.time),actual=canonicalLiveStamp(match.rtDate||match.date,match.rtTime||match.time);
  if(!planned||!actual)return item;
  const delayMinutes=Math.round((Date.parse(actual.date+"T"+actual.time+":00Z")-Date.parse(planned.date+"T"+planned.time+":00Z"))/60000);
  return {...item,live:{time:actual.time,delayMinutes,cancelled:match.cancelled}};
 });
}
function clearLine(){state.routeId=null;$('board-line').value='';}
function setFilter(filter){state.filter=filter;state.visible=12;document.querySelectorAll('.filter').forEach(b=>{b.classList.toggle('active',b.dataset.kind===filter);b.setAttribute('aria-pressed',String(b.dataset.kind===filter));});}
async function selectStop(stop,scroll=false,force=false,preserveLine=false,remember=true){
 if(!stop)return;if(force)liveCache.delete(stop[0]);boardInitialized=true;if(!preserveLine&&!force&&state.selected?.[0]!==stop[0])clearLine();
 state.selected=stop;state.groups=null;state.error=null;state.loading=true;state.visible=12;state.renderId++;const request=++state.request;
 if(remember)save('lastStop',stop[0]);els.name.textContent=stop[1];els.sub.textContent=t('Luxembourg public transport · scheduled departures');renderResults();renderFavorites();showState(t('Loading departures…'));$('board-scope').hidden=true;
 if(scroll&&matchMedia('(max-width:760px)').matches)document.querySelector('.board').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
 try{const shard=await getShard(stop[4],force);if(request!==state.request)return;state.groups=shard[stop[0]]??[];state.loading=false;renderDepartures();}
 catch(e){if(request!==state.request)return;state.loading=false;state.error=e;showState(t('This departure board could not be loaded. Check your connection and tap Refresh.'));}
}
function reference(){const now=luxClock();if(!state.planning)return now;if(!els.date.value||!els.time.value)return null;const [h,m]=els.time.value.split(':').map(Number);return {date:els.date.value,time:els.time.value,seconds:h*3600+m*60};}
async function renderDepartures(){
 if(!state.groups||state.loading||!state.catalog)return;
 const renderId=++state.renderId,ref=reference(),scope=$('board-scope'),selected=state.selected;
 scope.hidden=true;
 if(!ref){showState(t('Choose a date and time to see departures.'));return;}
 const cat=state.catalog;if(ref.date<cat.first||ref.date>cat.last){showState(t('This date falls outside the available timetable ({first} to {last}).',{first:fmtDate(cat.first),last:fmtDate(cat.last)}));return;}
 const filter=state.filter,line=$('board-line').value.trim(),routeId=state.routeId;
 const matching=groups=>nextDepartures(groups,cat,ref.date,ref.seconds,filter,150,line,routeId);
 let departures=matching(state.groups).map(x=>({...x,stop:selected,meters:0}));let nearby=false;
 let nearbyFailures=0;
 if(!departures.length&&selected){
  // Stops for different transport modes at the same interchange have different GTFS IDs.
  // Show the actual nearby boarding stop rather than implying service at the selected stop.
  showState(t('Looking for matching departures at nearby stops…'));
  const possible=nearbyStops(state.stops,selected);
  const responses=await Promise.all(possible.map(async ({stop,meters})=>{try{const shard=await getShard(stop[4]);return matching(shard[stop[0]]??[]).map(x=>({...x,stop,meters}));}catch{nearbyFailures++;return [];}}));
  if(renderId!==state.renderId)return;
  departures=responses.flat().sort((a,b)=>a.absolute-b.absolute||a.meters-b.meters||a.line.localeCompare(b.line,undefined,{numeric:true})).slice(0,150);nearby=departures.length>0;
  if(nearby){scope.hidden=false;scope.textContent=t('No matching departures at {stop}. Showing nearby stops within 500 m (straight-line distance).',{stop:selected[1]});}
 }
 if(renderId!==state.renderId)return;
 const liveEligible=!state.planning&&ref.date===luxClock().date&&!nearby&&selected;
 if(liveEligible){
  const liveRecord=getLiveRecord(selected);
  if(liveRecord?.status==="loading"){
   els.sub.textContent=t("Loading live data…");
   if(!liveRecord.refreshScheduled){
    liveRecord.refreshScheduled=true;
    liveRecord.promise.then(()=>{
     liveRecord.refreshScheduled=false;
     if(state.selected?.[0]===selected[0]&&!state.planning&&!$("departure-view").hidden)renderDepartures();
    });
   }
  }else if(liveRecord?.status==="ready"){
   departures=applyLiveDepartures(departures,liveRecord.departures,ref.date);
   els.sub.textContent=t("Live data · checked at {time}",{time:liveRecord.checkedAt});
  }else els.sub.textContent=t("Scheduled departures · live updates unavailable");
 }else els.sub.textContent=t("Scheduled departures");
 els.list.replaceChildren();
 if(!departures.length&&nearbyFailures){showState(t('Some nearby departure boards could not be loaded. Check your connection and tap Refresh.'));return;}
 if(!departures.length){showState(t('No scheduled departures match this filter at this stop or nearby in the next 72 hours. Try a different line, stop or date.'));const reset=node('button','secondary board-reset',t('Clear filters'));reset.type='button';reset.addEventListener('click',()=>{clearLine();setFilter('all');renderDepartures();});if(filter!=='all'||line)els.list.append(reset);return;}
 for(const x of departures.slice(0,state.visible)){
  const row=node('button','dep-row departure-click');row.type='button';
  const pill=node('span',`linepill ${x.category==='school'?'school':x.category==='night'?'night':x.kind}`,x.line||TYPE[x.kind]);pill.setAttribute('aria-label',`${TYPE[x.kind]} ${x.line}`);
  const dest=node('div');dest.append(node('div','destination',x.head));const detail=[x.category==='school'?t('School bus'):x.category==='night'?t('Night bus'):x.category==='unclassified'?t('Unclassified bus'):TYPE[x.kind],x.pickup===2?t('Call ahead'):x.pickup===3?t('Arrange with driver'):null].filter(Boolean).join(' · ');
  dest.append(node('div','details',detail));if(nearby)dest.append(node('div','boarding-location',t('Board at {stop} · {distance} m',{stop:x.stop[1],distance:fmtNumber(x.meters)})));
  dest.append(node('span','trip-open-label',t('Full route')));
  const dateOffset=Math.floor(x.absolute/DAY),time=fmtTime(x.absolute),delta=Math.ceil((x.absolute-ref.seconds)/60);const timeBox=node('div','deptime');
  if(x.live?.cancelled){
   timeBox.append(node('strong','live-cancelled',t('Cancelled')));
   timeBox.append(node('small','',t('Scheduled {time}',{time})));
  }else if(x.live&&x.live.delayMinutes!==0){
   const delayKey=x.live.delayMinutes>0?'{minutes} min late':'{minutes} min early';
   timeBox.append(node('strong','live-time',x.live.time));
   timeBox.append(node('small','live-note',t('Scheduled {time}',{time})+' · '+t(delayKey,{minutes:fmtNumber(Math.abs(x.live.delayMinutes))})));
  }else if(state.planning){timeBox.append(node('strong','',time));timeBox.append(node('small','',fmtDate(shiftDate(ref.date,dateOffset))));}
  else{const label=dateOffset===0&&delta<60?delta<=0?t('Due'):t('{minutes} min',{minutes:fmtNumber(delta)}):time;timeBox.append(node('strong','',label));timeBox.append(node('small','',x.live?t('Live · {time}',{time:x.live.time}):dateOffset?`${relativeDay(dateOffset)} · ${time}`:label===time?t('Scheduled'):time));}
  row.setAttribute('aria-label',t('{line} to {destination}, {time}, board at {stop}. View full route',{line:x.line,destination:x.head,time:x.live?.cancelled?t('Cancelled, scheduled {time}',{time}):x.live?.time??time,stop:x.stop[1]}));
  row.append(pill,dest,timeBox);row.addEventListener('click',()=>tripViewer.open({...x,baseDate:ref.date,stopIndex:state.stops.indexOf(x.stop)}));els.list.append(row);
 }
 els.more.hidden=departures.length<=state.visible;els.status.textContent=nearby?plural(Math.min(state.visible,departures.length),'Showing {count} scheduled departure from nearby stops','Showing {count} scheduled departures from nearby stops'):plural(Math.min(state.visible,departures.length),'Showing {count} scheduled departure','Showing {count} scheduled departures');
}
function setPlanning(flag){state.planning=flag;$('now').classList.toggle('active',!flag);$('plan').classList.toggle('active',flag);$('now').setAttribute('aria-pressed',String(!flag));$('plan').setAttribute('aria-pressed',String(flag));$('plan-fields').hidden=!flag;const c=luxClock();if(flag){els.date.value=c.date;els.time.value=c.time;}state.visible=12;renderDepartures();}
els.search.addEventListener('input',()=>{state.queryMode='search';renderResults()});$('nearby').addEventListener('click',()=>{if(!navigator.geolocation){els.searchStatus.textContent=t('Location is not supported on this device.');return;}if(!state.stops.length)return;const button=$('nearby');const locationId=++locationRequest;button.disabled=true;els.searchStatus.textContent=t('Finding your location…');navigator.geolocation.getCurrentPosition(pos=>{button.disabled=false;if(locationId!==locationRequest)return;const {latitude,longitude}=pos.coords;state.near=state.stops.map(s=>[s,distance(latitude,longitude,s[2],s[3])]).sort((a,b)=>a[1]-b[1]).slice(0,15);els.search.value='';state.queryMode='nearby';renderResults();},()=>{button.disabled=false;if(locationId!==locationRequest)return;els.searchStatus.textContent=t('Location unavailable. You can still search by stop or town.');},{enableHighAccuracy:false,timeout:12000,maximumAge:60000});});
els.star.addEventListener('click',()=>{if(!state.selected)return;const id=state.selected[0];favorites.has(id)?favorites.delete(id):favorites.add(id);save('favorites',[...favorites]);renderFavorites()});
for(const btn of document.querySelectorAll('.filter'))btn.addEventListener('click',()=>{clearLine();setFilter(btn.dataset.kind);renderDepartures()});
$('board-line').addEventListener('input',()=>{state.routeId=null;state.visible=12;renderDepartures()});
$('now').addEventListener('click',()=>setPlanning(false));$('plan').addEventListener('click',()=>setPlanning(true));for(const field of [els.date,els.time])field.addEventListener('change',()=>{state.visible=12;renderDepartures()});els.more.addEventListener('click',()=>{state.visible+=12;renderDepartures()});$('refresh').addEventListener('click',()=>{if(state.selected)selectStop(state.selected,false,true);else init()});
$('settings').addEventListener('click',()=>$('about').showModal());$('close').addEventListener('click',()=>$('about').close());$('clear').addEventListener('click',()=>{favorites.clear();removeLocal('favorites');renderFavorites();$('about').close()});
const languageChoice=$('language-choice');languageChoice.value=language;languageChoice.addEventListener('change',()=>{if(saveLanguage(languageChoice.value)){location.reload();}else{languageChoice.value=language;$('language-status').hidden=false;$('language-status').textContent=t('Could not save your language. Check your browser settings.');}});
const privacyStatus=$('privacy-status'),historyChoice=$('save-journey-history');
historyChoice.checked=historyEnabled();
historyChoice.addEventListener('change',()=>{const ok=setHistoryEnabled(historyChoice.checked);historyChoice.checked=historyEnabled();privacyStatus.textContent=ok?(historyChoice.checked?t('Last journey saving enabled.'):t('Last journey removed; automatic saving disabled.')):t('Could not update browser storage. Check your browser settings.');});
function resetTransitMemory(){
  locationRequest++;$('nearby').disabled=false;state.near=[];state.queryMode='popular';els.search.value='';favorites.clear();
  planner?.clearPersonal();lines?.clearPersonal();tripViewer?.clearPersonal();
  clearLine();setFilter('all');setPlanning(false);renderFavorites();renderResults();
  const fallback=state.stops.find(s=>s[1]===POPULAR[0])||state.stops[0];if(fallback){if(!$('departure-view').hidden)selectStop(fallback,false,false,false,false);else{state.selected=fallback;state.groups=null;boardInitialized=false;state.request++;state.renderId++;}}
}
$('clear-personal').addEventListener('click',()=>{
  if(!window.confirm(t('Clear saved stops, lines, saved journeys and previous journey history from this browser?')))return;
  const ok=clearPersonalData();resetTransitMemory();
  privacyStatus.textContent=ok?t('Saved stops, lines, saved journeys and previous journey history cleared.'):t('Some browser storage could not be cleared. Check your browser settings.');
});
window.addEventListener('storage',e=>{
  if(e.key==='luxtransit.saveJourneyHistory'||e.key===null)historyChoice.checked=historyEnabled();
  if(e.key==='luxtransit.favorites'||e.key===null){const value=load('favorites',[]);favorites=new Set(Array.isArray(value)?value.filter(s=>typeof s==='string'):[]);renderFavorites();}
  if(e.key==='luxtransit.lines'||e.key===null)lines?.reloadSaved();
  if(e.key==='luxtransit.savedJourneys'||e.key===null)planner?.reloadSaved();
  if(e.key==='luxtransit.lastJourney'&&e.newValue===null)planner?.forgetJourney();
  if((e.key==='luxtransit.lastStop'&&e.newValue===null)||e.key===null){state.near=[];state.queryMode='popular';els.search.value='';const fallback=state.stops.find(s=>s[1]===POPULAR[0])||state.stops[0];if(fallback){if(!$('departure-view').hidden)selectStop(fallback,false,false,false,false);else{state.selected=fallback;state.groups=null;boardInitialized=false;state.request++;state.renderId++;}}}
});
for(const a of document.querySelectorAll('a[href]')){const value=a.getAttribute('href');if(value!=='./'&&value!=='#main-content'&&!secureExternalLink(a,value))a.removeAttribute('href');}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('install').hidden=standalone();});$('install').addEventListener('click',async()=>{if(!installPrompt)return;await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('install').hidden=true;});
function setView(view){const active=typeof view==='boolean'?(view?'journey':'departure'):view;for(const [id,panel] of [['journey','journey'],['departures','departure'],['lines','lines']]){const yes=active===panel;$(`${panel}-view`).hidden=!yes;$(`view-${id}`).classList.toggle('active',yes);$(`view-${id}`).setAttribute('aria-pressed',String(yes));}$('page-title').textContent=active==='journey'?t('Plan a journey'):active==='lines'?t('Line search'):t('Departures');$('page-subtitle').textContent=active==='journey'?t('Find a connection between any two stops.'):active==='lines'?t('School buses, night buses and timetables by line.'):t('Bus, tram and train timetables across Luxembourg.');if(active==='lines')lines?.load();else if(active==='departure'){if(!boardInitialized&&state.selected)selectStop(state.selected,false,false,false,false);else renderDepartures();}}
$('quick-stops').addEventListener('click',()=>{setView(false);$('saved-stops-heading').tabIndex=-1;$('saved-stops-heading').focus();$('saved-stops-panel').scrollIntoView({block:'start'});});$('quick-lines').addEventListener('click',()=>{setView('lines');lines?.showSaved();});
$('view-journey').addEventListener('click',()=>setView(true));$('view-departures').addEventListener('click',()=>setView(false));$('view-lines').addEventListener('click',()=>setView('lines'));$('board-as-start').addEventListener('click',()=>{if(planner&&state.selected){planner.setStart(state.selected);setView(true);planner.focusDestination();}});$('board-as-destination').addEventListener('click',()=>{if(planner&&state.selected){planner.setDestination(state.selected);setView(true);planner.focusStart();}});
async function init(){try{const [stops,catalog]=await Promise.all([fetchJSON('data/stops.json'),fetchJSON('data/catalog.json')]);validateData('data/stops.json',stops,{catalog});state.stops=stops;state.catalog=catalog;if(!tripViewer)tripViewer=createTripViewer(stops,catalog);if(!planner)planner=initPlanner(stops,catalog,()=>[...favorites],x=>tripViewer.open(x));if(!lines)lines=initLines(stops,catalog,(stop,rid,date)=>{setView(false);$('board-line').value=catalog.routes[rid][0];state.routeId=rid;setFilter('all');if(date){setPlanning(date!==luxClock().date);if(state.planning){els.date.value=date;els.time.value='00:00';}}selectStop(stop,true,false,true);},x=>tripViewer.open(x));if(!$('lines-view').hidden)lines.load();els.date.min=catalog.first;els.date.max=catalog.last;$('coverage').textContent=fmtDate(catalog.first)+' — '+fmtDate(catalog.last);$('dataset-count').textContent=t('{stops} stops · {routes} routes',{stops:fmtNumber(catalog.stopCount),routes:fmtNumber(catalog.routeCount)});renderResults();const stop=stops.find(s=>s[0]===load('lastStop',null))||stops.find(s=>s[1]===POPULAR[0])||stops[0];state.selected=stop;renderFavorites();if(!$('departure-view').hidden)await selectStop(stop,false,false,false,false);}catch(e){els.name.textContent=t('Timetable unavailable');els.searchStatus.textContent=t('Could not load stop index');showState(t('Check your connection and tap Refresh to retry.'));}}
clock();setInterval(clock,60000);init();
if('serviceWorker' in navigator){
  let applying=false,updateWorker=null;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applying)location.reload();});
  $('apply-update').addEventListener('click',()=>{if(updateWorker){applying=true;updateWorker.postMessage({type:'ACTIVATE_UPDATE'});}});
  window.addEventListener('load',async()=>{try{
    const reg=await navigator.serviceWorker.register('./sw.js',{type:'module',updateViaCache:'none'});
    const show=worker=>{if(worker&&navigator.serviceWorker.controller){updateWorker=worker;$('update-notice').hidden=false;}};
    show(reg.waiting);reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed')show(reg.waiting||worker);});});
    let lastUpdate=0;const checkUpdate=()=>{if(Date.now()-lastUpdate<15*60*1000)return;lastUpdate=Date.now();reg.update().catch(()=>{});};
    checkUpdate();document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkUpdate();});window.addEventListener('online',checkUpdate);
    setInterval(()=>{if(document.visibilityState==='visible')checkUpdate();},60*60*1000);
  }catch{/* Timetable fetches still work without the service worker. */}});
}
