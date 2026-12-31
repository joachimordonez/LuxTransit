import {fetchJSON,validateData} from './security.js?v=11';
import {findJourneys} from './routing.js?v=11';
let dataset=null;let pending=null;
async function data(){if(dataset)return dataset;if(!pending){pending=Promise.all([fetchJSON('data/routing.json'),fetchJSON('data/catalog.json')]).then(x=>{validateData('data/routing.json',x[0],{catalog:x[1]});return dataset=x;}).catch(e=>{pending=null;throw e;});}return pending;}
self.onmessage=async({data:msg})=>{if(msg.type!=='plan')return;try{self.postMessage({id:msg.id,type:'progress',message:dataset?'Calculating journey…':'Loading the route network…'});const [graph,catalog]=await data();self.postMessage({id:msg.id,type:'progress',message:'Calculating your journey…'});const journeys=findJourneys(graph,catalog,msg.options);self.postMessage({id:msg.id,type:'result',journeys});}catch(error){self.postMessage({id:msg.id,type:'error',message:error?.message||'Journey planning failed.'});}};
