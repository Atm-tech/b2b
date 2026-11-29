import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('owner bottom tabs request only paginated read reports and keep logout available',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.ownerCalls=[];
 let code=ts.transpileModule(readFileSync(new URL('../src/features/owner/OwnerDashboard.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace(/import ['"]\.\/owner.css['"];?/,'');
 const replacements={react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'../../app/shared':url(`export const formatMoney=String,formatDateTimeIst=String,indiaDateKey=()=> '2026-11-29';export const api={get:async(path,{params})=>{globalThis.ownerCalls.push({path,...params});return {data:{...params,asOf:'2026-11-29',summary:{purchases:1,sales:12,purchaseValue:100,salesValue:200,verifiedCollections:50,delayedCases:2,pendingCollection:100,pendingSupplier:0,pendingDeliveries:2,pendingReceipts:0,unverifiedReceipts:1,verifiedSupplierPayments:20},total:12,pageSize:10,roleTotals:[],completion:[{stage:'Sales fulfilment',total:4,completed:3,pending:1,overdue:1,percent:75},{stage:'Purchase receipt',total:0,completed:0,pending:0,overdue:0,percent:null}],items:params.tab==='sales'?Array.from({length:params.page===1?10:2},(_,i)=>({reference:'SO-'+((params.page-1)*10+i),party:'Customer',owner:'s1',createdAt:'2026-11-29',quantity:1,verified:0,bill:10,pending:10,status:'Booked'})):[]}}}};`),'../../app/feedback':url(`import {useState} from '${import.meta.resolve('react')}';export const useFeedbackState=()=>useState('');`),'../../components/navigation':url('export const SidebarVectorIcon=()=>null;')};
 for(const [key,value]of Object.entries(replacements))for(const quote of ['"',"'"])code=code.replaceAll(`from ${quote}${key}${quote}`,`from "${value}"`);
 const {OwnerDashboard}=await import(url(code)),{createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));let loggedOut=false;
 try{
  await act(async()=>root.render(h(OwnerDashboard,{token:'owner',user:{fullName:'MASTER'},onLogout:()=>loggedOut=true})));
  assert.equal(document.querySelectorAll('.owner-kpis .info').length,2);assert.match(document.querySelector('.owner-kpis .low').textContent,/Action required/);assert.equal(document.querySelectorAll('.owner-backlog .watch').length,3);assert.equal(document.querySelectorAll('.owner-backlog .good').length,3);assert.match(document.querySelector('.owner-home-key').textContent,/Blue: activity/);assert.match(document.querySelector('.owner-completion').textContent,/Efficiency matrix/);assert.match(document.querySelector('.owner-completion').textContent,/75.0%/);assert.match(document.querySelector('.owner-completion').textContent,/No activity/);assert.equal(document.querySelector('.owner-completion-track .overdue').style.width,'25%');
  const tabs=[...document.querySelectorAll('.owner-dock button')];assert.deepEqual(tabs.map(b=>b.textContent),['Home','Purchase','Sales','Delays','Role performance']);
  await act(async()=>tabs[2].click());assert.equal(document.querySelectorAll('tbody tr').length,10);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Next').click());assert.equal(document.querySelectorAll('tbody tr').length,2);assert.equal(globalThis.ownerCalls.at(-1).page,2);
  await act(async()=>tabs[4].click());assert.ok(document.querySelector('select'));assert.equal(globalThis.ownerCalls.at(-1).tab,'team');assert.equal(globalThis.ownerCalls.at(-1).page,1);
  assert.ok(globalThis.ownerCalls.every(c=>c.path==='/owner/dashboard'));
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Logout').click());assert.equal(loggedOut,true);
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.ownerCalls;}
});
