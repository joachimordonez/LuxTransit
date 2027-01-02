import {t,fmtDate,fmtTime,count as plural} from './i18n.js?v=20';
import {fetchJSON,sharedRoutingData} from './security.js?v=20';
import {DAY,shiftDate,mode} from './timetable.js?v=20';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const kindName={bus:t('Bus'),tram:t('Tram'),train:t('Train'),other:t('Transport')};
export function tripTimeline(graph,stops,tripIndex,serviceOffset=0){
 const trip=graph.trips[tripIndex];if(!trip)return [];
 const [pi,pr,,,,first]=trip,[seq,flags]=graph.patterns[pi],profile=graph.profiles[pr];
 return seq.map((si,i)=>({si,name:stops[si][1],lat:stops[si][2],lon:stops[si][3],arrive:first+profile[2*i]+serviceOffset*DAY,depart:first+profile[2*i+1]+serviceOffset*DAY,flags:flags[i]}));
}
export function fallbackTripRefs(graph,{rid,sid,scheduled,stopIndex,head}){
 const matches=[],preferred=[];
 for(const [ti,[pi,pr,r,s,h,first]] of graph.trips.entries()){
  if(r!==rid||s!==sid)continue;const seq=graph.patterns[pi][0],profile=graph.profiles[pr];
  for(let j=0;j<seq.length-1;j++)if(seq[j]===stopIndex&&first+profile[2*j+1]===scheduled){matches.push([ti,j]);if(graph.heads[h]===head)preferred.push([ti,j]);}
 }
 return preferred.length?preferred:matches;
}
export function createTripViewer(stops,catalog){
 const dialog=$('trip-dialog'),body=$('trip-body'),title=$('trip-title'),close=$('trip-close');let graphPromise=null,request=0,shapeCache=new Map(),resizeObserver=null,returnFocus=null;
 close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{request++;resizeObserver?.disconnect();resizeObserver=null;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});
 async function graph(){if(!graphPromise)graphPromise=sharedRoutingData({stops,catalog}).catch(e=>{graphPromise=null;throw e;});return graphPromise;}
 async function shape(g,ti){const sid=g.tripShapes?.[ti];if(sid===undefined||sid<0)return null;const shard=Math.floor(sid/32);if(!shapeCache.has(shard))shapeCache.set(shard,fetchJSON('data/shape-'+shard+'.json').catch(()=>{shapeCache.delete(shard);return [];}));return (await shapeCache.get(shard))[sid%32]??null;}
 function timeLabel(base,t){const d=Math.floor(t/DAY);return fmtTime(t)+(d===0?'':(' · '+fmtDate(shiftDate(base,d))));}
 function drawMap(canvas,rows,points,boardPos,alightPos,color){
  const w=Math.max(200,canvas.clientWidth),h=canvas.clientHeight||230,scale=Math.min(window.devicePixelRatio||1,2);canvas.width=w*scale;canvas.height=h*scale;
  const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(scale,scale);
  const pts=points?.length>1?points:rows.map(r=>[r.lat,r.lon]),all=[...pts,...rows.map(r=>[r.lat,r.lon])],lat=all[0][0],cos=Math.cos(lat*Math.PI/180);
  const ys=all.map(p=>p[0]),xs=all.map(p=>p[1]*cos);const minY=Math.min(...ys),maxY=Math.max(...ys),minX=Math.min(...xs),maxX=Math.max(...xs),ratio=Math.min((w-54)/Math.max(maxX-minX,.00015),(h-48)/Math.max(maxY-minY,.00015));
  const xy=p=>[(w-(maxX-minX)*ratio)/2+(p[1]*cos-minX)*ratio,(h-(maxY-minY)*ratio)/2+(maxY-p[0])*ratio];
  const bg=getComputedStyle(canvas).getPropertyValue('--panel').trim()||'#fff';ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
  ctx.strokeStyle=color;ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();pts.forEach((p,i)=>{const [x,y]=xy(p);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();
  rows.forEach((r,i)=>{const [x,y]=xy([r.lat,r.lon]),highlight=i===boardPos||i===alightPos,iEnd=i===0||i===rows.length-1;ctx.beginPath();ctx.arc(x,y,highlight?7:iEnd?5:3,0,Math.PI*2);ctx.fillStyle=highlight?color:bg;ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=highlight?3:1.6;ctx.stroke();if(highlight){ctx.beginPath();ctx.arc(x,y,11,0,Math.PI*2);ctx.lineWidth=1.8;ctx.stroke();}});
  ctx.fillStyle=getComputedStyle(canvas).getPropertyValue('--muted').trim()||'#60746f';ctx.font='12px system-ui';ctx.textAlign='right';ctx.fillText('N ↑',w-10,18);
 }
 async function showTrip(g,ref,options,id){
  const [ti,position]=ref,trip=g.trips[ti];if(!trip)throw Error('Trip missing');const [pi,pr,rid,sid,hid]=trip,route=catalog.routes[rid],kind=mode(route[1]),category=catalog.routeCategories?.[rid]??kind,rows=tripTimeline(g,stops,ti,options.serviceOffset||0);
  const old=$('trip-contents');old?.remove();const wrap=el('div','trip-contents');wrap.id='trip-contents';const selected=position??options.position??0,alight=options.alightPos;
  const head=el('div','trip-summary');const pill=el('span','linepill '+(category==='school'?'school':category==='night'?'night':kind),route[0]);const heading=el('div');heading.append(el('strong','',rows[0].name+' → '+rows.at(-1).name),el('small','muted',route[2]+' · '+(category==='school'?t('School bus'):category==='night'?t('Night bus'):kindName[kind])+' · '+plural(rows.length,'{count} stop','{count} stops')));head.append(pill,heading);wrap.append(head);
  const map=el('div','trip-map'),canvas=el('canvas');canvas.setAttribute('role','img');canvas.setAttribute('aria-label',t('Geographic diagram of the scheduled route, north up'));map.append(canvas);const note=el('p','trip-map-note',t('Loading route geometry…'));map.append(note);wrap.append(map);
  const label=el('div','trip-timeline-heading');label.append(el('h3','',t('Full stop sequence')),el('span','muted',t('Scheduled times')));wrap.append(label);
  const list=el('ol','trip-timeline');rows.forEach((r,i)=>{
   const li=el('li','trip-stop'+(i===selected?' boarding':'')+(i===alight?' alighting':'')+(i<selected?' before':''));
   const time=el('div','trip-time',timeLabel(options.baseDate,i===rows.length-1?r.arrive:r.depart));
   if(r.arrive!==r.depart&&i>0&&i<rows.length-1)time.append(el('small','',t('{time} arr.',{time:timeLabel(options.baseDate,r.arrive)})));
   const marker=el('span','trip-marker');const desc=el('div','trip-stop-copy');desc.append(el('strong','',r.name));
   const labels=[i===0?t('Start of route'):'',i===selected?t('Boarding stop'):'',i===alight?t('Alighting stop'):'',i===rows.length-1?t('Final stop'):'',i!==0&&i!==rows.length-1&&!(r.flags&1)&&!(r.flags&2)?t('Check pickup / drop-off restrictions'):''].filter(Boolean);
   if(labels.length)desc.append(el('small','',labels.join(' · ')));
   li.append(time,marker,desc);list.append(li);
  });wrap.append(list);body.append(wrap);body.scrollTop=0;
  const originalColor=category==='school'?'#ad721b':category==='night'?'#7b60bd':kind==='train'?'#5279d9':kind==='tram'?'#d57f3d':'#19976d';const color=document.documentElement.dataset.theme==='og'?getComputedStyle(document.documentElement).getPropertyValue(category==='school'?'--school':category==='night'?'--night':kind==='train'?'--train':kind==='tram'?'--tram':'--bus').trim()||originalColor:originalColor;
  resizeObserver?.disconnect();let points=null;const render=()=>drawMap(canvas,rows,points,selected,alight,color);render();if('ResizeObserver'in window){resizeObserver=new ResizeObserver(render);resizeObserver.observe(canvas);}
  const geometry=await shape(g,ti);if(id!==request||!wrap.isConnected)return;points=geometry;note.textContent=points?.length>1?t('Official scheduled route geometry · not a live bus position'):t('Stop-to-stop diagram · road geometry unavailable');render();
 }
 async function open(options){
  const id=++request;returnFocus=document.activeElement;title.textContent=options.line?t('Line {line} · full route',{line:options.line}):t('Full route');body.replaceChildren(el('p','muted',t('Loading scheduled route…')));if(!dialog.open)dialog.showModal();close.focus();
  try{const g=await graph();if(id!==request)return;let refs=options.refs??[];if(!refs.length&&options.rid!==undefined)refs=fallbackTripRefs(g,options);if(!refs.length){body.replaceChildren(el('p','muted',t('The exact trip is not available in the downloaded route data. Check the official timetable for this service.')));return;}
   // Simultaneous services can share the same displayed departure. Keep genuinely distinct routes.
   refs=[...new Map(refs.map(r=>{const t=g.trips[r[0]];return [t?[t[0],t[1],t[5],r[1],g.tripShapes?.[r[0]]].join(':'):String(r),r];})).values()];
   body.replaceChildren();if(refs.length>1){const label=el('label','trip-choice',t('Multiple services at this time'));const sel=el('select');refs.forEach((r,i)=>{const t=g.trips[r[0]],seq=g.patterns[t[0]][0];const opt=el('option','',stops[seq[0]][1]+' → '+stops[seq.at(-1)][1]+' · '+plural(seq.length,'{count} stop','{count} stops'));opt.value=i;sel.append(opt);});label.append(sel);body.append(label);sel.addEventListener('change',()=>showTrip(g,refs[Number(sel.value)],options,id));}
   await showTrip(g,refs[0],options,id);
  }catch{if(id===request)body.replaceChildren(el('p','muted',t('The route could not be loaded. Check your connection and try again.')));}
 }
 return {open,clearPersonal(){request++;if(dialog.open)dialog.close();body.replaceChildren();returnFocus=null;}};
}
