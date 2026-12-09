import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {writeFile,unlink,readFile,readdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h,useEffect} from 'react';
let createRoot;
const rootPath=fileURLToPath(new URL('../../../',import.meta.url)),output=fileURLToPath(new URL(`.performance-${process.pid}.mjs`,import.meta.url));
const bundled=await build({stdin:{contents:`export {PaginatedTable} from './apps/web/src/components/PaginatedTable';export {PaginatedList,useQueueDraft} from './apps/web/src/components/PaginatedList';export {DataTable} from './apps/web/src/components/ui';export {OrderProductSelect} from './apps/web/src/components/OrderProductSelect';export {useVisiblePolling} from './apps/web/src/components/useVisiblePolling';`,resolveDir:rootPath,loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',write:false});
await writeFile(output,bundled.outputFiles[0].contents);const m=await import(pathToFileURL(output).href);await unlink(output);
async function browser(html='<div id="root"></div>'){
 const dom=new JSDOM(html,{url:'http://localhost',pretendToBeVisual:true}),keys=['window','document','HTMLElement','HTMLInputElement','Node','navigator','IS_REACT_ACT_ENVIRONMENT'],saved=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 for(const k of keys)Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:k==='IS_REACT_ACT_ENVIRONMENT'?true:dom.window[k]});
 if(!createRoot)({createRoot}=await import('react-dom/client'));
 return {dom,close(){dom.window.close();for(const[k,d]of saved){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}};
}
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
async function input(el,value){await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new window.Event('input',{bubbles:true}));});}

test('10,000 records create only ten table rows; full-source search reaches the last record',async()=>{
 const env=await browser(),root=createRoot(document.getElementById('root'));let rendered=0;
 const rows=Array.from({length:10000},(_,i)=>({id:i+1}));
 try{
  await act(async()=>root.render(h(m.PaginatedTable,{rows,renderRow:row=>{rendered++;return h('tr',{key:row.id},h('td',null,'Order '+row.id));}},h('tbody'))));
  assert.equal(rendered,10);assert.equal(document.querySelectorAll('tbody tr').length,10);assert.equal(document.querySelectorAll('option').length,0,'very large tables do not create thousands of page options');
  await act(async()=>button('Last').click());assert.equal(document.querySelector('td').textContent,'Order 9991');assert.equal(rendered,20);
  let decorated=0;await act(async()=>root.render(h(m.DataTable,{headers:['Order'],rows:rows.map(r=>['Order '+r.id]),rowClassName:()=>{decorated++;return '';}})));
  assert.equal(decorated,10,'shared table decorates only the visible page');await input(document.querySelector('input[type=search]'),'Order 10000');assert.equal(document.querySelectorAll('tbody tr').length,1);assert.equal(document.querySelector('td').textContent,'Order 10000');
 }finally{await act(async()=>root.unmount());env.close();}
});

test('paged cards unmount off-page loaders while retaining edits, and revision changes reset stale drafts',async()=>{
 const env=await browser(),root=createRoot(document.getElementById('root')),mounted=new Set();
 function Card({item}){const [note,setNote]=m.useQueueDraft('note','');useEffect(()=>{mounted.add(item.id);return()=>mounted.delete(item.id);},[item.id]);return h('input',{'aria-label':'Draft '+item.id,value:note,onChange:e=>setNote(e.target.value)});}
 const items=Array.from({length:100},(_,i)=>({id:String(i),revision:1}));const render=()=>h(m.PaginatedList,{items,getKey:i=>i.id,draftKey:i=>i.id+':'+i.revision,renderItem:i=>h(Card,{key:i.id+':'+i.revision,item:i})});
 try{
  await act(async()=>root.render(render()));assert.equal(mounted.size,10);await input(document.querySelector('[aria-label="Draft 0"]'),'keep my counts');
  await act(async()=>button('Next').click());assert.equal(mounted.size,10);assert.ok(!mounted.has('0'));await act(async()=>button('Previous').click());assert.equal(document.querySelector('[aria-label="Draft 0"]').value,'keep my counts');
  items[0]={...items[0],revision:2};await act(async()=>root.render(render()));assert.equal(document.querySelector('[aria-label="Draft 0"]').value,'','server revision starts a fresh confirmed-work draft');
 }finally{await act(async()=>root.unmount());assert.equal(mounted.size,0);env.close();}
});

