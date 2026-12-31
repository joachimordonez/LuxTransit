import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const js=html.match(/<script>\s*\/\* Appearance[\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g,'');
const css=fs.readFileSync(new URL('../dist/comfort.css',import.meta.url),'utf8');
const sw=fs.readFileSync(new URL('../dist/sw.js',import.meta.url),'utf8');
function simulate(saved,systemDark){
 const storage=new Map([['luxtransit.theme',saved]]),events={},scheme={},color={},select={value:'auto',addEventListener:(type,fn)=>events['select:'+type]=fn},root={style:{},theme:null,setAttribute(k,v){this.theme=v;},removeAttribute(){this.theme=null;}};
 const document={documentElement:root,querySelector(q){return q.includes('theme-color')?color:scheme;},getElementById(){return select;},addEventListener(type,fn){events[type]=fn;}};
 const system={matches:systemDark,addEventListener(type,fn){events['system:'+type]=fn;}};
 vm.runInNewContext(js,{document,window:{matchMedia:()=>system},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 events.DOMContentLoaded();return{root,select,storage,color,scheme,system,events};
}
test('OG Fuchsia explicitly opts out of Android and system darkening before the app loads',()=>{const t=simulate('og',true);assert.equal(t.root.theme,'og');assert.equal(t.root.style.colorScheme,'only light');assert.equal(t.scheme.content,'only light');assert.equal(t.color.content,'#d00070');assert.equal(t.select.value,'og');assert.match(css,/:root\[data-theme=og\]\{\s*color-scheme:only light/);});
test('theme changes independently of the timetable module, persist and restore system preferences',()=>{const t=simulate('dark',true);t.select.value='og';t.events['select:change']();assert.equal(t.root.theme,'og');assert.equal(t.storage.get('luxtransit.theme'),'og');t.system.matches=false;t.events['system:change']();assert.equal(t.root.theme,'og');t.select.value='auto';t.events['select:change']();assert.equal(t.root.theme,null);assert.equal(t.color.content,'#f2f5f4');t.system.matches=true;t.events['system:change']();assert.equal(t.color.content,'#243139');});
test('theme-critical page assets and service worker precache use the same release version',()=>{for(const asset of ['style.css','planner.css','lines.css','trip-details.css','comfort.css','app.js']){assert.ok(html.includes(`${asset}?v=10`));assert.ok(sw.includes(`${asset}?v=10`));}assert.ok(sw.includes("cache:'reload'"));});
