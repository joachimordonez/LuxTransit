import {DAY,daysBetween,mode,isLateHour} from './timetable.js?v=20';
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
function firstDeparture(label){let first=label.arrival;for(let p=label;p?.leg;p=p.prev)first=p.leg.depart;return first;}
function better(candidate,old){return !old||candidate.arrival<old.arrival||(candidate.arrival===old.arrival&&(candidate.rides<old.rides||candidate.rides===old.rides&&firstDeparture(candidate)>firstDeparture(old)));}
function signatures(legs){return legs.map(l=>JSON.stringify([l.kind,l.line,l.agency,l.head,l.from,l.to,l.depart,l.arrive,l.stops])).join('|');}
const allowed=(catalog,rid,opts)=>!(opts.trainOnly&&catalog.routes[rid][1]!==2)&&!(opts.schoolOnly?catalog.routeCategories?.[rid]!=='school':!opts.includeSchool&&catalog.restrictedSchools?.[rid]);
function reconstruct(label){const legs=[];for(let p=label;p?.leg;p=p.prev)legs.push(p.leg);legs.reverse();return legs;}
export function scanConnections(graph,catalog,network,opts){
  const {from,to,seconds,walk=true,maxRides=Infinity,includeSchool=false,schoolOnly=false,trainOnly=false}=opts;
  if(from===to||from<0||to<0||from>=graph.stopCount||to>=graph.stopCount)return null;
  // Keep nondominated ready-time and boarding-count labels, plus incoming
  // route identity where the feed specifies route-scoped interchanges.
  const ready=Array.from({length:graph.stopCount},()=>[]),walkOrigin=Array.from({length:graph.stopCount},()=>[]),boarded=new Map();
  const seed={arrival:seconds,rides:0,stop:from,prev:null,leg:null};
  let best=null,revision=0;
  const needsRide=schoolOnly||trainOnly||opts.lateOnly;
  const considerGoal=label=>{if(label.stop===to&&(!needsRide||label.rides>0)&&better(label,best))best=label;};
  function retain(labels,label,time,key=-1){
    if(labels.some(x=>x.key===key&&x.time<=time&&x.label.rides<=label.rides))return false;
    for(let i=labels.length-1;i>=0;i--)if(labels[i].key===key&&time<=labels[i].time&&label.rides<=labels[i].label.rides)labels.splice(i,1);
    labels.push({time,label,key});return true;
  }
  const setReady=(stop,label,time)=>{if(label.rides>=maxRides)return;
    const key=graph.transferRules?.[stop]?.length&&label.leg?.kind!=='walk'&&label.rides?label.leg.rid:-1;
    if(retain(ready[stop],label,time,key))revision++;
  };
  function boardable(available,stop,rid,dep){
    const l=available.label;
    if(l.rides===0||l.leg?.kind==='walk'||!graph.transferRules?.[stop]?.length)return available.time<=dep;
    let specificity=-1,wait=null;
    for(const [fr,to,min] of graph.transferRules[stop]){
      if((fr!==-1&&fr!==l.leg.rid)||(to!==-1&&to!==rid))continue;
      const score=Number(fr!==-1)+Number(to!==-1);
      if(score>specificity){specificity=score;wait=min;}
      else if(score===specificity)wait=wait===-1||min===-1?-1:Math.max(wait,min);
    }
    return wait===null?available.time<=dep:wait>=0&&l.arrival+wait<=dep;
  }
  const visited=(label,stop)=>{for(let p=label;p;p=p.prev)if(p.stop===stop)return true;return false;};
  const usedRun=(label,run)=>{for(let p=label;p?.leg;p=p.prev)if(p.leg.run===run)return true;return false;};
  setReady(from,seed,seconds);
  function walkFrom(label){
    if(!walk)return;
    if(!retain(walkOrigin[label.stop],label,label.arrival,needsRide&&label.rides>0?1:0))return;
    for(const [target,duration,meters] of graph.walk[label.stop]??[]){
      if(visited(label,target))continue;
      const candidate={arrival:label.arrival+duration,rides:label.rides,stop:target,prev:label,leg:{kind:'walk',from:label.stop,to:target,depart:label.arrival,arrive:label.arrival+duration,meters}};
      if(candidate.arrival>network.end)continue;considerGoal(candidate);
      const change=label.rides>0?Math.max(duration,graph.minimum[label.stop]??180,graph.minimum[target]??180):duration;
      setReady(target,candidate,label.arrival+change);
    }
  }
  walkFrom(seed);
  function process([dep,arr,run,j]){
    const [tripIndex]=network.runs[run], [pi,_pr,rid,_sid,hid]=graph.trips[tripIndex], [stops,flags]=graph.patterns[pi];
    if(!allowed(catalog,rid,opts))return;
    const source=stops[j],target=stops[j+1];let board=boarded.get(run);
    if((flags[j]&1)&&(!opts.lateOnly||opts.reverseLate||isLateHour(dep)))for(const available of ready[source]){
      if(!boardable(available,source,rid,dep)||usedRun(available.label,run))continue;
      if(!board||board.index>j||available.label.rides<board.prev.rides){board={prev:available.label,from:source,departure:dep,index:j};boarded.set(run,board);}
    }
    // In the reversed scan the original boarding is the reverse alighting.
    if(!board||board.index>j||!(flags[j+1]&2)||visited(board.prev,target)||(opts.lateOnly&&opts.reverseLate&&!isLateHour(-arr)))return;
    const route=catalog.routes[rid],candidate={arrival:arr,rides:board.prev.rides+1,stop:target,prev:board.prev,
      leg:{kind:mode(route[1]),rid,category:catalog.routeCategories?.[rid],line:route[0],head:graph.heads[hid],agency:route[2],from:board.from,to:target,depart:board.departure,arrive:arr,stops:j+1-board.index,run,tripIndex,serviceOffset:network.runs[run][1],position:board.index,alightPos:j+1}};
    considerGoal(candidate);setReady(target,candidate,arr+(graph.minimum[target]??180));walkFrom(candidate);
  }
  // Revisit equal-time groups only if a zero-duration leg unlocks a label.
  for(let i=0;i<network.connections.length;){
    const dep=network.connections[i][0];if(dep<seconds){i++;continue;}if(best&&dep>best.arrival)break;
    let end=i+1,zero=network.connections[i][1]===dep;
    while(end<network.connections.length&&network.connections[end][0]===dep){zero||=network.connections[end][1]===dep;end++;}
    let unlocked;
    do{unlocked=false;for(let k=i;k<end;k++){const prior=revision;process(network.connections[k]);if(zero&&network.connections[k][1]===dep&&prior!==revision)unlocked=true;}}while(unlocked);
    i=end;
  }
  if(!best)return null;const legs=reconstruct(best).map(l=>({...l}));if(!legs.length)return null;
  // Leave the origin as late as possible for the same first boarded service.
  if(legs[0].kind==='walk'&&legs.length>1&&legs[1].kind!=='walk'){const slack=Math.max(0,legs[1].depart-legs[0].arrive);legs[0].depart+=slack;legs[0].arrive+=slack;}
  return {legs,departure:legs[0].depart,arrival:best.arrival,rides:best.rides,transfers:Math.max(0,best.rides-1),duration:best.arrival-legs[0].depart,signature:signatures(legs)};
}
// Enumerate boardable direct train runs before applying fastest-arrival ranking.
// A slower early train remains visible even if a later service overtakes it.
function directJourneys(graph,catalog,network,opts,arriveBy=false){
 if(opts.from===opts.to||opts.maxRides===0)return [];
 const items=[],seen=new Set(),lower=arriveBy?opts.seconds-DAY:opts.seconds,upper=arriveBy?opts.seconds:network.end;
 for(const [run,[tripIndex,serviceOffset]] of network.runs.entries()){
  const [pi,pr,rid,,hid,first]=graph.trips[tripIndex],route=catalog.routes[rid];if(!allowed(catalog,rid,opts))continue;
  const [seq,flags]=graph.patterns[pi],times=graph.profiles[pr],start=first+serviceOffset*DAY;
  for(let i=0;i<seq.length-1;i++){if(seq[i]!==opts.from||!(flags[i]&1))continue;const depart=start+times[2*i+1];if(depart<lower||(arriveBy?depart>upper:depart>=upper)||(opts.lateOnly&&!isLateHour(depart)))continue;
   for(let j=i+1;j<seq.length;j++){if(seq[j]!==opts.to||!(flags[j]&2))continue;const arrive=start+times[2*j];if(arrive<depart||arrive>upper)continue;
    const key=JSON.stringify([rid,depart,arrive,seq.slice(i,j+1)]);if(seen.has(key))continue;seen.add(key);
    const leg={kind:mode(route[1]),rid,category:catalog.routeCategories?.[rid],line:route[0],head:graph.heads[hid],agency:route[2],from:opts.from,to:opts.to,depart,arrive,stops:j-i,run,tripIndex,serviceOffset,position:i,alightPos:j};
    const legs=[leg];items.push({legs,departure:depart,arrival:arrive,rides:1,transfers:0,duration:arrive-depart,signature:signatures(legs),label:route[1]===2?'Direct train':'No vehicle changes'});
   }
  }
 }
 const trains=items.filter(x=>x.legs[0].kind==='train');
 return (trains.length?trains:items).sort((a,b)=>arriveBy?b.arrival-a.arrival||b.departure-a.departure:a.departure-b.departure||a.arrival-b.arrival).slice(0,3);
}
function mergeDirectTrains(trains,best,arriveBy=false){
 if(best&&!trains.some(p=>p.signature===best.signature||sameVehicles(p,best)&&p.departure===best.departure&&p.arrival===best.arrival)){
  const improves=arriveBy?best.departure>Math.max(...trains.map(x=>x.departure)):best.arrival<Math.min(...trains.map(x=>x.arrival));
  if(improves)trains.push({...best,label:arriveBy?'Latest departure':'Earliest arrival'});
 }
 return trains.sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival);
}
// Reverse the time axis and pickup/alighting permissions for arrive-by scans.
export function findArrivalJourneys(graph,catalog,opts){
 const {date,seconds}=opts,forward=buildConnections(graph,catalog,date,seconds-DAY,24+1/3600);
 const reverseGraph={...graph,transferRules:graph.transferRules?.map(row=>row.map(([fr,to,min])=>[to,fr,min])),patterns:graph.patterns.map(([seq,flags])=>[[...seq].reverse(),[...flags].reverse().map(f=>((f&1)?2:0)|((f&2)?1:0))])};
 const connections=forward.connections.filter(c=>c[1]<=seconds).map(([dep,arr,run,j])=>{const [ti]=forward.runs[run],n=graph.patterns[graph.trips[ti][0]][0].length;return[-arr,-dep,run,n-2-j];}).sort((a,b)=>a[0]-b[0]||a[2]-b[2]||a[3]-b[3]);
 // Reverse connection scan needs the same minimum change duration at each stop.
 const network={connections,runs:forward.runs,end:-(seconds-DAY)};
 const reverseOpts={...opts,from:opts.to,to:opts.from,seconds:-seconds,reverseLate:true};
 const convert=(plan,label)=>{
  const legs=[...plan.legs].reverse().map(l=>{
   const v={...l,from:l.to,to:l.from,depart:-l.arrive,arrive:-l.depart};
   if(l.kind!=='walk'){const t=graph.trips[l.tripIndex],n=graph.patterns[t[0]][0].length;v.position=n-1-l.alightPos;v.alightPos=n-1-l.position;v.head=graph.heads[t[4]];}
   return v;
  });return {...plan,legs,label,departure:legs[0].depart,arrival:legs.at(-1).arrive,duration:legs.at(-1).arrive-legs[0].depart,signature:signatures(legs)};
 };
 const best=scanConnections(reverseGraph,catalog,network,reverseOpts);const trains=directJourneys(graph,catalog,forward,opts,true);if(trains.length)return mergeDirectTrains(trains,best?convert(best,'Latest departure'):null,true);if(!best)return [];
 const items=[convert(best,'Latest departure')],seen=new Set(items.map(x=>x.signature));
 const add=(p,label)=>{if(!p)return;const x=convert(p,label);if(seen.has(x.signature)||!reasonableAlternative(x,items))return;seen.add(x.signature);const same=items.findIndex(j=>sameVehicles(j,x)&&j.departure===x.departure);if(same>=0){if(x.arrival<items[same].arrival)items[same]={...x,label:items[same].label};return;}items.push(x);};
 const direct=scanConnections(reverseGraph,catalog,network,{...reverseOpts,maxRides:1});if(direct?.rides===1)add(direct,'No vehicle changes');
 let current=best;
 for(let i=0;i<3&&items.length<3;i++){const ride=current.legs.find(l=>l.kind!=='walk');if(!ride)break;current=scanConnections(reverseGraph,catalog,network,{...reverseOpts,seconds:ride.depart+1});if(!current)break;add(current,'Earlier arrival');}
 return prune(items);
}
function prune(items){return items.filter(x=>!items.some(y=>y!==x&&y.departure>=x.departure&&y.arrival<=x.arrival&&y.rides<=x.rides&&(y.departure>x.departure||y.arrival<x.arrival||y.rides<x.rides))).sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival);}
function reasonableAlternative(x,items){const best=Math.min(...items.map(j=>j.duration));return !(x.duration>Math.max(7200,best*2+1800))&&!items.some(j=>j.departure>=x.departure&&j.arrival<=x.arrival&&j.rides<=x.rides);}
function sameVehicles(a,b){const key=p=>p.legs.filter(l=>l.kind!=='walk').map(l=>l.tripIndex+':'+l.serviceOffset).join('|');return key(a)===key(b);}
function searchJourneys(graph,catalog,opts){
 if(opts.arriveBy)return findArrivalJourneys(graph,catalog,opts);
 const network=buildConnections(graph,catalog,opts.date,opts.seconds,24);const best=scanConnections(graph,catalog,network,opts);const trains=directJourneys(graph,catalog,network,opts);if(trains.length)return mergeDirectTrains(trains,best);if(!best)return [];
 const result=[{...best,label:'Earliest arrival'}];const seen=new Set([best.signature]);
 const add=(journey,label)=>{if(!journey||seen.has(journey.signature)||!reasonableAlternative(journey,result))return;seen.add(journey.signature);
  const same=result.findIndex(p=>sameVehicles(p,journey)&&p.arrival===journey.arrival);
  if(same>=0){if(journey.departure>result[same].departure)result[same]={...journey,label:result[same].label};return;}
  result.push({...journey,label});
 };
 const direct=scanConnections(graph,catalog,network,{...opts,maxRides:1});if(direct?.rides===1)add(direct,'No vehicle changes');
 let current=best;
 for(let i=0;i<7&&result.length<3;i++){const ride=current.legs.find(l=>l.kind!=='walk');if(!ride)break;current=scanConnections(graph,catalog,network,{...opts,seconds:ride.depart+1});if(!current)break;add(current,'Later departure');}
 return prune(result);
}

export {pageJourneyRequest} from './timetable.js?v=20';
export function findJourneys(graph,catalog,opts){
 if(!opts.page)return searchJourneys(graph,catalog,opts);
 const {direction,boundary}=opts.page,metric=j=>opts.arriveBy?j.arrival:j.departure;
 const horizons=(opts.arriveBy?direction<0:direction>0)?[1]:[1800,3600,7200,14400,28800,DAY];
 for(const width of horizons){
  const items=searchJourneys(graph,catalog,{...opts,seconds:boundary+direction*width,page:undefined}).filter(j=>direction*(metric(j)-boundary)>0);
  if(items.length)return items.sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival);
 }
 return [];
}
