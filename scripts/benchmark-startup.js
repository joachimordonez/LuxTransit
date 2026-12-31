(async()=>{
 const results=[];const output=document.getElementById('output'),container=document.getElementById('frames');
 for(let i=1;i<=3;i++)for(const type of ['baseline','candidate']){
   const f=document.createElement('iframe');f.width=390;f.height=700;const start=performance.now();f.src=type+'-'+i+'/index.html';container.append(f);
   const started=Date.now();let doc;
   while(Date.now()-started<15000){try{doc=f.contentDocument;if(doc?.querySelector('#j-find')&&!doc.querySelector('#j-find').disabled)break}catch{}await new Promise(r=>setTimeout(r,10));}
   if(!doc?.querySelector('#j-find')||doc.querySelector('#j-find').disabled){results.push({type,i,error:'timeout'});f.remove();continue}
   const readyMs=Math.round(performance.now()-start);await new Promise(r=>setTimeout(r,750));
   const requests=f.contentWindow.performance.getEntriesByType('resource');results.push({type,i,readyMs,boardRequests:requests.filter(r=>r.name.includes('/data/board-')).length});f.remove();output.textContent=JSON.stringify(results,null,2);
 }
 const med=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
 output.textContent=JSON.stringify({results,medianReadyMs:{baseline:med(results.filter(r=>r.type==='baseline'&&r.readyMs).map(r=>r.readyMs)),candidate:med(results.filter(r=>r.type==='candidate'&&r.readyMs).map(r=>r.readyMs))}},null,2)
})();
