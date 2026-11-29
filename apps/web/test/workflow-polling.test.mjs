import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
test('workflow cards share one deduplicated batch timer and skip hidden/offline views',async()=>{
 const dom=new JSDOM('',{url:'http://localhost'});globalThis.window=dom.window;globalThis.document=dom.window.document;
 const originalNow=Date.now;let now=originalNow(),tick,intervals=0;Date.now=()=>now;
 dom.window.setInterval=(fn,ms)=>{assert.equal(ms,30000);tick=fn;intervals++;return 1;};dom.window.clearInterval=()=>{};
 const code=ts.transpileModule(readFileSync(new URL('../src/app/workflowPolling.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const {subscribeWorkflowState}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const calls=[],received=[];let visible=true;
 const api={post:async(path,body)=>{calls.push({path,body});return {data:{states:body.keys.map(key=>({...key,channel:'App',version:1}))}};}};
 const stops=[];const add=(id,show=true)=>stops.push(subscribeWorkflowState(api,{kind:'warehouse-so',id},'test',{receive:s=>received.push(s.id),visible:()=>show&&visible}));
 const flush=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();};
 try{
  add('A');add('A');add('B');add('OFFSCREEN',false);await flush();
  assert.equal(intervals,1);assert.equal(calls.length,1);assert.equal(calls[0].path,'/workflow-channel/states');assert.deepEqual(calls[0].body.keys.map(k=>k.id),['A','B']);assert.deepEqual(received,['A','A','B']);
  add('A');await flush();assert.equal(calls.length,1,'remounts use the latest cached state');
  now+=30001;visible=false;tick();await flush();assert.equal(calls.length,1);
  visible=true;Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});tick();await flush();assert.equal(calls.length,1);
  Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});tick();await flush();assert.equal(calls.length,2);
  tick();await flush();assert.equal(calls.length,2,'renders/ticks cannot repeat a fresh lookup');
 }finally{stops.forEach(stop=>stop());Date.now=originalNow;dom.window.close();}
});
