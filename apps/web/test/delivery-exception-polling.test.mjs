import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('collapsed delivery reports make no requests; opening polls at thirty seconds without overlap',async()=>{
 const dom=new JSDOM('<details id="reports"><summary>Reports</summary><div id="root"></div></details>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const originalNow=Date.now;let now=originalNow(),tick;Date.now=()=>now;dom.window.setInterval=(fn,delay)=>{assert.equal(delay,30000);tick=()=>{now+=30001;fn();};return 1;};dom.window.clearInterval=()=>{};
 globalThis.exceptionReads=0;globalThis.exceptionResolve=null;
 let code=ts.transpileModule(readFileSync(new URL('../src/features/operations/DeliveryExceptionRegister.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const replacements={react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),axios:import.meta.resolve('axios'),'../../components/PaginatedList':url(`import {useState} from '${import.meta.resolve('react')}';export const PaginatedList=()=>null;export const useQueueDraft=(key,initial)=>useState(initial);`),'../../components/WorkflowItem':url('export const WorkflowItem=()=>null;'),'../../components/PaginatedTable':url('export const PaginatedTable=()=>null;'),'../../app/shared':url(`export const formatDateTimeIst=String;export const api={get:()=>{globalThis.exceptionReads++;return new Promise(resolve=>globalThis.exceptionResolve=()=>resolve({data:{cases:[]}}));}};`),'../../app/feedback':url(`import {useState} from '${import.meta.resolve('react')}';export const useFeedbackState=()=>useState('');`),'../../components/ui':url(`import {createElement as h} from '${import.meta.resolve('react')}';export const Panel=({children})=>h('section',null,children);`)};
 for(const [key,value]of Object.entries(replacements))for(const quote of ['"',"'"])code=code.replaceAll(`from ${quote}${key}${quote}`,`from "${value}"`);
 const {DeliveryExceptionRegister}=await import(url(code)),{createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));
 try{
  await act(async()=>root.render(h(DeliveryExceptionRegister,{snapshot:{deliveryTasks:[]},sessionToken:'test',currentUser:{role:'Out Delivery',roles:['Out Delivery'],username:'driver'}})));
  await act(async()=>tick());assert.equal(globalThis.exceptionReads,0);
  await act(async()=>{const details=document.getElementById('reports');details.open=true;details.dispatchEvent(new dom.window.Event('toggle'));});assert.equal(globalThis.exceptionReads,1);
  await act(async()=>tick());assert.equal(globalThis.exceptionReads,1,'slow requests must never overlap');
  await act(async()=>globalThis.exceptionResolve());await act(async()=>tick());assert.equal(globalThis.exceptionReads,2);
  await act(async()=>globalThis.exceptionResolve());
  await act(async()=>{document.getElementById('reports').open=false;tick();});assert.equal(globalThis.exceptionReads,2);
 }finally{await act(async()=>root.unmount());Date.now=originalNow;dom.window.close();delete globalThis.exceptionReads;delete globalThis.exceptionResolve;}
});
