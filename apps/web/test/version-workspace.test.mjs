import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {createElement,act,useState} from 'react';
import axios from 'axios';
import {writeFile,unlink} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';

test('version switch preserves drafts, opens New fresh, isolates module forms, and discards only unfinished work',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost/'});
 const names=['window','document','HTMLElement','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','MutationObserver','localStorage','CustomEvent','MouseEvent','Event'];
 const saved=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));for(const k of names)Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const {createRoot}=await import('react-dom/client');
 const drafts=new Map(),calls=[],pauses=[];let failSave=false,releasePending;
 const empty={stockRequests:[],variants:[],orders:[],movements:[],bills:[],payments:[],stock:[],ledger:[],audit:[]};
 const api=axios.create({adapter:async config=>{const method=config.method,url=config.url;calls.push({method,url,body:config.data&&JSON.parse(config.data)});let data=null;if(url==='/slow-test-request')await new Promise(r=>{releasePending=r;});
  if(url.includes('/draft/')){if(method==='put'){if(failSave)throw {config,response:{data:{message:'Draft service unavailable'}}};drafts.set(url,JSON.parse(config.data));data={ok:true};}else if(method==='delete'){drafts.delete(url);data={ok:true};}else data=drafts.has(url)?{draft:drafts.get(url)}:null;}
  else if(url==='/stock-v2/warehouses')data=[{id:'W',name:'Warehouse'}];else if(method==='get'&&url==='/stock-v2/W')data={state:{...empty},revision:0};
  else if(url==='/stock-v2/W/stock-request'){const p=JSON.parse(config.data).payload;empty.stockRequests=[...empty.stockRequests.map(r=>({...r,status:'Cancelled'})),{...p,id:`REQ${empty.stockRequests.length+1}`,availableAtRequest:100,shortageQuantity:p.requestedTotal-100,status:'Pending',createdBy:7}];data={state:{...empty},revision:0};}
  else if(url==='/stock-v2/W/order')data={state:{...empty},revision:1};
  return {data,status:200,statusText:'OK',headers:{},config};}});globalThis.__versionTestApi=api;
 const entry=fileURLToPath(new URL('../src/features/stock-v2/VersionWorkspace.tsx',import.meta.url));
 const hook=fileURLToPath(new URL('../src/features/stock-v2/useLegacyVersionDraft.ts',import.meta.url));
 const output=fileURLToPath(new URL(`.version-ui-${Date.now()}.mjs`,import.meta.url));
 const bundle=await build({stdin:{contents:`export {VersionWorkspace} from ${JSON.stringify(entry)};export {useLegacyVersionDraft} from ${JSON.stringify(hook)};`,resolveDir:fileURLToPath(new URL('.',import.meta.url)),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',external:['react','react-dom','react/jsx-runtime','xlsx'],write:false,plugins:[{name:'mock-shared',setup(b){b.onResolve({filter:/\/app\/shared$/},()=>({path:'shared',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:"export const api=globalThis.__versionTestApi; export const WORKSPACE_DRAFT_KEY='aapoorti-b2b-workspace';"}));b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));}}]});await writeFile(output,bundle.outputFiles[0].contents);
 let root;
 try{const {VersionWorkspace,useLegacyVersionDraft}=await import(pathToFileURL(output).href);const user={id:7,fullName:'Tester',role:'Admin',roles:['Admin']};
  function Harness(){const [note,setNote]=useState('');useLegacyVersionDraft(7,'admin',{noteForm:{value:{note},set:v=>setNote(v.note),initial:{note:''}}});return createElement(VersionWorkspace,{user,token:'admin',busy:false},createElement('main',{className:'app-shell'},createElement('label',null,'Old note',createElement('input',{value:note,onChange:e=>setNote(e.target.value)}))));}
  window.addEventListener('bconnect-version-pause',e=>pauses.push(e.detail.paused));root=createRoot(document.getElementById('root'));await act(async()=>{root.render(createElement(Harness));await new Promise(r=>setTimeout(r,20));});
  const click=async text=>{const button=Array.from(document.querySelectorAll('button')).find(n=>n.textContent===text);assert.ok(button,`Button ${text}`);await act(async()=>{button.click();await new Promise(r=>setTimeout(r,20));});};
  const change=async(label,value)=>{const n=Array.from(document.querySelectorAll('label')).find(n=>n.textContent.startsWith(label))?.querySelector('input');assert.ok(n,`Input ${label}`);await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,value);n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));});};
  assert.equal(document.querySelector('[aria-pressed=true]').textContent,'Old · default');
  await change('Old note','Keep my progress');await click('New · stock controlled');await click('Stay here');assert.equal(document.querySelector('.app-shell input').value,'Keep my progress');
  const pending=api.post('/slow-test-request',{});await act(async()=>{await new Promise(r=>setTimeout(r,5));});await click('New · stock controlled');await click('Save as draft and switch');assert.match(document.querySelector('[role=alert]').textContent,/still posting/);await act(async()=>{releasePending();await pending;});await click('Stay here');
  await click('New · stock controlled');failSave=true;await click('Save as draft and switch');assert.match(document.querySelector('[role=alert]').textContent,/unavailable/);assert.equal(document.querySelector('[aria-pressed=true]').textContent,'Old · default');failSave=false;await click('Save as draft and switch');
  assert.equal(document.querySelector('[aria-pressed=true]').textContent,'New · stock controlled');assert.equal(drafts.get('/stock-v2/draft/old/workspace').forms.noteForm.note,'Keep my progress');assert.ok(pauses.includes(true));assert.equal(document.querySelector('.app-shell').parentElement.hidden,true);
  await click('Catalog');await change('Article name','New draft article');await click('Sales');assert.equal(document.querySelector('.stock-v2 input').value,'');await click('Catalog');assert.equal(Array.from(document.querySelectorAll('label')).find(n=>n.textContent==='Article name').querySelector('input').value,'New draft article');
  await click('Old · default');await click('Save as draft and switch');assert.equal(document.querySelector('.app-shell input').value,'Keep my progress');assert.ok(drafts.has('/stock-v2/draft/new/workspace'));
  await click('New · stock controlled');await click('Save as draft and switch');await click('Catalog');assert.equal(Array.from(document.querySelectorAll('label')).find(n=>n.textContent==='Article name').querySelector('input').value,'');await click('Resume saved draft');await click('Catalog');assert.equal(Array.from(document.querySelectorAll('label')).find(n=>n.textContent==='Article name').querySelector('input').value,'New draft article');
  await click('Old · default');await click('Discard unfinished work and switch');assert.equal(drafts.has('/stock-v2/draft/new/workspace'),false);assert.equal(document.querySelector('.app-shell input').value,'Keep my progress');
  await click('New · stock controlled');await click('Discard unfinished work and switch');await click('Old · default');await click('Discard unfinished work and switch');assert.equal(document.querySelector('.app-shell input').value,'');assert.equal(drafts.has('/stock-v2/draft/old/workspace'),false);
  assert.equal(calls.filter(c=>c.method==='post'&&c.url!=='/slow-test-request').length,0,'switching never posts business records');
  empty.variants=Array.from({length:12},(_,i)=>({id:`V${i}`,name:`Product ${i}`,barcode:`000${i}`,mrp:100,purchaseRate:60,sellingRate:80}));empty.stock=empty.variants.map((v,i)=>({variantId:v.id,onHand:i===0?100:i===1?0:5,reserved:0,available:i===0?100:i===1?0:5}));
  await click('New · stock controlled');await click('Discard unfinished work and switch');await click('Sales');assert.equal(document.querySelector('.stock-v2 .v2-table tbody').children.length,10,'stock-first sales catalog shows ten records');
  await change('Customer','B2B customer');await click('Add line');const select=Array.from(document.querySelectorAll('.stock-v2 label')).find(n=>n.textContent.startsWith('Article + MRP')).querySelector('select');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,'V0');select.dispatchEvent(new Event('change',{bubbles:true}));});await change('Quantity','1000');await change('Agreed unit rate','80');await click('Request extra quantity from SM');
  const quantityInput=()=>Array.from(document.querySelectorAll('.stock-v2 label')).find(n=>n.textContent==='Quantity').querySelector('input');assert.equal(quantityInput().value,'100');assert.equal(empty.stockRequests[0].shortageQuantity,900);
  empty.stockRequests=empty.stockRequests.map(r=>({...r,status:'Rejected',note:'Not available'}));await click('Refresh');assert.equal(quantityInput().value,'100');assert.match(document.querySelector('.v2-stock-request [role=status]').textContent,/declined/);
  await click('Request extra quantity from SM');empty.stockRequests=empty.stockRequests.map((r,i)=>i===1?{...r,status:'Approved',note:'Approved 900 extra'}:r);await click('Refresh');assert.equal(quantityInput().value,'1000');await click('Confirm and post');const booked=calls.find(c=>c.url==='/stock-v2/W/order').body.payload;assert.equal(booked.lines[0].quantity,'1000');assert.equal(booked.lines[0].stockRequestId,'REQ2');assert.equal(booked.cartId,empty.stockRequests[1].cartId);
 }finally{if(root)await act(async()=>root.unmount());await unlink(output);delete globalThis.__versionTestApi;delete globalThis.IS_REACT_ACT_ENVIRONMENT;for(const k of names){if(saved[k])Object.defineProperty(globalThis,k,saved[k]);else delete globalThis[k];}dom.window.close();}
});
