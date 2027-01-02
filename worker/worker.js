// Server-only Cloudflare Worker. Never bundle this file into dist/.
export const ALLOWED_ORIGIN='https://luxtransit-personal.endearingoatcake128.chatgpt.site';
// Exact loopback development origins for the documented Python server;
// no wildcard, arbitrary ports, LAN addresses or opaque file:// origins.
const ALLOWED_ORIGINS=new Set([ALLOWED_ORIGIN,'http://localhost:8080','http://127.0.0.1:8080','http://[::1]:8080']);
const WORKER_ORIGIN='https://luxtransit-api.joachimordonez.workers.dev';
const UPSTREAM='https://cdt.hafas.de/opendata/apiserver/departureBoard';
const CACHE_TTL=30,MAX_BYTES=1_000_000,MAX_ROWS=250;
const MAX_RETRY=86400;
const CACHE_STAMP='X-LuxTransit-Stored-At';
const COOLDOWN_STAMP='X-LuxTransit-Retry-Until';

function headers(origin,extra={}){
 const h=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin',...extra});
 if(ALLOWED_ORIGINS.has(origin)){
  h.set('Access-Control-Allow-Origin',origin);
  h.set('Access-Control-Expose-Headers','Retry-After, X-LuxTransit-Cache');
 }
 return h;
}
function reply(body,status,origin,extra={}){return new Response(JSON.stringify(body),{status,headers:headers(origin,extra)});}
function limited(origin,seconds=60){return reply({error:'Live request limit reached'},429,origin,{'Retry-After':String(seconds)});}
function unavailable(origin){return reply({error:'Live departures unavailable'},503,origin,{'Retry-After':'60'});}
function cacheKey(stopId){
 const url=new URL('/__luxtransit_internal/v1/departures',WORKER_ORIGIN);
 if(stopId!==undefined)url.searchParams.set('stopId',stopId);
 else url.pathname='/__luxtransit_internal/v1/upstream-cooldown';
 return new Request(url);
}
function retrySeconds(value,now){
 if(typeof value==='string'&&/^\d+$/.test(value))return Math.min(MAX_RETRY,Math.max(1,Number(value)||60));
 const date=Date.parse(value??'');
 return Number.isFinite(date)?Math.min(MAX_RETRY,Math.max(1,Math.ceil((date-now)/1000))):60;
}
async function boundedJSON(response){
 if(!response.ok||!/^application\/(?:json|[\w.+-]+\+json)(?:\s*;|$)/i.test(response.headers.get('Content-Type')??''))throw Error('Invalid upstream response');
 if(Number(response.headers.get('Content-Length'))>MAX_BYTES||!response.body)throw Error('Invalid upstream size');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>MAX_BYTES)throw Error('Invalid upstream size');
   body+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 }catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
}
const clean=value=>typeof value==='string'&&value.length<=200&&value.trim()!==''?value:null;
function validDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const ms=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;
}
const validTime=value=>typeof value==='string'&&/^(?:[0-3]\d|4[0-7]):[0-5]\d(?::[0-5]\d)?$/.test(value);
export function projectDepartures(payload,secret){
 if(!Array.isArray(payload?.Departure)||payload.Departure.length>MAX_ROWS)throw Error('Invalid departure list');
 const Departure=payload.Departure.flatMap(row=>{
  const name=clean(row?.name),direction=clean(row?.direction);
  if(!name||!direction||!validDate(row.date)||!validTime(row.time))return [];
  const out={name,direction,date:row.date,time:row.time};
  // Keep the frontend's explicit prediction and cancellation semantics.
  // An invalid real-time date must not become an inferred date.
  if(validTime(row.rtTime)&&(row.rtDate==null||validDate(row.rtDate))){
   out.rtTime=row.rtTime;if(row.rtDate!=null)out.rtDate=row.rtDate;
  }
  if(typeof row.cancelled==='boolean')out.cancelled=row.cancelled;
  const status=clean(row.JourneyStatus);if(status)out.JourneyStatus=status;
  const line=clean(row.ProductAtStop?.line);if(line)out.ProductAtStop={line};
  return [out];
 });
 const data={Departure};
 // Additional guard against an upstream service ever echoing the credential
 // into one of the allowlisted text fields. Do not log either payload or URL.
 if(secret&&JSON.stringify(data).includes(secret))throw Error('Invalid upstream response');
 return data;
}
async function readCache(cache,key){try{return await cache?.match(key);}catch{return undefined;}}
async function storeCache(cache,key,response){try{await cache?.put(key,response);}catch{}}
function defer(ctx,task){if(ctx?.waitUntil)ctx.waitUntil(task);else return task;}
async function allow(binding,key){
 if(!binding||typeof binding.limit!=='function')throw Error('Rate limiter unavailable');
 const result=await binding.limit({key});
 if(typeof result?.success!=='boolean')throw Error('Rate limiter unavailable');
 return result.success;
}
// Inject only request-local dependencies in tests; no isolate-global user state.
export function createHandler({fetchImpl=globalThis.fetch,getCache=()=>globalThis.caches?.default,now=Date.now}={}){
 return async function handle(request,env,ctx){
  const url=new URL(request.url),origin=request.headers.get('Origin');
  if(origin!==null&&!ALLOWED_ORIGINS.has(origin))return reply({error:'Origin not allowed'},403,null);
  if(url.pathname!=='/api/departures')return reply({error:'Not found'},404,origin);
  if(request.method==='OPTIONS'){
   if(!ALLOWED_ORIGINS.has(origin))return reply({error:'Origin not allowed'},403,null);
   return new Response(null,{status:204,headers:headers(origin,{'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'})});
  }
  if(request.method!=='GET')return reply({error:'Method not allowed'},405,origin,{'Allow':'GET, OPTIONS'});
  const params=[...url.searchParams];
  if(params.length!==1||params[0][0]!=='stopId'||!/^\d{9}$/.test(params[0][1]))return reply({error:'Invalid stopId'},400,origin);
  const stopId=params[0][1];
  if(typeof env?.MOBILITEIT_API_KEY!=='string'||!env.MOBILITEIT_API_KEY)return unavailable(origin);
  // Cloudflare supplies CF-Connecting-IP at its edge. Never trust X-Forwarded-For
  // or a caller-provided identity. Missing addresses share a conservative bucket.
  try{
   if(!await allow(env.CLIENT_RATE_LIMIT,request.headers.get('CF-Connecting-IP')||'unknown'))return limited(origin);
  }catch{return unavailable(origin);}
  let cache;try{cache=getCache();}catch{}
  const key=cacheKey(stopId);
  const cached=await readCache(cache,key);
  const stamp=Number(cached?.headers.get(CACHE_STAMP));
  if(cached?.ok&&stamp>0&&now()>=stamp&&now()-stamp<CACHE_TTL*1000){
   // The stored payload contains only public transport data, no CORS headers.
   return new Response(cached.body,{status:200,headers:headers(origin,{'X-LuxTransit-Cache':'HIT'})});
  }
  const cooldownKey=cacheKey(),cooldown=await readCache(cache,cooldownKey);
  const remaining=Math.ceil((Number(cooldown?.headers.get(COOLDOWN_STAMP))-now())/1000);
  if(cooldown?.ok&&remaining>0)return limited(origin,Math.min(MAX_RETRY,remaining));
  // All cache misses share one bucket in each Cloudflare location.
  // No upstream fetch is allowed when this safeguard fails.
  try{if(!await allow(env.UPSTREAM_RATE_LIMIT,'mobiliteit-departures'))return limited(origin);}
  catch{return unavailable(origin);}
  const upstream=new URL(UPSTREAM);
  upstream.search=new URLSearchParams({accessId:env.MOBILITEIT_API_KEY,lang:'fr',id:stopId,format:'json'}).toString();
  try{
   const response=await fetchImpl(upstream,{headers:{Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6500)});
   if(response.status===429){
    const retry=retrySeconds(response.headers.get('Retry-After'),now());
    // Internal, location-local cooldown marker. Never cache or expose raw errors.
    const marker=new Response(null,{headers:{'Cache-Control':'public, max-age='+retry,[COOLDOWN_STAMP]:String(now()+retry*1000)}});
    await defer(ctx,storeCache(cache,cooldownKey,marker));
    return limited(origin,retry);
   }
   const data=projectDepartures(await boundedJSON(response),env.MOBILITEIT_API_KEY);
   const body=JSON.stringify(data);
   const stored=new Response(body,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age='+CACHE_TTL,[CACHE_STAMP]:String(now())}});
   await defer(ctx,storeCache(cache,key,stored));
   return new Response(body,{status:200,headers:headers(origin,{'X-LuxTransit-Cache':'MISS'})});
  }catch{return reply({error:'Transport API unavailable'},502,origin);}
 };
}
const handler=createHandler();
export default {fetch(request,env,ctx){return handler(request,env,ctx);}};
