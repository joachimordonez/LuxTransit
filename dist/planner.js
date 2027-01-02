import {t,fmtNumber,fmtDate,fmtTime,count as plural} from './i18n.js?v=21';
import {rememberJourney,restoreJourney,savedJourneys,updateSavedJourneys,MAX_SAVED_JOURNEYS} from './privacy.js?v=21';
import {pageJourneyRequest,searchStops,fold,luxClock,formatTime,shiftDate,DAY,distance} from './timetable.js?v=21';
import {eligibleBoardings,checkJourneyLive,legKey} from './journey-live.js?v=21';
const $=id=>document.getElementById(id);
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const POPULAR=['Luxembourg, Gare Centrale','Luxembourg, Gare Centrale (Tram)','Luxembourg, Gare Centrale routière','Esch-sur-Alzette, Gare','Kirchberg, Luxexpo','Mersch, Gare'];
const typeName={bus:t('Bus'),tram:t('Tram'),train:t('Train'),other:t('Public transport'),walk:t('Walk')};
const duration=s=>{const m=Math.max(0,Math.round(s/60)),h=Math.floor(m/60),r=m%60;return h?(r?t('{hours} h {minutes} min',{hours:fmtNumber(h),minutes:fmtNumber(r)}):t('{hours} h',{hours:fmtNumber(h)})):t('{minutes} min',{minutes:fmtNumber(m)});};
const dateOf=(base,t)=>shiftDate(base,Math.floor(t/DAY));
function dateText(base,t){const d=dateOf(base,t);return fmtDate(d,{day:'numeric',month:'short'});}
function chip(leg){return make('span',`j-chip ${['school','night'].includes(leg.category)?leg.category:leg.kind}`,leg.kind==='walk'?t('Walk'):leg.line||typeName[leg.kind]||t('Transit'));}
function timeBlock(base,t){const wrap=make('div','j-time-block');wrap.append(make('strong','',fmtTime(t)),make('small','',dateText(base,t)));return wrap;}
function legTime(base,t){const div=make('div','j-leg-time',fmtTime(t));if(Math.floor(t/DAY)!==0)div.append(make('small','',dateText(base,t)));return div;}
function liveLabel(live,date,leg){
 if(live.cancelled)return t('Cancelled, scheduled {time}',{time:fmtTime(leg.depart)});
 const time=fmtTime(live.actualAbsolute)+(Math.floor(live.actualAbsolute/DAY)!==Math.floor(leg.depart/DAY)?' · '+dateText(date,live.actualAbsolute):'');
 return t('Live · {time}',{time})+(live.delayMinutes?' · '+t(live.delayMinutes>0?'{minutes} min late':'{minutes} min early',{minutes:fmtNumber(Math.abs(live.delayMinutes))}):' · '+t('On time'));
}
function makeCard(plan,stops,date,open,openTrip,updates=new Map()){const card=make('details','j-card');card.open=open;const sum=make('summary','j-summary');
 const times=make('div','j-brief');const left=make('span'),right=make('span');left.append(make('strong','',fmtTime(plan.departure)),make('small','',dateText(date,plan.departure)));right.append(make('strong','',fmtTime(plan.arrival)),make('small','',dateText(date,plan.arrival)));times.append(left,make('span','journey-duration',duration(plan.duration)),right);
 const strip=make('div','journey-strip');let cursor=plan.departure;
 const segment=(kind,seconds,label)=>{const seg=make('span','journey-segment '+kind);seg.style.flexGrow=String(Math.max(1,seconds));if(kind!=='wait')seg.style.minWidth=kind==='walk'?'32px':'34px';const bar=make('i','segment-bar');seg.append(bar,make('span','segment-code',label));strip.append(seg);};
 for(const leg of plan.legs){if(leg.depart>cursor)segment('wait',leg.depart-cursor,'');segment(['school','night'].includes(leg.category)?leg.category:leg.kind,leg.arrive-leg.depart,leg.kind==='walk'?t('Walk'):leg.line||typeName[leg.kind]);cursor=leg.arrive;}
 const footer=make('div','j-summary-footer');footer.append(make('span','j-badge',t(plan.label)),make('span','',plan.rides===0?t('Walk only'):plan.transfers===0?t('Direct'):plural(plan.transfers,'{count} change','{count} changes')),make('span','j-chevron',t('Details ⌄')));
 sum.append(times,strip,footer);
 const liveRows=plan.legs.filter(l=>updates.has(legKey(l)));
 for(const leg of liveRows){
  const live=updates.get(legKey(leg));
  sum.append(make('div','j-live-summary '+(live.cancelled?'j-live-cancelled':live.delayMinutes>0?'j-live-delayed':''),leg.line+' · '+stops[leg.from][1]+' · '+liveLabel(live,date,leg)));
 }
 card.append(sum);
 const content=make('div','j-details');let previous=null;for(const leg of plan.legs){if(previous&&leg.depart-previous.arrive>=60){content.append(make('div','j-transfer',t('Wait {duration} at {stop}',{duration:duration(leg.depart-previous.arrive),stop:stops[leg.from][1]})));}const item=make('div','j-leg');const time=make('div','j-leg-time-column');time.append(legTime(date,leg.depart),legTime(date,leg.arrive));const line=make('div',`j-line-track ${leg.kind}`);line.append(make('i'),make('i'));const info=make('div','j-leg-info');info.append(make('strong','',stops[leg.from][1]));const meta=make('div','j-leg-meta');meta.append(chip(leg),make('span','',leg.kind==='walk'?t('Estimated {duration} · {distance} m straight-line',{duration:duration(leg.arrive-leg.depart),distance:fmtNumber(leg.meters)}):t('{kind} towards {destination} · {stops}',{kind:leg.category==='school'?t('School bus'):leg.category==='night'?t('Night bus'):leg.category==='unclassified'?t('Unclassified bus'):typeName[leg.kind]??t('Transport'),destination:leg.head,stops:plural(leg.stops,'{count} stop','{count} stops')})));info.append(meta);const live=updates.get(legKey(leg));if(live)info.append(make('p','j-live-summary '+(live.cancelled?'j-live-cancelled':live.delayMinutes>0?'j-live-delayed':''),liveLabel(live,date,leg)));info.append(make('strong','',stops[leg.to][1]));if(leg.kind!=='walk'&&Number.isInteger(leg.tripIndex)){const b=make('button','secondary trip-button',t('View full route'));b.type='button';b.addEventListener('click',()=>openTrip({line:leg.line,refs:[[leg.tripIndex,leg.position]],baseDate:date,serviceOffset:leg.serviceOffset,alightPos:leg.alightPos}));info.append(b);}item.append(time,line,info);content.append(item);previous=leg;}
 card.append(content);return card;}
