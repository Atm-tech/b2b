import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
function compile(path,replacements={}){
 let code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace(/import ['"]\.\/terminal-login.css['"];?/,'');
 for(const [key,value]of Object.entries({react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),...replacements}))for(const q of ['"',"'"])code=code.replaceAll(`from ${q}${key}${q}`,`from "${value}"`);
 return url(code);
}
test('terminal conflict requires a deliberate choice and names the existing device',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'});for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const {TerminalLoginDialog}=await import(compile('../src/components/TerminalLoginDialog.tsx')),{createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));let there=0,here=0;
 const props={conflict:{sessionId:'session',terminalLabel:'Warehouse PC / Chrome',lastSeenAt:'2026-11-29T12:00:00Z'},busy:false,onContinueThere:()=>there++,onUseHere:()=>here++};
 try{await act(async()=>root.render(h(TerminalLoginDialog,props)));assert.match(document.body.textContent,/Warehouse PC/);assert.equal(here,0);assert.equal(there,0);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Continue there').click());assert.equal(there,1);assert.equal(here,0);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Use here').click());assert.equal(here,1);
  await act(async()=>root.render(h(TerminalLoginDialog,{...props,busy:true})));assert.ok([...document.querySelectorAll('button')].every(b=>b.disabled));
  await act(async()=>root.render(h(TerminalLoginDialog,{...props,takenOver:true})));assert.match(document.querySelector('h2').textContent,/Signed out/);assert.match(document.body.textContent,/password/);
 }finally{await act(async()=>root.unmount());dom.window.close();}
});
test('session checks do not log out on network failures, but detect takeover once and fence old-token API errors',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'});for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tick,errorHandler;dom.window.setInterval=(fn,ms)=>{assert.equal(ms,30000);tick=fn;return 1;};dom.window.clearInterval=()=>{};
 globalThis.terminalMode='active';globalThis.terminalChecks=0;
 const axios=url(`export default {create:()=>({get:async()=>{globalThis.terminalChecks++;if(globalThis.terminalMode==='network')throw Error('offline');if(globalThis.terminalMode==='moved')throw {response:{status:401,data:{code:'SESSION_TAKEN_OVER',terminalLabel:'Delivery phone'}}};return {data:{active:true}};}})};`);
 const {useTerminalSession,browserTerminal}=await import(compile('../src/app/terminalSession.ts',{axios}));
 const one=browserTerminal(),two=browserTerminal();assert.equal(one.terminalId,two.terminalId);assert.ok(one.terminalLabel.includes(one.terminalId.slice(0,6).toUpperCase()));
 const api={defaults:{baseURL:'http://localhost'},interceptors:{response:{use:(_ok,fail)=>{errorHandler=fail;return 1;},eject:()=>{}}}},moved=[];
 function Harness(){useTerminalSession(api,'OLD',label=>moved.push(label));return null;}
 const {createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));
 try{await act(async()=>root.render(h(Harness)));assert.equal(globalThis.terminalChecks,1);
  globalThis.terminalMode='network';await act(async()=>tick());assert.deepEqual(moved,[]);
  globalThis.terminalMode='moved';await act(async()=>{await assert.rejects(errorHandler({response:{status:401},config:{headers:{authorization:'Bearer OLD'}}}));});assert.deepEqual(moved,['Delivery phone']);
  await act(async()=>tick());assert.equal(moved.length,1);
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.terminalMode;delete globalThis.terminalChecks;}
});
