import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
let code=ts.transpileModule(readFileSync(new URL('../src/components/CopyOrderReference.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
for(const name of ['react','react/jsx-runtime'])for(const q of ['"',"'"])code=code.replaceAll(`from ${q}${name}${q}`,`from "${import.meta.resolve(name)}"`);
for(const [name,body]of Object.entries({'../app/shared':'export const copyTextToClipboard=async value=>{globalThis.orderCopies.push(value);};','../app/feedback':'export const notify=()=>{};'}))for(const q of ['"',"'"])code=code.replaceAll(`from ${q}${name}${q}`,`from "${url(body)}"`);
const {CopyOrderReference}=await import(url(code));
test('copy button and long press copy the exact reference without opening the parent; scroll cancels',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.orderCopies=[];let opened=0;
 const {createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));
 const pointer=(target,type,x=0)=>target.dispatchEvent(new dom.window.MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:0}));
 try{
  await act(async()=>root.render(h('div',{onClick:()=>opened++},h(CopyOrderReference,{value:'PO-1234'}))));
  await act(async()=>document.querySelector('button').click());assert.deepEqual(orderCopies,['PO-1234']);assert.equal(opened,0);
  const number=document.querySelector('.copy-order-number');await act(async()=>{pointer(number,'pointerdown');await new Promise(r=>setTimeout(r,600));pointer(number,'pointerup');number.click();});assert.deepEqual(orderCopies,['PO-1234','PO-1234']);assert.equal(opened,0);
  await act(async()=>{pointer(number,'pointerdown');pointer(number,'pointermove',30);await new Promise(r=>setTimeout(r,600));pointer(number,'pointerup');});assert.equal(orderCopies.length,2);
  await act(async()=>{pointer(number,'pointerdown');pointer(number,'pointercancel');await new Promise(r=>setTimeout(r,600));});assert.equal(orderCopies.length,2);
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.orderCopies;}
});
