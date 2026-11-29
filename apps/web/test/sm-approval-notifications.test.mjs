import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('SM sees an all-screen approval badge, paginated requests and deduplicated alerts with exact review targets',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'});for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tick;dom.window.setInterval=(fn,ms)=>{assert.equal(ms,30000);tick=fn;return 1;};dom.window.clearInterval=()=>{};
 globalThis.approvalAlerts=[];globalThis.approvalLatest='2026-11-29T12:00:00Z';
 let code=ts.transpileModule(readFileSync(new URL('../src/features/sales/SMApprovalNotifications.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace(/import ['"]\.\/sm-approvals.css['"];?/,'');
 const replacements={react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'../../app/shared':url(`export const formatDateTimeIst=String;export const api={interceptors:{response:{use:()=>1,eject:()=>{}}},get:async(path,{params})=>({data:{total:11,latest:globalThis.approvalLatest,counts:{Amendment:11},page:params.page,pageSize:10,items:Array.from({length:params.page===1?10:1},(_,i)=>({id:'REQUEST-'+((params.page-1)*10+i),type:'Amendment',reference:'SO-644',requester:'s1',reason:'Change quantity',created_at:'2026-11-29'}))}})};`),'../../app/feedback':url('export const notify=text=>globalThis.approvalAlerts.push(text);')};
 for(const [key,value]of Object.entries(replacements))for(const quote of ['"',"'"])code=code.replaceAll(`from ${quote}${key}${quote}`,`from "${value}"`);
 const {SMApprovalNotifications}=await import(url(code)),{createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));let opened;const desktop=[];
 try{
  await act(async()=>root.render(h(SMApprovalNotifications,{token:'sm',userId:1,onOpen:item=>opened=item,onAlert:text=>desktop.push(text)})));
  assert.match(document.querySelector('button').textContent,/11/);assert.equal(globalThis.approvalAlerts.length,1);assert.equal(desktop.length,1);
  await act(async()=>document.querySelector('button').click());assert.equal(document.querySelectorAll('article').length,10);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Next').click());assert.equal(document.querySelectorAll('article').length,1);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Review request').click());assert.equal(opened.id,'REQUEST-10');assert.equal(opened.type,'Amendment');assert.equal(document.querySelector('.sm-approval-inbox'),null);
  await act(async()=>tick());assert.equal(globalThis.approvalAlerts.length,1,'same pending work must not repeat its toast');
  globalThis.approvalLatest='2026-11-29T13:00:00Z';await act(async()=>tick());assert.equal(globalThis.approvalAlerts.length,2);
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.approvalAlerts;delete globalThis.approvalLatest;}
});
