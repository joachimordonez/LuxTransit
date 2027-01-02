import {DAY,daysBetween,nextDepartures} from './timetable.js?v=21';
import {liveStopId,annotateLiveDepartures} from './live-departures.js?v=21';

// Only check boardings close to the current time; no automatic polling or full
// journey request. Reuse the board cache (including shared quota cooldown).
export const MAX_LIVE_JOURNEY_STOPS=4;
const LOOKBACK=15*60,HORIZON=2*3600;
export const legKey=leg=>JSON.stringify([leg.from,leg.tripIndex,leg.position,leg.serviceOffset,leg.depart]);
export function eligibleBoardings(journeys,stops,baseDate,clock){
 const now=daysBetween(clock.date,baseDate)*DAY+clock.seconds,byStop=new Map();
 // Prioritize the first boarding of each displayed itinerary before transfers.
 const rides=journeys.map(j=>j.legs.filter(l=>l.kind!=='walk'));
 for(let i=0;i<Math.max(0,...rides.map(x=>x.length));i++)for(const legs of rides){
  const leg=legs[i],stop=stops[leg?.from],id=liveStopId(stop);
  if(!id||!Number.isInteger(leg.tripIndex)||leg.depart<now-LOOKBACK||leg.depart>now+HORIZON)continue;
  if(!byStop.has(id)&&byStop.size>=MAX_LIVE_JOURNEY_STOPS)continue;
  if(!byStop.has(id))byStop.set(id,{stop,legs:new Map()});
  byStop.get(id).legs.set(legKey(leg),leg);
 }
 return byStop;
}
export async function checkJourneyLive(journeys,stops,catalog,baseDate,clock,{getGroups,getLive,isCurrent=()=>true}){
 const result=new Map(),dayDelta=daysBetween(clock.date,baseDate)*DAY;
 const eligible=eligibleBoardings(journeys,stops,baseDate,clock);
 // Limit the schedule matching window to near-now data on the actual date.
 // Use all modes/directions at that stop to detect ambiguous live matches.
 await Promise.all([...eligible.values()].map(async ({stop,legs})=>{
  try{
   const groups=await getGroups(stop);if(!isCurrent()||!groups?.length)return;
   const record=getLive(stop);if(!record)return;
   await record.promise;if(!isCurrent()||record.status!=='ready')return;
   const all=nextDepartures(groups,catalog,clock.date,clock.seconds-LOOKBACK,'all',4000)
     .filter(x=>x.absolute<=clock.seconds+HORIZON);
   const annotated=annotateLiveDepartures(all,record.departures,clock.date);
   for(const [key,leg] of legs){
    const matches=annotated.filter(x=>x.rid===leg.rid&&x.absolute===leg.depart-dayDelta&&x.serviceOffset===leg.serviceOffset-dayDelta/DAY&&x.refs.length===1&&x.refs[0][0]===leg.tripIndex&&x.refs[0][1]===leg.position);
    if(matches.length!==1||!matches[0].live)continue;
    const live=matches[0].live;
    result.set(key,live.cancelled?live:{...live,actualAbsolute:live.actualAbsolute+dayDelta});
   }
  }catch{/* Scheduled journeys remain usable offline or during upstream failure. */}
 }));
 return isCurrent()?result:new Map();
}
