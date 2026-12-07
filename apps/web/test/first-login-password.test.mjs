import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {createElement,act} from 'react';
import {writeFile,unlink} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';

test('first login requires matching personal passwords and leaves the temporary credential out of storage',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost/'}),names=['window','document','HTMLElement','HTMLInputElement','Event'];const saved=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));for(const k of names)Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const calls=[],user={id:7,username:'amar',fullName:'AMAR SINGH BORILE',mustChangePassword:true};let completed=false;
 globalThis.__passwordApi={post:async(path,body)=>{calls.push({path,body});return {data:{user:{...user,mustChangePassword:false}}};}};
 const entry=fileURLToPath(new URL('../src/components/FirstLoginPassword.tsx',import.meta.url)),output=fileURLToPath(new URL(`.password-${process.pid}.mjs`,import.meta.url));let root;
 try{const bundle=await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',jsx:'automatic',external:['react','react-dom','react/jsx-runtime'],write:false,plugins:[{name:'api',setup(b){b.onResolve({filter:/\/app\/shared$/},()=>({path:'shared',namespace:'api'}));b.onLoad({filter:/.*/,namespace:'api'},()=>({contents:'export const api=globalThis.__passwordApi;'}));}}]});await writeFile(output,bundle.outputFiles[0].contents);const {FirstLoginPassword}=await import(pathToFileURL(output).href),{createRoot}=await import('react-dom/client');root=createRoot(document.getElementById('root'));await act(async()=>root.render(createElement(FirstLoginPassword,{user,token:'initial',onComplete:async u=>{assert.equal(u.mustChangePassword,false);completed=true;},onLogout:()=>{}})));
  const change=async(i,value)=>{const n=document.querySelectorAll('input')[i];await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,value);n.dispatchEvent(new Event('input',{bubbles:true}));});};const submit=async()=>await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  await change(0,'OwnPassword42');await change(1,'Different42');await submit();assert.equal(calls.length,0);assert.match(document.querySelector('[role=alert]').textContent,/do not match/);
  await change(1,'OwnPassword42');await submit();assert.equal(calls.length,1);assert.equal(calls[0].path,'/auth/password');assert.equal(calls[0].body.password,'OwnPassword42');assert.ok(completed);assert.ok(Array.from(document.querySelectorAll('input')).every(n=>n.value===''));assert.equal(dom.window.localStorage.length,0);
 }finally{if(root)await act(async()=>root.unmount());try{await unlink(output);}catch{}delete globalThis.__passwordApi;delete globalThis.IS_REACT_ACT_ENVIRONMENT;for(const k of names){if(saved[k])Object.defineProperty(globalThis,k,saved[k]);else delete globalThis[k];}dom.window.close();}
});
