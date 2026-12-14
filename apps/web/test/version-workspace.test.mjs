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
 let api=axios.create({adapter:async config=>{const method=config.method,url=config.url;calls.push({method,url,body:config.data&&JSON.parse(config.data)});let data=null;if(url==='/slow-test-request')await new Promise(r=>{releasePending=r;});
  if(url==='/workflow-channel/resolve')data={keys:[]};
  else if(url.includes('/draft/')){if(method==='put'){if(failSave)throw {config,response:{data:{message:'Draft service unavailable'}}};drafts.set(url,JSON.parse(config.data));data={ok:true};}else if(method==='delete'){drafts.delete(url);data={ok:true};}else data=drafts.has(url)?{draft:drafts.get(url)}:null;}
  else if(url==='/stock-v2/warehouses')data=[{id:'W',name:'Warehouse'}];else if(method==='get'&&url==='/stock-v2/W')data={state:{...empty},revision:0};
  else if(url==='/stock-v2/W/stock-request'){const p=JSON.parse(config.data).payload;empty.stockRequests=[...empty.stockRequests.map(r=>({...r,status:'Cancelled'})),{...p,id:`REQ${empty.stockRequests.length+1}`,availableAtRequest:100,shortageQuantity:p.requestedTotal-100,status:'Pending',createdBy:7}];data={state:{...empty},revision:0};}
  else if(url==='/stock-v2/W/order')data={state:{...empty},revision:1};
  return {data,status:200,statusText:'OK',headers:{},config};}});globalThis.__versionTestApi=api;
 const entry=fileURLToPath(new URL('../src/features/stock-v2/VersionWorkspace.tsx',import.meta.url));
 const hook=fileURLToPath(new URL('../src/features/stock-v2/useLegacyVersionDraft.ts',import.meta.url));
 const output=fileURLToPath(new URL(`.version-ui-${Date.now()}.mjs`,import.meta.url));
 const rootDir=fileURLToPath(new URL('../../../',import.meta.url));
 const bundle=await build({stdin:{contents:`export {VersionWorkspace} from ${JSON.stringify(entry)};export {useLegacyVersionDraft} from ${JSON.stringify(hook)};export {api} from './apps/web/src/app/shared';`,resolveDir:rootDir,loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl'},write:false,plugins:[{name:'css',setup(b){b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));}}]});await writeFile(output,bundle.outputFiles[0].contents);
 let root;
 try{const module=await import(pathToFileURL(output).href),{VersionWorkspace,useLegacyVersionDraft}=module;module.api.defaults.adapter=api.defaults.adapter;api=module.api;const user={id:7,fullName:'Tester',role:'Admin',roles:['Admin']};
  function Harness(){const [note,setNote]=useState('');useLegacyVersionDraft(7,'admin',{noteForm:{value:{note},set:v=>setNote(v.note),initial:{note:''}}});return createElement(VersionWorkspace,{user,token:'admin',busy:false},createElement('main',{className:'app-shell'},createElement('label',null,'Old note',createElement('input',{value:note,onChange:e=>setNote(e.target.value)}))));}
  window.addEventListener('bconnect-version-pause',e=>pauses.push(e.detail.paused));root=createRoot(document.getElementById('root'));await act(async()=>{root.render(createElement(Harness));await new Promise(r=>setTimeout(r,20));});
  const click=async text=>{const button=Array.from(document.querySelectorAll('button')).find(n=>n.textContent===text||n.getAttribute('aria-label')===text);assert.ok(button,`Button ${text}`);await act(async()=>{button.click();await new Promise(r=>setTimeout(r,20));});};
  const change=async(label,value)=>{const n=Array.from(document.querySelectorAll('label')).find(n=>n.textContent.startsWith(label))?.querySelector('input');assert.ok(n,`Input ${label}`);await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,value);n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));});};
  const scans=[];window.addEventListener('bconnect-scan-bill',e=>scans.push(e.detail));assert.equal(document.querySelector('.version-bar [aria-label="Scan bill QR"]'),null);
  assert.equal(document.querySelector('[aria-pressed=true]').textContent,'New · production');
  const account=document.querySelector('.production-header .production-account');
  assert.ok(account && !account.open);
  assert.ok(account.querySelector('[aria-pressed=true]'));
  account.querySelector('summary').click();
  assert.equal(account.open,true);
  document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape'}));
  assert.equal(account.open,false);
  account.querySelector('summary').click();
  await click('Old · legacy');await click('Discard unfinished work and switch');
  assert.equal(document.querySelector('[aria-pressed=true]').textContent,'Old · legacy');
  await change('Old note','Keep my progress');await click('New · production');await click('Stay here');assert.equal(document.querySelector('.app-shell input').value,'Keep my progress');
  const pending=api.post('/slow-test-request',{});await act(async()=>{await new Promise(r=>setTimeout(r,5));});await click('New · production');await click('Save as draft and switch');assert.match(document.querySelector('[role=alert]').textContent,/still posting/);await act(async()=>{releasePending();await pending;});await click('Stay here');
  await click('New · production');failSave=true;await click('Save as draft and switch');assert.match(document.querySelector('[role=alert]').textContent,/unavailable/);assert.equal(document.querySelector('[aria-pressed=true]').textContent,'Old · legacy');failSave=false;await click('Save as draft and switch');
  assert.equal(document.querySelector('[aria-pressed=true]').textContent,'New · production');assert.equal(drafts.get('/stock-v2/draft/old/workspace').forms.noteForm.note,'Keep my progress');assert.ok(pauses.includes(true));assert.equal(document.querySelector('.app-shell').parentElement.hidden,true);
  await click('Products');await change('Name','New draft article');await click('Sales');assert.ok(document.querySelector('[aria-label="Sales type"]'),'SO uses the shared B2B/B2C customer flow');await act(async()=>document.querySelector('.production-back').click());assert.equal(Array.from(document.querySelectorAll('label')).find(n=>n.textContent==='Name').querySelector('input').value,'New draft article');
  await click('Old · legacy');await click('Save as draft and switch');assert.equal(document.querySelector('.app-shell input').value,'Keep my progress');assert.ok(drafts.has('/stock-v2/draft/new/workspace'));
  await click('New · production');await click('Save as draft and switch');await click('Products');assert.equal(Array.from(document.querySelectorAll('label')).find(n=>n.textContent==='Name').querySelector('input').value,'');await click('Resume saved draft');await click('Products');assert.equal(Array.from(document.querySelectorAll('label')).find(n=>n.textContent==='Name').querySelector('input').value,'New draft article');
  await click('Old · legacy');await click('Discard unfinished work and switch');assert.equal(drafts.has('/stock-v2/draft/new/workspace'),false);assert.equal(document.querySelector('.app-shell input').value,'Keep my progress');
  await click('New · production');await click('Discard unfinished work and switch');await click('Old · legacy');await click('Discard unfinished work and switch');assert.equal(document.querySelector('.app-shell input').value,'');assert.equal(drafts.has('/stock-v2/draft/old/workspace'),false);
  const qr={target:{side:'Sales',orderId:'SO2-QR'},workspace:'new',warehouseId:'W',createdAt:'2026-12-08T08:00:00Z',state:'action',message:'Next: bill confirmed movements.',action:{view:'Billing'},milestone:'Accounts billing',milestones:[]};
  await act(async()=>window.dispatchEvent(new CustomEvent('bconnect-open-bill',{detail:qr})));assert.ok(document.querySelector('[role=dialog]'),'QR version change uses the existing draft decision');await click('Save as draft and switch');assert.match(document.querySelector('.bill-action-banner').textContent,/SO2-QR/);assert.match(document.querySelector('[aria-pressed=true]').textContent,/New .*production/);
  await click('Scan bill QR');assert.equal(scans.at(-1).module,'Billing');
  await act(async()=>window.dispatchEvent(new CustomEvent('bconnect-open-bill',{detail:{...qr,warehouseId:'OTHER'}})));assert.match(document.querySelector('[role=alert]').textContent,/another warehouse/);assert.match(document.querySelector('.bill-action-banner').textContent,/SO2-QR/);
  assert.equal(calls.filter(c=>c.method==='post'&&c.url!=='/slow-test-request'&&c.url!=='/workflow-channel/resolve').length,0,'switching never posts business records');
  assert.equal(calls.filter(c=>c.method==='post'&&c.url!=='/slow-test-request'&&c.url!=='/workflow-channel/resolve').length,0,'switching and editing drafts never posts business records');

 }finally{if(root)await act(async()=>root.unmount());await unlink(output);delete globalThis.__versionTestApi;delete globalThis.IS_REACT_ACT_ENVIRONMENT;for(const k of names){if(saved[k])Object.defineProperty(globalThis,k,saved[k]);else delete globalThis[k];}dom.window.close();}
});
