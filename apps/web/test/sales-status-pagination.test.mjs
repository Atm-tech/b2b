import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('SM status requests ten-row server pages, keeps whole-team totals and resets filters to page one',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.statusCalls=[];
 let code=ts.transpileModule(readFileSync(new URL('../src/features/sales/SalesStatusPage.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const replacements={react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'@aapoorti-b2b/domain':url('export const isSalesTeamManager=()=>true;'),'../../app/shared':url(`export const api={get:async(path,opts)=>{globalThis.statusCalls.push({path,...opts});const page=opts.params.page;return {data:{summary:[{id:1,username:'s1',fullName:'Sales One',orders:23,bookedValue:230,pendingAmount:230,deliveryPending:23,collectionPending:23,approvals:0,carts:0}],orders:Array.from({length:page===3?3:10},(_,i)=>({reference:'SO-'+((page-1)*10+i+1),salesmanId:1,customer:'Customer',createdAt:'2026-11-01T00:00:00Z',quantity:1,value:10,cancelled:false,statuses:['Booked'],deliveryPending:true,pendingAmount:10,paidAmount:0})),page,total:23,pageSize:10,asOf:'2026-11-29T00:00:00Z'}}}};export const formatMoney=String;`),'../../app/feedback':url(`import {useState} from '${import.meta.resolve('react')}';export const useFeedbackState=()=>useState('');`),'../../components/PendingAge':url('export const usePendingClock=()=>0;'),'../../utils/pendingAge':url("export const pendingAge=()=>({className:'',label:'1h'});"),'../../components/ui':url(`import {createElement as h} from '${import.meta.resolve('react')}';export const Panel=({children})=>h('section',null,children);export const MetricCard=({label,value})=>h('p',null,label+': '+value);export const DataTable=({headers,rows})=>h('table',null,h('caption',null,headers[0]),h('tbody',null,rows.map((r,i)=>h('tr',{key:i},r.map((c,j)=>h('td',{key:j},c))))));`)};
 replacements['../../app/operationsClient']=url('import * as shared from '+JSON.stringify(replacements['../../app/shared'])+';export const useOperationsClient=()=>shared;');
 for(const [name,value]of Object.entries(replacements))for(const q of ['"',"'"])code=code.replaceAll(`from ${q}${name}${q}`,`from "${value}"`);
 const {SalesStatusPage}=await import(url(code));const {createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));
 const click=async text=>act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent===text).click());
 try{
  await act(async()=>root.render(h(SalesStatusPage,{user:{username:'sm'},token:'test'})));
  assert.equal(globalThis.statusCalls[0].params.page,1);assert.equal(document.querySelectorAll('table')[1].querySelectorAll('tbody tr').length,10);assert.match(document.querySelector('.sales-performance-metrics').textContent,/23/);
  const firstSignal=globalThis.statusCalls[0].signal;await click('Next');assert.equal(firstSignal.aborted,true);assert.equal(globalThis.statusCalls.at(-1).params.page,2);assert.equal(document.querySelectorAll('table')[1].querySelector('td').textContent,'SO-11');assert.match(document.querySelector('.sales-performance-metrics').textContent,/23/);
  await click('Sales One (s1)');assert.equal(globalThis.statusCalls.at(-1).params.page,1);assert.equal(globalThis.statusCalls.at(-1).params.person,'1');
  await click('Cancelled');assert.equal(globalThis.statusCalls.at(-1).params.filter,'cancelled');assert.equal(globalThis.statusCalls.at(-1).params.page,1);
  const input=document.querySelector('input[type=search]');await act(async()=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value').set.call(input,'Customer');input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});await act(async()=>{await new Promise(r=>setTimeout(r,350));});assert.equal(globalThis.statusCalls.at(-1).params.search,'Customer');assert.equal(globalThis.statusCalls.at(-1).params.page,1);
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.statusCalls;}
});