export function initPlanner(stops,catalog,getFavorites,openTrip,liveServices){
 const index=new Map(stops.map((s,i)=>[s[0],i]));const railIds=new Set(catalog.railStopIds??[]),railStops=stops.filter(s=>railIds.has(s[0]));let pendingPage=null,later=false,arriveBy=false,schoolOnly=false,trainOnly=false,dialogArrival=false,travelDate=null,travelTime=null,worker=null,activeRequest=0,requestContext=null,lastJourneys=[],locationRequest=0;
 let liveRequest=0;
 const liveButton=$('j-check-live'),livePanel=$('j-live-panel'),liveStatus=$('j-live-status');
 const form=$('journey-form'),result=$('j-results'),find=$('j-find'),error=$('j-error');const fields={};
 function setError(text){error.textContent=text||'';error.hidden=!text;}
 function defaultOptions(){const ids=getFavorites?.()??[];const saved=stops.filter(s=>ids.includes(s[0]));const popular=POPULAR.map(name=>stops.find(s=>s[1]===name)).filter(Boolean);return [...new Map([...saved,...popular].map(s=>[s[0],s])).values()].filter(s=>!trainOnly||railIds.has(s[0])).slice(0,8);}
 function close(f){f.list.hidden=true;f.input.setAttribute('aria-expanded','false');f.input.removeAttribute('aria-activedescendant');f.active=-1;}
 function closeAll(){Object.values(fields).forEach(close);}
 function setStop(f,stop){f.selected=stop??null;f.input.value=stop?.[1]??'';f.clear.hidden=!f.input.value;close(f);setError('');}
 function activeOption(f,i){f.active=i;[...f.list.querySelectorAll('button')].forEach((b,j)=>{b.classList.toggle('highlight',j===i);b.setAttribute('aria-selected',String(j===i));});const b=f.list.querySelectorAll('button')[i];if(b){f.input.setAttribute('aria-activedescendant',b.id);b.scrollIntoView({block:'nearest'});}else f.input.removeAttribute('aria-activedescendant');}
 function show(f){Object.values(fields).filter(other=>other!==f).forEach(close);const query=f.input.value.trim();f.matches=query?searchStops(trainOnly?railStops:stops,query,10,railIds):defaultOptions();f.list.replaceChildren();if(!f.matches.length)f.list.append(make('p','',t('No matching stops. Try a town name.')));for(const [i,s] of f.matches.entries()){const b=make('button','',s[1]);if(railIds.has(s[0]))b.append(make('small','rail-stop-tag',t('Rail station')));b.type='button';b.id=`${f.input.id}-option-${i}`;b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.addEventListener('pointerdown',e=>e.preventDefault());b.addEventListener('click',()=>setStop(f,s));f.list.append(b);}f.list.hidden=false;f.input.setAttribute('aria-expanded','true');f.active=-1;}
 for(const name of ['from','to']){const f={input:$(`j-${name}`),list:$(`j-${name}-list`),clear:$(`j-${name}-clear`),selected:null,matches:[],active:-1};fields[name]=f;f.input.addEventListener('focus',()=>show(f));f.input.addEventListener('input',()=>{f.selected=null;f.clear.hidden=!f.input.value;setError('');show(f);});f.input.addEventListener('blur',()=>close(f));f.input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close(f);}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(f.list.hidden)show(f);if(f.matches.length)activeOption(f,Math.max(0,Math.min(f.matches.length-1,f.active+(e.key==='ArrowDown'?1:-1))));}else if(e.key==='Enter'&&!f.list.hidden&&f.matches.length){e.preventDefault();setStop(f,f.matches[Math.max(0,f.active)]);}});f.clear.addEventListener('click',()=>{setStop(f,null);f.input.focus();});}
 $('j-swap').addEventListener('click',()=>{const a=fields.from.selected,b=fields.to.selected,ta=fields.from.input.value,tb=fields.to.input.value;setStop(fields.from,b);setStop(fields.to,a);if(!b)fields.from.input.value=tb;if(!a)fields.to.input.value=ta;for(const f of Object.values(fields))f.clear.hidden=!f.input.value;});
 const chosenDate=$('j-date'),chosenTime=$('j-time'),timeDialog=$('journey-time-dialog');chosenDate.min=catalog.first;chosenDate.max=catalog.last;
 const readTime=t=>{const [h,m]=t.split(':').map(Number);return h*3600+m*60;};
 function refreshTimeLabel(){const c=luxClock();$('j-time-kind').textContent=arriveBy?t('Arrive by'):t('Depart');$('j-time-label').textContent=later?fmtDate(travelDate,{weekday:'short',day:'numeric',month:'short'})+' · '+fmtTime(readTime(travelTime)):t('Now');}
 function mode(flag){dialogArrival=flag;for(const [id,yes] of [['j-depart-mode',!flag],['j-arrive-mode',flag]]){$(id).classList.toggle('active',yes);$(id).setAttribute('aria-pressed',String(yes));}}
 function quick(min){const c=luxClock(),n=c.seconds+min*60;chosenDate.value=shiftDate(c.date,Math.floor(n/DAY));chosenTime.value=formatTime(n);}
 function showTime(){const c=luxClock();chosenDate.value=later?travelDate:c.date;chosenTime.value=later?travelTime:c.time;mode(arriveBy);timeDialog.showModal();}
 function rerunIfReady(){if(resolve(fields.from)&&resolve(fields.to))form.requestSubmit();}
 $('j-later').addEventListener('click',showTime);$('j-time-cancel').addEventListener('click',()=>timeDialog.close());
 $('j-depart-mode').addEventListener('click',()=>mode(false));$('j-arrive-mode').addEventListener('click',()=>mode(true));
 for(const b of timeDialog.querySelectorAll('[data-minutes]'))b.addEventListener('click',()=>quick(Number(b.dataset.minutes)));
 for(const [id,delta] of [['j-day-before',-1],['j-day-after',1]])$(id).addEventListener('click',()=>{const d=shiftDate(chosenDate.value||luxClock().date,delta);if(d>=catalog.first&&d<=catalog.last)chosenDate.value=d;});
 $('j-time-apply').addEventListener('click',()=>{if(!chosenDate.reportValidity()||!chosenTime.reportValidity()||!chosenDate.value||!chosenTime.value)return;later=true;arriveBy=dialogArrival;travelDate=chosenDate.value;travelTime=chosenTime.value;refreshTimeLabel();timeDialog.close();rerunIfReady();});
 $('j-now').addEventListener('click',()=>{later=false;arriveBy=false;refreshTimeLabel();rerunIfReady();});
 function selectMode(kind,rerun=true){schoolOnly=kind==='school';trainOnly=kind==='train';for(const [id,yes] of [['j-public',kind==='public'],['j-school-mode',schoolOnly],['j-train-mode',trainOnly]]){$(id).classList.toggle('active',yes);$(id).setAttribute('aria-pressed',String(yes));}$('j-mode-note').hidden=!schoolOnly&&!trainOnly;$('j-mode-note').textContent=trainOnly?t('Rail services only. Choose railway stations for direct trains.'):t('Dedicated school services. Most are reserved for pupils.');if(rerun)rerunIfReady();}
 $('j-public').addEventListener('click',()=>selectMode('public'));$('j-school-mode').addEventListener('click',()=>selectMode('school'));$('j-train-mode').addEventListener('click',()=>selectMode('train'));
 $('j-locate').addEventListener('click',()=>{if(!navigator.geolocation){setError(t('Location is unavailable. Search by stop name.'));return;}const b=$('j-locate'),locationId=++locationRequest;b.disabled=true;b.textContent=t('Finding nearest stop…');navigator.geolocation.getCurrentPosition(({coords})=>{if(locationId!==locationRequest)return;let best=null,meters=Infinity;for(const s of stops){if(trainOnly&&!railIds.has(s[0]))continue;const d=distance(coords.latitude,coords.longitude,s[2],s[3]);if(d<meters){meters=d;best=s;}}setStop(fields.from,best);b.disabled=false;b.textContent=t('Use nearest stop as start');rerunIfReady();},()=>{if(locationId!==locationRequest)return;b.disabled=false;b.textContent=t('Use nearest stop as start');setError(t('Location unavailable. You can still type a stop.'));},{timeout:12000,maximumAge:60000});});
 function pageTrips(delta){
  if(!requestContext||find.disabled)return;
  if(index.get(resolve(fields.from)?.[0])!==requestContext.from||index.get(resolve(fields.to)?.[0])!==requestContext.to){form.requestSubmit();return;}
  const options=pageJourneyRequest(requestContext,lastJourneys,delta),day=shiftDate(options.date,Math.floor(options.seconds/DAY));
  if(day<catalog.first||day>catalog.last){setError(t('That time is outside the available timetable.'));return;}
  travelDate=day;travelTime=formatTime(options.seconds);later=true;arriveBy=options.arriveBy;pendingPage=options;refreshTimeLabel();form.requestSubmit();
 }

 $('j-earlier').addEventListener('click',()=>pageTrips(-1));$('j-later-results').addEventListener('click',()=>pageTrips(1));
 refreshTimeLabel();
 function resolve(f){if(f.selected&&f.input.value===f.selected[1]&&(!trainOnly||railIds.has(f.selected[0])))return f.selected;const q=fold(f.input.value);if(!q)return null;const matches=stops.filter(s=>fold(s[1])===q&&(!trainOnly||railIds.has(s[0])));if(matches.length===1){setStop(f,matches[0]);return matches[0];}return null;}
 function showMessage(title,text,loading=false){result.replaceChildren();const pane=make('div','panel '+(loading?'j-loading':'journey-empty'));if(loading){pane.append(make('div','spinner'));pane.append(make('strong','',title));}else{pane.append(make('h3','',title),make('p','',text));}result.append(pane);}
 function endLoading(){find.disabled=false;find.removeAttribute('aria-busy');result.setAttribute('aria-busy','false');}
 function resetLive(){liveRequest++;livePanel.hidden=true;liveButton.disabled=false;liveStatus.textContent='';}
 function renderCards(journeys,date,updates=new Map(),preserve=false){
  const open=preserve?[...result.querySelectorAll('.j-card')].map(c=>c.open):[];
  const cards=make('div','j-cards');journeys.forEach((j,i)=>cards.append(makeCard(j,stops,date,!!open[i],openTrip,updates)));result.replaceChildren(cards);
 }
 liveButton.addEventListener('click',async()=>{
  if(!requestContext||!lastJourneys.length||!liveServices)return;
  const id=++liveRequest, context=requestContext, journeys=lastJourneys, current=()=>id===liveRequest&&requestContext===context;
  liveButton.disabled=true;liveStatus.textContent=t('Checking live departures…');
  const updates=await checkJourneyLive(journeys,stops,catalog,context.date,luxClock(),{...liveServices,isCurrent:current});
  if(!current())return;
  renderCards(journeys,context.date,updates,true);liveButton.disabled=false;
  const checked=luxClock();liveStatus.textContent=updates.size?t('Live departure updates found at {time} on {date}. Arrivals and transfers remain scheduled.',{time:fmtTime(checked.seconds),date:fmtDate(checked.date)}):t('No matching live updates available. Showing scheduled times.');
 });
 function render(journeys,context){endLoading();lastJourneys=journeys;$('j-pagination').hidden=false;const {date,seconds,from,to}=context;
 $('j-result-title').textContent=journeys.length?plural(journeys.length,'{count} connection','{count} connections'):t('Connections');
 $('j-result-sub').textContent=t('{mode} · {preference} {date}, {time}',{mode:context.schoolOnly?t('School transport'):context.trainOnly?t('Trains'):t('Public transport'),preference:context.arriveBy?t('Arrive by'):t('Depart from'),date:dateText(date,seconds),time:fmtTime(seconds)});
 if(context.lateOnly)$('j-result-sub').textContent+=' · '+t('Late hours only (22:00–06:00)');
 if(!journeys.length){showMessage(t('No connection found'),context.schoolOnly?t('No school-only connection found within 24 hours. Check the school calendar or switch to public transport.'):t('No scheduled journey found within 24 hours. Try another nearby stop or time.'));return;}
 renderCards(journeys,date);livePanel.hidden=!liveServices;const eligible=liveServices&&eligibleBoardings(journeys,stops,date,luxClock()).size;liveButton.disabled=!eligible;liveStatus.textContent=eligible?t('Tap to check live delay and cancellation information.'):t('Live checks are available from 15 minutes before now to two hours ahead. These journeys are scheduled only.');
 }
 function workerInstance(){if(worker)return worker;worker=new Worker('./routing-worker.js?v=21',{type:'module'});worker.onmessage=({data})=>{if(data.id!==activeRequest)return;if(data.type==='progress')showMessage(t(data.message),'',true);else if(data.type==='result')render(data.journeys,requestContext);else if(data.type==='error'){endLoading();showMessage(t('Could not calculate a journey'),t('The routing data may be unavailable. Check your connection and try again.'));}};worker.onerror=()=>{endLoading();showMessage(t('Could not calculate a journey'),t('Check your connection and try again.'));worker?.terminate();worker=null;};return worker;}
 form.addEventListener('submit',async e=>{e.preventDefault();const page=pendingPage;pendingPage=null;closeAll();setError('');const from=resolve(fields.from),to=resolve(fields.to);if(!from||!to){setError(t('Select a stop from the suggestions for both start and destination.'));(!from?fields.from:fields.to).input.focus();return;}if(from[0]===to[0]){setError(t('Start and destination must be different stops.'));return;}let {date,seconds}=luxClock();if(later){if(!travelDate||!travelTime){setError(t('Choose a valid date and time.'));return;}date=travelDate;seconds=readTime(travelTime);}
 if(date<catalog.first||date>catalog.last){setError(t('Timetable coverage: {first} to {last}. Choose a date within this range.',{first:fmtDate(catalog.first),last:fmtDate(catalog.last)}));return;}resetLive();const options={from:index.get(from[0]),to:index.get(to[0]),date:page?.date??date,seconds:page?.seconds??seconds,page:page?.page,walk:$('j-walk').checked,includeSchool:$('j-school').checked,lateOnly:$('j-late').checked,schoolOnly,trainOnly,arriveBy};requestContext=options;$('j-pagination').hidden=true;lastJourneys=[];rememberJourney(from[0],to[0]);const id=++activeRequest;find.disabled=true;find.setAttribute('aria-busy','true');result.setAttribute('aria-busy','true');$('j-result-title').textContent=t('Connections');$('j-result-sub').textContent=`${from[1]} → ${to[1]}`;showMessage(t('Loading the route network…'),'',true);
 try{workerInstance().postMessage({type:'plan',id,options});}catch{if(id===activeRequest){endLoading();showMessage(t('Could not calculate a journey'),t('Check your connection and try again.'));}}

 });
 let managing=false,editing=null;
 const savedList=$('saved-journey-list'),savedStatus=$('saved-journey-status'),saveDialog=$('saved-journey-dialog'),saveName=$('saved-journey-name'),saveError=$('saved-journey-error');
 const validateSaved=j=>index.has(j.from)&&index.has(j.to)&&(j.mode!=='train'||railIds.has(j.from)&&railIds.has(j.to));
 const say=message=>{savedStatus.textContent=message;};
 function changeSaved(action){const ok=updateSavedJourneys(action);say(ok?t('Saved journeys updated.'):t('Could not save your journeys. Check your browser settings.'));renderSaved();return ok;}
 function button(label,fn,cls='secondary',aria=label){const b=make('button',cls,label);b.type='button';b.setAttribute('aria-label',aria);b.addEventListener('click',fn);return b;}
 function launchSaved(j){
  if(!validateSaved(j)){say(t('This saved journey uses a stop that is no longer available.'));return;}
  later=false;arriveBy=false;pendingPage=null;selectMode(j.mode,false);setStop(fields.from,stops[index.get(j.from)]);setStop(fields.to,stops[index.get(j.to)]);$('j-walk').checked=j.walk;$('j-school').checked=j.includeSchool;$('j-late').checked=!!j.lateOnly;refreshTimeLabel();closeAll();form.requestSubmit();
 }
 function openEditor(j){
  editing=j;saveError.hidden=true;$('saved-journey-dialog-title').textContent=t(j.type==='rename'?'Rename journey':'Save journey');
  saveName.value=j.name??'';saveDialog.showModal();saveName.focus();saveName.select();
 }
 function renderSaved(){
  const entries=savedJourneys();if(!entries.length)managing=false;
  $('saved-journey-empty').hidden=!!entries.length;$('manage-journeys').hidden=!entries.length;$('manage-journeys').textContent=t(managing?'Done':'Manage');$('manage-journeys').setAttribute('aria-expanded',String(managing));
  savedList.replaceChildren();
  for(const [i,j] of entries.entries()){
   const row=make('div','saved-journey-row'),launch=button(j.name,()=>launchSaved(j),'saved-journey-launch',t('Search {name} now',{name:j.name}));
   launch.append(make('small','',validateSaved(j)?stops[index.get(j.from)][1]+' → '+stops[index.get(j.to)][1]:t('Stop unavailable')));launch.disabled=!validateSaved(j);row.append(launch);
   if(managing){const controls=make('div','saved-journey-controls');
    const up=button('↑',()=>{if(changeSaved({type:'move',id:j.id,delta:-1}))document.getElementById('saved-up-'+j.id)?.focus();},'secondary',t('Move {name} up',{name:j.name}));up.id='saved-up-'+j.id;up.disabled=i===0;
    const down=button('↓',()=>{if(changeSaved({type:'move',id:j.id,delta:1}))document.getElementById('saved-down-'+j.id)?.focus();},'secondary',t('Move {name} down',{name:j.name}));down.id='saved-down-'+j.id;down.disabled=i===entries.length-1;
    controls.append(up,down,button(t('Rename'),()=>openEditor({...j,type:'rename'}),'secondary',t('Rename {name}',{name:j.name})),button(t('Delete'),()=>{changeSaved({type:'delete',id:j.id});$('manage-journeys').hidden?$('j-save').focus():$('manage-journeys').focus();},'secondary',t('Delete {name}',{name:j.name})));row.append(controls);
   }
   savedList.append(row);
  }
  $('j-save').disabled=entries.length>=MAX_SAVED_JOURNEYS;
 }
 $('manage-journeys').addEventListener('click',()=>{managing=!managing;renderSaved();});
 $('j-save').addEventListener('click',()=>{
  closeAll();const from=resolve(fields.from),to=resolve(fields.to);
  if(!from||!to||from[0]===to[0]){setError(t('Select a stop from the suggestions for both start and destination.'));return;}
  openEditor({type:'add',id:globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),name:(from[1]+' → '+to[1]).slice(0,80),from:from[0],to:to[0],mode:schoolOnly?'school':trainOnly?'train':'public',walk:$('j-walk').checked,includeSchool:$('j-school').checked,lateOnly:$('j-late').checked});
 });
 $('saved-journey-close').addEventListener('click',()=>saveDialog.close());
 $('saved-journey-form').addEventListener('submit',e=>{e.preventDefault();if(!editing)return;
  if(!saveName.value.trim()){saveError.textContent=t('Enter a journey name.');saveError.hidden=false;return;}
  if(changeSaved({...editing,name:saveName.value})){saveDialog.close();editing=null;$('manage-journeys').focus();}
  else{saveError.textContent=t('Could not save your journeys. Check your browser settings.');saveError.hidden=false;}
 });
 renderSaved();
 const saved=restoreJourney();if(saved){setStop(fields.from,stops.find(s=>s[0]===saved[0]));setStop(fields.to,stops.find(s=>s[0]===saved[1]));}find.disabled=false;
 function clearPersonal(){if(saveDialog.open)saveDialog.close();editing=null;managing=false;renderSaved();say('');activeRequest++;locationRequest++;resetLive();$('j-late').checked=false;worker?.terminate();worker=null;requestContext=null;pendingPage=null;lastJourneys=[];endLoading();setStop(fields.from,null);setStop(fields.to,null);$('j-locate').disabled=false;$('j-locate').textContent=t('Use nearest stop as start');$('j-pagination').hidden=true;$('j-result-title').textContent=t('Connections');$('j-result-sub').textContent='';showMessage(t('Plan a journey'),t('Choose a start and destination to find connections.'));}
 return{clearPersonal,reloadSaved:renderSaved,forgetJourney:clearPersonal,setStart:stop=>setStop(fields.from,stop),setDestination:stop=>setStop(fields.to,stop),focusStart:()=>fields.from.input.focus(),focusDestination:()=>fields.to.input.focus()};
}
