import {DAY,daysBetween,mode} from './timetable.js?v=11';
// Build the day's active connections for the requested 24-hour window. A run is
// keyed by trip and service day, so overnight trips from yesterday remain valid.
export function buildConnections(graph,catalog,date,seconds,hours=24){
  const anchor=daysBetween(date,catalog.first), end=seconds+hours*3600;
  if(!Number.isFinite(anchor)||anchor<0||anchor>daysBetween(catalog.last,catalog.first))return {connections:[],runs:[],end};
  const connections=[],runs=[];const beginOffset=Math.floor(seconds/DAY)-Math.max(1,Math.floor(graph.maxSeconds/DAY)), endOffset=Math.floor(end/DAY);
  for(let offset=beginOffset;offset<=endOffset;offset++){
    const day=anchor+offset;if(day<0)continue;const shift=offset*DAY;
    for(let i=0;i<graph.trips.length;i++){
      const [pi,pr,rid,sid,hid,first]=graph.trips[i];if(catalog.services[sid]?.[day]!=='1')continue;
      const [stops]=graph.patterns[pi], times=graph.profiles[pr], start=first+shift;
      if(start+times[times.length-1]<seconds||start+times[1]>=end)continue;
      const run=runs.length;runs.push([i,offset]);
      for(let j=0;j<stops.length-1;j++){
        const dep=start+times[j*2+1],arr=start+times[(j+1)*2];
        if(dep<seconds||dep>=end||arr>end||arr<dep)continue;
        connections.push([dep,arr,run,j]);
      }
    }
  }
  connections.sort((a,b)=>a[0]-b[0]||a[2]-b[2]||a[3]-b[3]);return{connections,runs,end};
}
function better(candidate,old){return !old||candidate.arrival<old.arrival||(candidate.arrival===old.arrival&&candidate.rides<old.rides);}
function signatures(legs){return legs.map(l=>`${l.kind}:${l.run??''}:${l.from}-${l.to}:${l.depart}-${l.arrive}`).join('|');}
function reconstruct(label){const legs=[];for(let p=label;p?.leg;p=p.prev)legs.push(p.leg);legs.reverse();return legs;}
export function scanConnections(graph,catalog,network,opts){
  const {from,to,seconds,walk=true,maxRides=Infinity,includeSchool=false,schoolOnly=false,trainOnly=false}=opts;
  if(from===to||from<0||to<0||from>=graph.stopCount||to>=graph.stopCount)return null;
  const arrival=new Array(graph.stopCount),ready=new Array(graph.stopCount),walkOrigin=new Array(graph.stopCount),boarded=new Map();
  const seed={arrival:seconds,rides:0,stop:from,prev:null,leg:null};arrival[from]=seed;ready[from]={time:seconds,label:seed};
  const setReady=(stop,label,time)=>{if(label.rides>=maxRides)return;const old=ready[stop];if(!old||time<old.time||(time===old.time&&label.rides<old.label.rides))ready[stop]={time,label};};
  function walkFrom(label){if(!walk||!better(label,walkOrigin[label.stop]))return;walkOrigin[label.stop]=label;for(const [target,duration,meters] of graph.walk[label.stop]??[]){const candidate={arrival:label.arrival+duration,rides:label.rides,stop:target,prev:label,leg:{kind:'walk',from:label.stop,to:target,depart:label.arrival,arrive:label.arrival+duration,meters}};if(candidate.arrival>network.end)continue;if(better(candidate,arrival[target]))arrival[target]=candidate;setReady(target,candidate,candidate.arrival);}}
  walkFrom(seed);
  for(const [dep,arr,run,j] of network.connections){
    if(dep<seconds)continue;if(arrival[to]&&dep>arrival[to].arrival)break;
    const [tripIndex]=network.runs[run], [pi,_pr,rid,_sid,hid]=graph.trips[tripIndex], [stops,flags]=graph.patterns[pi];
    if(trainOnly&&catalog.routes[rid][1]!==2)continue;if(schoolOnly?catalog.routeCategories?.[rid]!=='school':!includeSchool&&catalog.restrictedSchools?.[rid])continue;const source=stops[j],target=stops[j+1];let board=boarded.get(run);
    const available=ready[source];
    if((flags[j]&1)&&available&&available.time<=dep&&(!board||available.label.rides<board.prev.rides)){
      board={prev:available.label,from:source,departure:dep,index:j};boarded.set(run,board);
    }
    if(!board||!(flags[j+1]&2))continue; // Stay aboard a reached trip even where alighting is prohibited.
    const route=catalog.routes[rid], candidate={arrival:arr,rides:board.prev.rides+1,stop:target,prev:board.prev,
      leg:{kind:mode(route[1]),category:catalog.routeCategories?.[rid],line:route[0],head:graph.heads[hid],agency:route[2],from:board.from,to:target,depart:board.departure,arrive:arr,stops:j+1-board.index,run,tripIndex,serviceOffset:network.runs[run][1],position:board.index,alightPos:j+1}};
    if(better(candidate,arrival[target])){arrival[target]=candidate;setReady(target,candidate,arr+(graph.minimum[target]??180));walkFrom(candidate);}
    else{ // Even when an earlier walking arrival exists, a transit arrival can have a different transfer-ready time.
      setReady(target,candidate,arr+(graph.minimum[target]??180));walkFrom(candidate);
    }
  }
  const best=arrival[to];if(!best||(schoolOnly||trainOnly)&&best.rides===0)return null;const legs=reconstruct(best).map(l=>({...l}));if(!legs.length)return null;
  // Leave the origin as late as possible for the same first boarded service.
  if(legs[0].kind==='walk'&&legs.length>1&&legs[1].kind!=='walk'){const slack=Math.max(0,legs[1].depart-legs[0].arrive);legs[0].depart+=slack;legs[0].arrive+=slack;}
  return {legs,departure:legs[0].depart,arrival:best.arrival,rides:best.rides,transfers:Math.max(0,best.rides-1),duration:best.arrival-legs[0].depart,signature:signatures(legs)};
}
// Enumerate boardable direct train runs before applying fastest-arrival ranking.
// A slower early train remains visible even if a later service overtakes it.
function directTrains(graph,catalog,network,opts,arriveBy=false){
 if(opts.schoolOnly||opts.from===opts.to)return [];
 const items=[],seen=new Set(),lower=arriveBy?opts.seconds-DAY:opts.seconds,upper=arriveBy?opts.seconds:network.end;
 for(const [run,[tripIndex,serviceOffset]] of network.runs.entries()){
  const [pi,pr,rid,,hid,first]=graph.trips[tripIndex],route=catalog.routes[rid];if(route[1]!==2)continue;
  const [seq,flags]=graph.patterns[pi],times=graph.profiles[pr],start=first+serviceOffset*DAY;
  for(let i=0;i<seq.length-1;i++){if(seq[i]!==opts.from||!(flags[i]&1))continue;const depart=start+times[2*i+1];if(depart<lower||depart>=upper)continue;
   for(let j=i+1;j<seq.length;j++){if(seq[j]!==opts.to||!(flags[j]&2))continue;const arrive=start+times[2*j];if(arrive<depart||arrive>upper)continue;
    const key=[rid,depart,arrive].join(':');if(seen.has(key))continue;seen.add(key);
    const leg={kind:'train',category:catalog.routeCategories?.[rid],line:route[0],head:graph.heads[hid],agency:route[2],from:opts.from,to:opts.to,depart,arrive,stops:j-i,run,tripIndex,serviceOffset,position:i,alightPos:j};
    const legs=[leg];items.push({legs,departure:depart,arrival:arrive,rides:1,transfers:0,duration:arrive-depart,signature:signatures(legs),label:'Direct train'});
   }
  }
 }
 return items.sort((a,b)=>arriveBy?b.departure-a.departure||a.arrival-b.arrival:a.departure-b.departure||a.arrival-b.arrival).slice(0,3);
}
function mergeDirectTrains(trains,best,arriveBy=false){
 if(best&&!trains.some(p=>sameVehicles(p,best)&&p.departure===best.departure&&p.arrival===best.arrival)){
  const improves=arriveBy?best.departure>trains[0].departure:best.arrival<Math.min(...trains.map(x=>x.arrival));
  if(improves)trains.push({...best,label:arriveBy?'Latest departure':'Earliest arrival'});
 }
 return trains.sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival);
}
// Reverse the time axis and pickup/alighting permissions for arrive-by scans.
export function findArrivalJourneys(graph,catalog,opts){
 const {date,seconds}=opts,forward=buildConnections(graph,catalog,date,seconds-DAY,24);
 const reverseGraph={...graph,patterns:graph.patterns.map(([seq,flags])=>[[...seq].reverse(),[...flags].reverse().map(f=>((f&1)?2:0)|((f&2)?1:0))])};
 const connections=forward.connections.map(([dep,arr,run,j])=>{const [ti]=forward.runs[run],n=graph.patterns[graph.trips[ti][0]][0].length;return[-arr,-dep,run,n-2-j];}).sort((a,b)=>a[0]-b[0]||a[2]-b[2]||a[3]-b[3]);
 // Reverse connection scan needs the same minimum change duration at each stop.
 const network={connections,runs:forward.runs,end:-(seconds-DAY)};
 const reverseOpts={...opts,from:opts.to,to:opts.from,seconds:-seconds};
 const convert=(plan,label)=>{
  const legs=[...plan.legs].reverse().map(l=>{
   const v={...l,from:l.to,to:l.from,depart:-l.arrive,arrive:-l.depart};
   if(l.kind!=='walk'){const t=graph.trips[l.tripIndex],n=graph.patterns[t[0]][0].length;v.position=n-1-l.alightPos;v.alightPos=n-1-l.position;v.head=graph.heads[t[4]];}
   return v;
  });return {...plan,legs,label,departure:legs[0].depart,arrival:legs.at(-1).arrive,duration:legs.at(-1).arrive-legs[0].depart,signature:signatures(legs)};
 };
 const best=scanConnections(reverseGraph,catalog,network,reverseOpts);const trains=directTrains(graph,catalog,forward,opts,true);if(trains.length)return mergeDirectTrains(trains,best?convert(best,'Latest departure'):null,true);if(!best)return [];
 const items=[convert(best,'Latest departure')],seen=new Set(items.map(x=>x.signature));
 const add=(p,label)=>{if(!p)return;const x=convert(p,label);if(seen.has(x.signature))return;seen.add(x.signature);const same=items.findIndex(j=>sameVehicles(j,x)&&j.departure===x.departure);if(same>=0){if(x.arrival<items[same].arrival)items[same]={...x,label:items[same].label};return;}items.push(x);};
 const direct=scanConnections(reverseGraph,catalog,network,{...reverseOpts,maxRides:1});if(direct?.rides===1)add(direct,'No vehicle changes');
 let current=best;
 for(let i=0;i<3&&items.length<3;i++){const ride=current.legs.find(l=>l.kind!=='walk');if(!ride)break;current=scanConnections(reverseGraph,catalog,network,{...reverseOpts,seconds:ride.depart+1});if(!current)break;add(current,'Earlier arrival');}
 return items.sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival);
}
function sameVehicles(a,b){const key=p=>p.legs.filter(l=>l.kind!=='walk').map(l=>l.tripIndex+':'+l.serviceOffset).join('|');return key(a)===key(b);}
export function findJourneys(graph,catalog,opts){
 if(opts.arriveBy)return findArrivalJourneys(graph,catalog,opts);
 const network=buildConnections(graph,catalog,opts.date,opts.seconds,24);const best=scanConnections(graph,catalog,network,opts);const trains=directTrains(graph,catalog,network,opts);if(trains.length)return mergeDirectTrains(trains,best);if(!best)return [];
 const result=[{...best,label:'Earliest arrival'}];const seen=new Set([best.signature]);
 const add=(journey,label)=>{if(!journey||seen.has(journey.signature))return;seen.add(journey.signature);
  const same=result.findIndex(p=>sameVehicles(p,journey)&&p.arrival===journey.arrival);
  if(same>=0){if(journey.departure>result[same].departure)result[same]={...journey,label:result[same].label};return;}
  result.push({...journey,label});
 };
 const direct=scanConnections(graph,catalog,network,{...opts,maxRides:1});if(direct?.rides===1)add(direct,'No vehicle changes');
 let current=best;
 for(let i=0;i<7&&result.length<3;i++){const ride=current.legs.find(l=>l.kind!=='walk');if(!ride)break;current=scanConnections(graph,catalog,network,{...opts,seconds:ride.depart+1});if(!current)break;add(current,'Later departure');}
 return result.sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival);
}
