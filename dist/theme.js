/* Appearance is independent of the timetable module so stale app scripts cannot suppress OG mode. */
(function(){
 const root=document.documentElement,system=window.matchMedia('(prefers-color-scheme: dark)');
 const colorMeta=document.querySelector('meta[name="theme-color"]'),schemeMeta=document.querySelector('meta[name="color-scheme"]');
 let active='auto';
 function apply(value){
  active=['auto','light','dark','og'].includes(value)?value:'auto';
  if(active==='auto')root.removeAttribute('data-theme');else root.setAttribute('data-theme',active);
  const scheme=active==='og'||active==='light'?'only light':active==='dark'?'dark':'light dark';
  root.style.colorScheme=scheme;schemeMeta.content=scheme;
  colorMeta.content=active==='og'?'#d00070':active==='dark'||active==='auto'&&system.matches?'#243139':'#f2f5f4';
  const select=document.getElementById('theme-choice');if(select)select.value=active;
  try{localStorage.setItem('luxtransit.theme',active);}catch{}
 }
 try{apply(localStorage.getItem('luxtransit.theme')||'auto');}catch{apply('auto');}
 document.addEventListener('DOMContentLoaded',()=>{const select=document.getElementById('theme-choice');select.value=active;select.addEventListener('change',()=>apply(select.value));});
 system.addEventListener?.('change',()=>{if(active==='auto')apply('auto');});
})();
