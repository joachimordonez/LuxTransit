import {DATA_RELEASE,DATA_ASSETS} from './data-manifest.js?v=20';
import {dataURL,verifiedBytes} from './security.js?v=20';
const VERSION='luxtransit-v20-'+DATA_RELEASE;
const SHELL=['./','./index.html','./theme.js?v=20','./i18n.js?v=20','./locales/en.js?v=20','./locales/lb.js?v=20','./locales/fr.js?v=20','./locales/de.js?v=20','./style.css?v=20','./app.js?v=20','./live-departures.js?v=20','./journey-live.js?v=20','./timetable.js?v=20','./planner.js?v=20','./planner.css?v=20','./lines.css?v=20','./lines.js?v=20','./trip-details.js?v=20','./trip-details.css?v=20','./comfort.css?v=20','./routing.js?v=20','./routing-worker.js?v=20','./security.js?v=20','./privacy.js?v=20','./data-manifest.js?v=20','./manifest.webmanifest','./manifest-lb.webmanifest','./manifest-fr.webmanifest','./manifest-de.webmanifest','./icon.png','./icon-512.png'];
const scope=self.registration.scope, shellURLs=new Set(SHELL.map(p=>new URL(p,scope).href));
const pending=new Map();
const assetURLs=new Map(Object.keys(DATA_ASSETS).map(p=>[dataURL(p,scope),p]));
async function verifiedNetwork(request,path,cache){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
    const response=await fetch(request,{signal:controller.signal,cache:'no-cache',redirect:'error'});
    const asset=DATA_ASSETS[path],bytes=await verifiedBytes(response,asset);
    // Construct an uncompressed, exact-byte response. Do not copy stale encoding headers.
    const verified=new Response(bytes,{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Content-Length':String(bytes.length),'X-Content-Type-Options':'nosniff'}});
    try{await cache.put(request,verified.clone());}catch{}
    return verified;
  }finally{clearTimeout(timer);}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(VERSION);
  // All shell requests are same-origin, query-versioned and refreshed only on install.
  await cache.addAll(SHELL.map(path=>new Request(new URL(path,scope),{cache:'reload',redirect:'error'})));
  await Promise.all(['data/stops.json','data/catalog.json'].map(path=>verifiedNetwork(new Request(dataURL(path,scope)),path,cache)));
  // Leave the currently running app intact until it is closed or the user explicitly updates.
})()));
self.addEventListener('message',event=>{if(event.data?.type==='ACTIVATE_UPDATE')event.waitUntil(self.skipWaiting());});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(k=>k.startsWith('luxtransit-')&&k!==VERSION).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(scope))return;
  const isNavigation=request.mode==='navigate'&&[new URL('./',scope).pathname,new URL('index.html',scope).pathname].includes(url.pathname);
  const path=assetURLs.get(url.href),isShell=shellURLs.has(url.href);
  if(!isNavigation&&!isShell&&!path)return;
  event.respondWith((async()=>{
    const cache=await caches.open(VERSION);
    if(isNavigation){const shell=await cache.match(new URL('./',scope));if(shell)return shell;}
    const cached=await cache.match(request);
    if(cached){
      if(!path)return cached;
      try{await verifiedBytes(cached.clone(),DATA_ASSETS[path]);return cached;}catch{await cache.delete(request).catch(()=>{});}
    }
    if(path){try{
      if(!pending.has(url.href))pending.set(url.href,verifiedNetwork(request,path,cache).finally(()=>pending.delete(url.href)));
      return (await pending.get(url.href)).clone();
    }catch{return new Response('Timetable unavailable. Reconnect and retry.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}}
    // Installation populated the coherent shell. Never add an unverified late response to it.
    try{return await fetch(request,{redirect:'error'});}catch{return new Response('App asset unavailable. Reconnect and retry.',{status:503});}
  })());
});