test('hidden/offline registers pause polling; slow requests cannot overlap and cleanup stops timers',async()=>{
 const env=await browser('<details id="panel"><summary>Register</summary><div id="root"></div></details>'),root=createRoot(document.getElementById('root'));let tick,reads=0,finish,stopped=0,cleared=0;
 window.setInterval=(fn)=>{tick=fn;return 7;};window.clearInterval=()=>cleared++;
 const refresh=()=>{reads++;return new Promise(resolve=>{finish=resolve;});};
 function Register(){const ref=m.useVisiblePolling(refresh,30000,()=>stopped++);return h('span',{ref});}
 try{
  await act(async()=>root.render(h(Register)));assert.equal(reads,0);document.getElementById('panel').open=true;await act(async()=>document.dispatchEvent(new window.Event('toggle')));assert.equal(reads,1);
  // Opening details also queues a native toggle task; drain it while the first request is pending.
  await act(async()=>new Promise(resolve=>setTimeout(resolve,0)));
  await act(async()=>tick());assert.equal(reads,1);await act(async()=>finish());
  Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});await act(async()=>tick());assert.equal(reads,1);
  Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});Object.defineProperty(navigator,'onLine',{configurable:true,value:false});await act(async()=>tick());assert.equal(reads,1);
  Object.defineProperty(navigator,'onLine',{configurable:true,value:true});await act(async()=>window.dispatchEvent(new window.Event('online')));assert.equal(reads,2);await act(async()=>finish());
  await act(async()=>root.unmount());assert.equal(stopped,1);assert.equal(cleared,1);await act(async()=>tick());assert.equal(reads,2);
 }finally{await act(async()=>root.unmount());env.close();}
});

test('product chooser caps options while preserving a selected article and searching the entire catalogue',async()=>{
 const env=await browser(),root=createRoot(document.getElementById('root')),products=Array.from({length:5000},(_,i)=>({sku:'SKU-'+i,label:'Article '+i}));let selected;
 try{
  await act(async()=>root.render(h(m.OrderProductSelect,{products,value:'SKU-4999',onChange:value=>selected=value})));assert.ok(document.querySelectorAll('option').length<=52);assert.equal(document.querySelector('select').value,'SKU-4999');
  await input(document.querySelector('input'),'Article 4999');await act(async()=>document.querySelector('input').dispatchEvent(new window.Event('focusin',{bubbles:true})));await act(async()=>document.querySelector('[role=option]').click());assert.equal(selected,'SKU-4999');
 }finally{await act(async()=>root.unmount());env.close();}
});

test('regression guard rejects eager record-map bodies inside paginated tables across modules',async()=>{
 const violations=[];
 const reviewed={
  'features/admin/WorkflowTracker.tsx:matches?.items':'Tracker search is server-paged at ten and has matching-order page controls.',
  'features/sales/SMApprovalNotifications.tsx:report.items':'Approval API is server-paged at ten with inbox page controls.',
  'components/FeedbackToasts.tsx:items':'Toast store caps at five; toast expiry is separately tested.',
  'features/accounts/AccountViews.tsx:topProducts':'Top six stock cards, not a full register.',
  'features/catalog/CatalogOrderView.tsx:shownCatalogProducts':'Sliced to ten using clamped article page.',
  'features/catalog/CatalogOrderView.tsx:cartProducts':'Current editable bill lines; retain whole-bill validation and review.',
  'features/operations/OperationsViews.tsx:vendorGroups':'Expanded single delivery route; QR opens the specific stop without hiding its work.',
  'features/owner/OwnerDashboard.tsx:rows':'Owner API returns ten records with server page/count; dedicated pagination test.',
 };
 async function scan(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const path=dir+'/'+entry.name;if(entry.isDirectory())await scan(path);else if(path.endsWith('.tsx')){const text=await readFile(path,'utf8'),file=ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);function walk(node){if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='map'){
 let parent=node.parent,body=false,paged=false,lazy=false;while(parent){if(ts.isJsxAttribute(parent)&&parent.name.getText(file)==='renderRow')lazy=true;if(ts.isJsxElement(parent)){const name=parent.openingElement.tagName.getText(file);body||=name==='tbody';paged||=name==='PaginatedTable';}parent=parent.parent;}
 const source=node.expression.expression.getText(file);if(body&&paged&&!lazy&&source!=='paymentPreview.row')violations.push(path+': '+source);
 let ancestor=node.parent,jsx=false,protectedList=false;
 while(ancestor){if(ts.isJsxExpression(ancestor))jsx=true;if(ts.isJsxAttribute(ancestor)&&!['left','right','children'].includes(ancestor.name.getText(file)))protectedList=true;if(ts.isJsxElement(ancestor)&&['PaginatedList','PaginatedTable','select','datalist','svg','ul','ol','form','InteractiveChart'].includes(ancestor.openingElement.tagName.getText(file)))protectedList=true;ancestor=ancestor.parent;}
 const callback=node.arguments[0];let createsJsx=false;function inspect(n){if(ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n))createsJsx=true;ts.forEachChild(n,inspect);}if(callback)inspect(callback);
 const key=path.split('apps/web/src/')[1]+':'+source;
 if(jsx&&createsJsx&&!protectedList&&/^(?:snapshot\.|data\.|filtered|visible|shown|.*(?:items|rows|orders|jobs|entries|records|payments|tickets|products|parties|cases|drafts|reports|tasks|consignments|groups)$)/i.test(source)&&!source.includes('.slice(')&&!reviewed[key])violations.push(key+' needs pagination or a documented existing bound');

 }ts.forEachChild(node,walk);}walk(file);}}}await scan(rootPath+'apps/web/src');assert.deepEqual(violations,[],'pass raw rows and renderRow so off-page records are never rendered');
});
