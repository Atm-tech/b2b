import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const dataUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('UAT tester guides the real PO first, advances only from backend evidence, opens the assigned module and logs issues',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.uatCalls=[];
 const first={id:'po',title:'Create the test PO',role:'Purchaser',username:'pur',module:'Purchase',instructions:['Select TEST supplier.','Enter 40 units, rate 10. Save the PO.'],expected:'40 units saved',state:'action',evidence:[]};
 globalThis.uatFixture={id:'run-1',label:'Morning test',status:'Active',sku:'UAT-SKU',supplierId:'UAT-SUP',shopId:'UAT-SHOP',warehouseId:'WH',steps:[first,{...first,id:'receipt',title:'Receive 40 units',username:'wh',module:'Receipts',state:'waiting'}],events:[],totals:{available:0,blocked:0,pending:0}};
 let code=ts.transpileModule(readFileSync(new URL('../src/features/admin/UatTester.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const replacements={'../analytics/ModuleVisuals':dataUrl('export const MixChart=()=>null;export const PerformanceDial=()=>null;export const Bars=()=>null;'),react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'../../app/shared':dataUrl(`export const api={get:async path=>{globalThis.uatCalls.push(['GET',path]);if(path.endsWith('/setup'))return {data:{enabled:true,warehouses:[{id:'WH',name:'Warehouse'}],users:[]}};if(path.endsWith('/reset-preview'))return {data:{counts:{payments:1},kept:[]}};return {data:globalThis.uatFixture}},post:async(path,body)=>{globalThis.uatCalls.push(['POST',path,body]);return {data:{ok:true,run:globalThis.uatFixture}}}};export const formatDateTimeIst=String;export const getVisibleViewsForMode=()=>['Purchase','Receipts'];`),'../../app/feedback':dataUrl(`import {useState} from '${import.meta.resolve('react')}';export const useFeedbackState=()=>useState('');`),'../../components/ui':dataUrl(`import {createElement as h} from '${import.meta.resolve('react')}';export const Panel=({children,title})=>h('article',null,h('h2',null,title),children);export const DataTable=()=>null;`),'../../components/PaginatedList':dataUrl(`export const PaginatedList=()=>null;`)};
 for(const [name,value]of Object.entries(replacements))for(const q of ['"',"'"])code=code.replaceAll(`from ${q}${name}${q}`,`from "${value}"`);
 const {UatTester}=await import(dataUrl(code));const {createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));let opened='';
 try{
  await act(async()=>root.render(h(UatTester,{token:'test',user:{username:'pur',role:'Purchaser',roles:['Purchaser']},onOpen:view=>opened=view})));
  assert.match(document.querySelector('.uat-instruction').textContent,/Enter 40 units, rate 10/);assert.equal(globalThis.uatCalls.some(c=>c[0]==='POST'),false,'opening the guide must not create a PO');
  assert.ok(![...document.querySelectorAll('button')].some(b=>/mark.*(?:done|passed)/i.test(b.textContent)));
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Open Purchase').click());assert.equal(opened,'Purchase');
  globalThis.uatFixture={...globalThis.uatFixture,steps:[{...first,state:'passed',evidence:['PO-1: 40 units']},{...first,id:'receipt',title:'Receive 40 units',username:'wh',state:'action'}]};
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Check evidence now').click());
  assert.match(document.querySelector('.uat-progress').textContent,/1 \/ 2/);assert.match(document.querySelector('.uat-instruction h3').textContent,/Receive 40/);
  const textarea=document.querySelector('textarea');await act(async()=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea),'value').set.call(textarea,'Scanner does not focus');textarea.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await act(async()=>document.querySelector('.uat-issue').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
  assert.deepEqual(globalThis.uatCalls.find(c=>c[0]==='POST'),['POST','/uat/run-1/issues',{note:'Scanner does not focus'}]);
  globalThis.uatFixture={...globalThis.uatFixture,steps:Array.from({length:23},(_,i)=>({...first,id:'step-'+i,title:'Test step '+(i+1),state:i===0?'action':'waiting'}))};
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Check evidence now').click());assert.equal(document.querySelectorAll('.uat-stop').length,10);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Next steps').click());assert.equal(document.querySelector('.uat-stop span').textContent,'11');
  await act(async()=>document.querySelector('.uat-stop').click());assert.equal(document.querySelector('.uat-instruction h3').textContent,'Test step 11');
  await act(async()=>root.render(h(UatTester,{token:'test',user:{username:'admin',role:'Admin',roles:['Admin']},onOpen:view=>opened=view})));
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Preview test data to remove').click());
  const resetButton=()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Remove test data and restart');assert.equal(resetButton().disabled,true);
  const confirmation=document.querySelector('input[autocomplete=off]');await act(async()=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(confirmation),'value').set.call(confirmation,'RESET');confirmation.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});assert.equal(resetButton().disabled,false);
  await act(async()=>resetButton().click());const reset=globalThis.uatCalls.find(c=>c[1]==='/uat/run-1/reset');assert.equal(reset[2].confirmation,'RESET');assert.match(reset[2].requestId,/^[0-9a-f-]{36}$/i);


 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.uatCalls;delete globalThis.uatFixture;}
});
