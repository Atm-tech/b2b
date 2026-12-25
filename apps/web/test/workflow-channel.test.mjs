import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {test} from 'node:test';import ts from 'typescript';import {JSDOM} from 'jsdom';import {act,createElement as h} from 'react';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('authenticated password creation bypasses workspace checks while business mutations still resolve channels',async()=>{
 const {default:axios}=await import('axios');
 const {installWorkflowChannels}=await import(compile('../src/app/workflowChannel.ts'));
 const calls=[];
 const api=axios.create({adapter:async config=>{
  calls.push(config.url);
  if(config.url==='/workflow-channel/resolve'&&JSON.parse(config.data).path.startsWith('/auth/'))throw Error('Create your own password before opening the workspace.');
  return {data:config.url==='/workflow-channel/resolve'?{keys:[]}:{user:{mustChangePassword:false}},status:200,statusText:'OK',headers:{},config};
 }});
 installWorkflowChannels(api);
 const auth={headers:{authorization:'Bearer initial'}};
 const response=await api.post('/auth/password',{password:'OwnPassword42'},auth);
 assert.equal(response.data.user.mustChangePassword,false);
 await api.post('/auth/logout',{},auth);
 assert.deepEqual(calls,['/auth/password','/auth/logout']);
 await api.post('/sales-orders',{},auth);
 assert.deepEqual(calls.slice(2),['/workflow-channel/resolve','/sales-orders']);
});
test('Genesis operators start and save DCOs without calling the restricted sales workflow API',async()=>{
 const {default:axios}=await import('axios');
 const {installWorkflowChannels}=await import(compile('../src/app/workflowChannel.ts'));
 const calls=[];
 const api=axios.create({adapter:async config=>{
  calls.push(config.url);
  assert.equal(config.headers.get('authorization'),'Bearer operator');
  return {data:{keys:[]},status:200,statusText:'OK',headers:{},config};
 }});
 installWorkflowChannels(api);
 const paths=['/genesis-backup/drafts','/genesis-backup/dcos','/genesis-backup/nm/drafts'];
 const auth={headers:{authorization:'Bearer operator'}};
 for(const path of paths)await api.post(path,{},auth);
 assert.deepEqual(calls,paths);
 await api.post('/genesis-backup-other',{},auth);
 assert.deepEqual(calls.slice(-2),['/workflow-channel/resolve','/genesis-backup-other']);
});
function compile(path,replacements={}){let s=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;for(const name of ['react','react-dom','react/jsx-runtime'])for(const quote of ['"',"'"])s=s.replaceAll(`from ${quote}${name}${quote}`,`from "${import.meta.resolve(name)}"`);for(const [name,value]of Object.entries(replacements))for(const quote of ['"',"'"])s=s.replaceAll(`from ${quote}${name}${quote}`,`from "${value}"`);return url(s);}
test('work item blocks App controls while WhatsApp owns it and resets only after a versioned takeover',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'});for(const k of ['window','document','HTMLElement','Node'])globalThis[k]=dom.window[k];globalThis.IS_REACT_ACT_ENVIRONMENT=true;let timer;const originalNow=Date.now;let now=originalNow();Date.now=()=>now;dom.window.setInterval=fn=>{timer=()=>{now+=30001;fn();};return 1;};dom.window.clearInterval=()=>{};window.localStorage.setItem('token','test');
 globalThis.channelState={kind:'warehouse-so',id:'SO1',channel:'WhatsApp',version:4,whatsappUrl:'https://wa.me/?text=SO1'};globalThis.channelCalls=[];let resets=0;window.addEventListener('workflow-channel-reset',()=>resets++);
 const shared=url(`export const TOKEN_KEY='token';export const api={post:async(path,body)=>{globalThis.channelCalls.push({path,body});if(path.endsWith('takeover'))globalThis.channelState={...globalThis.channelState,channel:body.channel,version:globalThis.channelState.version+1};return {data:path.endsWith('/states')?{states:body.keys.map(()=>({...globalThis.channelState}))}:{...globalThis.channelState}}}};`);
 const control=compile('../src/app/workflowChannel.ts');const {WorkflowItem}=await import(compile('../src/components/WorkflowItem.tsx',{'./WorkPage':compile('../src/components/WorkPage.tsx'),'./BillActionScope':compile('../src/components/BillActionScope.tsx'),'../app/shared':shared,'../app/operationsClient':url('import * as shared from '+JSON.stringify(shared)+';export const useOperationsClient=()=>shared;'),'../app/workflowPolling':compile('../src/app/workflowPolling.ts'),'../app/workflowChannel':control,'../app/feedback':url('export const notify=()=>{};')}));
 const {createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));try{await act(async()=>root.render(h(WorkflowItem,{kind:'warehouse-so',id:'SO1'},h('input',{'aria-label':'Physical quantity',defaultValue:'2'}))));assert.equal(document.querySelector('input[aria-label]'),null);const buttons=()=>[...document.querySelectorAll('button')];assert.equal(buttons().find(b=>b.textContent==='Open in App').disabled,true);assert.ok(document.body.textContent.includes('Open in WhatsApp'));
 const reason=document.querySelector('input');await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(reason,'Continue at warehouse desk');reason.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});await act(async()=>buttons().find(b=>b.textContent==='Reset & take over').click());assert.equal(channelCalls.find(c=>c.path.endsWith('takeover')).body.version,4);assert.equal(document.querySelector('input[aria-label]').value,'2');assert.equal(resets,1);
 globalThis.channelState={...channelState,channel:'WhatsApp',version:6};await act(async()=>{timer();await Promise.resolve();});assert.equal(document.querySelector('input[aria-label]'),null);assert.equal(resets,2);
 globalThis.channelState={...channelState,channel:'App',version:7};await act(async()=>{timer();await Promise.resolve();});assert.ok(document.querySelector('input[aria-label]'));
 await act(async()=>root.render(null));await act(async()=>root.render(h(WorkflowItem,{kind:'warehouse-so',id:'SO1'},h('input',{'aria-label':'Physical quantity',defaultValue:'2'}))));assert.ok(document.querySelector('input[aria-label]'),'saved App channel must reopen after remount');
 let openedUrl='';dom.window.open=()=>({opener:null,location:{replace:value=>openedUrl=value},close:()=>{}});
 await act(async()=>document.querySelector('a').dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,cancelable:true})));
 const switchCall=channelCalls.filter(c=>c.path.endsWith('takeover')).at(-1);assert.equal(switchCall.body.channel,'WhatsApp');assert.equal(switchCall.body.version,7);assert.match(switchCall.body.reason,/Open in WhatsApp/);assert.equal(openedUrl,'https://wa.me/?text=SO1');assert.equal(document.querySelector('input[aria-label]'),null);
 }finally{await act(async()=>root.unmount());dom.window.close();Date.now=originalNow;delete globalThis.channelState;delete globalThis.channelCalls;}
});

