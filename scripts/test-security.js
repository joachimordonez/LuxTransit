import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {webcrypto,createHash} from 'node:crypto';
import {approvedURL,secureExternalLink,validateData,dataURL,verifiedBytes,fetchJSON,dataAsset} from '../dist/security.js';
import {DATA_ASSETS} from '../dist/data-manifest.js';
import {readLocal,writeLocal,historyEnabled,setHistoryEnabled,rememberJourney,restoreJourney,clearPersonalData,PERSONAL_KEYS} from '../dist/privacy.js';
const dist=new URL('../dist/',import.meta.url),read=name=>readFileSync(new URL(name,dist));
const parse=name=>JSON.parse(read(name)),catalog=parse('data/catalog.json'),stops=parse('data/stops.json');
const response=bytes=>new Response(bytes,{headers:{'Content-Type':'application/json'}});
function storage(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m};}
test('approved URL policy rejects credentials, spoof domains, malformed URLs and insecure schemes',()=>{
 for(const url of ['https://www.mobiliteit.lu/en/','https://data.public.lu/a?x=y','https://creativecommons.org:443/licenses/'])assert.ok(approvedURL(url),url);
 for(const url of ['javascript:alert(1)','data:text/html,test','http://www.mobiliteit.lu','//www.mobiliteit.lu','https://evil.example/','https://www.mobiliteit.lu.evil.example','https://www.mobiliteit.lu@evil.example','https://evil@www.mobiliteit.lu','https://www.mobiliteit.lu:8443','https://www.mobiliteit.lu\\@evil.example','https://%77ww.mobiliteit.lu/','https://www.mobiliteit.lu./','https://www.mobiliteit.lu/\n',' https://www.mobiliteit.lu/'])assert.equal(approvedURL(url),null,url);
 const anchor={href:'bad',removeAttribute(k){delete this[k];}};assert.equal(secureExternalLink(anchor,'javascript:alert(1)'),false);assert.equal(anchor.href,undefined);
 assert.ok(secureExternalLink(anchor,'https://www.mobiliteit.lu/'));assert.equal(anchor.rel,'noopener noreferrer');assert.equal(anchor.referrerPolicy,'no-referrer');
});
test('all bundled data files match the generated manifest and validate against their schemas',()=>{
 const keys=Object.keys(DATA_ASSETS).sort();assert.deepEqual(keys,readdirSync(new URL('data/',dist)).filter(n=>n.endsWith('.json')).map(n=>'data/'+n).sort());
 for(const key of keys){const bytes=read(key),asset=DATA_ASSETS[key];assert.equal(bytes.length,asset.bytes,key);assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256,key);assert.doesNotThrow(()=>validateData(key,JSON.parse(bytes),{catalog,stops}),key);}
});
test('schema rejects invalid dates, dangling indexes, prototype keys, malformed trips and unsafe links',()=>{
 assert.throws(()=>validateData('data/catalog.json',{...catalog,first:'2026-02-31'}),/schema/);
 assert.throws(()=>validateData('data/stops.json',[['x','Bad',999,0,0]]),/schema/);
 assert.throws(()=>validateData('data/board-0.json',{x:[[999999,0,0,0,[1]]]}, {catalog}),/schema/);
 assert.throws(()=>validateData('data/board-0.json',JSON.parse('{"__proto__":[]}')),/schema/);
 const graph=parse('data/routing.json');graph.trips[0][0]=999999;assert.throws(()=>validateData('data/routing.json',graph,{catalog,stops}),/schema/);
 const lines=parse('data/lines.json');lines.entries[0].url='javascript:alert(1)';assert.throws(()=>validateData('data/lines.json',lines,{catalog,stops}),/schema/);
 assert.throws(()=>validateData('data/shape-0.json',[[[1000,0]]]),/schema/);
 assert.throws(()=>dataAsset('https://evil.example/data/stops.json'));assert.throws(()=>dataAsset('data/../catalog.json'));assert.throws(()=>dataAsset('data/board-9999.json'));
});
test('verified fetch accepts correct content, rejects redirects, wrong MIME, truncated and altered files',async()=>{
 const path='data/catalog.json',bytes=read(path),asset=dataAsset(path),cryptoImpl=webcrypto;
 const result=await fetchJSON(path,{}, {cryptoImpl,fetchImpl:async(url,options)=>{assert.equal(new URL(url).searchParams.get('v'),asset.sha256);assert.equal(options.redirect,'error');return response(bytes);}});
 assert.equal(result.first,catalog.first);
 await assert.rejects(verifiedBytes(new Response(bytes,{headers:{'Content-Type':'text/html'}}),asset,cryptoImpl),/content type/);
 await assert.rejects(verifiedBytes(response(bytes.subarray(1)),asset,cryptoImpl),/Incomplete/);
 await assert.rejects(verifiedBytes(response(Buffer.concat([bytes,Buffer.from('x')])),asset,cryptoImpl),/too large/);
 const altered=Buffer.from(bytes);altered[10]^=1;await assert.rejects(verifiedBytes(response(altered),asset,cryptoImpl),/version mismatch/);
 await assert.rejects(verifiedBytes({ok:true,redirected:true},asset,cryptoImpl),/unavailable/);
 const url=dataURL(path,'https://site.example/sub/');assert.ok(url.startsWith('https://site.example/sub/data/catalog.json?v='));
});
test('slow requests are aborted and retry can succeed; errors do not become JSON',async()=>{
 const path='data/catalog.json';
 await assert.rejects(fetchJSON(path,{}, {timeout:8,cryptoImpl:webcrypto,fetchImpl:(_url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}))}),/timed out/);
 await assert.rejects(fetchJSON(path,{}, {cryptoImpl:webcrypto,fetchImpl:async()=>new Response('offline',{status:503})}),/unavailable/);
 assert.equal((await fetchJSON(path,{}, {cryptoImpl:webcrypto,fetchImpl:async()=>response(read(path))})).first,catalog.first);
});
test('privacy toggle removes old journey, blocks subsequent saving and allows opting back in',()=>{
 const s=storage();assert.equal(historyEnabled(s),true);rememberJourney('A','B',s);assert.deepEqual(restoreJourney(s),['A','B']);
 assert.equal(setHistoryEnabled(false,s),true);assert.equal(restoreJourney(s),null);rememberJourney('C','D',s);assert.equal(s.getItem('luxtransit.lastJourney'),null);
 setHistoryEnabled(true,s);rememberJourney('C','D',s);assert.deepEqual(restoreJourney(s),['C','D']);
});
test('clear all deletes only personal transit keys, preserves preferences and attempts all deletes on error',()=>{
 const s=storage();for(const key of PERSONAL_KEYS)writeLocal(key,['sample'],s);writeLocal('saveJourneyHistory',false,s);s.setItem('luxtransit.theme','og');s.setItem('other-app','keep');
 assert.ok(clearPersonalData(s));for(const key of PERSONAL_KEYS)assert.equal(readLocal(key,null,s),null);
 assert.equal(historyEnabled(s),false);assert.equal(s.getItem('luxtransit.theme'),'og');assert.equal(s.getItem('other-app'),'keep');
 const attempted=[];assert.equal(clearPersonalData({removeItem:k=>{attempted.push(k);if(k.endsWith('.favorites'))throw new Error('blocked');}}),false);assert.equal(attempted.length,PERSONAL_KEYS.length);
});
test('HTML enforces restrictive CSP with external scripts, validated links and no inline handlers',()=>{
 const html=read('index.html').toString(),headers=read('_headers').toString();
 const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
 for(const part of ["default-src 'none'","script-src 'self'","style-src 'self'","connect-src 'self'","worker-src 'self'","object-src 'none'","base-uri 'none'","form-action 'none'"])assert.ok(csp.includes(part),part);
 assert.ok(!csp.includes('unsafe-inline')&&!csp.includes('unsafe-eval'));assert.ok(html.indexOf('Content-Security-Policy')<html.indexOf('<script'));
 assert.doesNotMatch(html,/<script(?:\s[^>]*)?>\s*[^<\s]/i);assert.doesNotMatch(html,/\son[a-z]+\s*=|\sstyle\s*=/i);
 for(const match of html.matchAll(/<a\b[^>]*href="([^"]+)"/g))assert.ok(match[1]==='./'||match[1]==='#main-content'||approvedURL(match[1]),match[1]);
 assert.ok(headers.includes(csp)&&headers.includes('frame-ancestors')&&headers.includes('Permissions-Policy'));
});
