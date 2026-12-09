import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h,Fragment} from 'react';
import {createRoot} from 'react-dom/client';
function compile(path,replacements={}){let code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;for(const name of ['react','react/jsx-runtime'])code=code.replaceAll(`from "${name}"`,`from "${import.meta.resolve(name)}"`).replaceAll(`from '${name}'`,`from "${import.meta.resolve(name)}"`);for(const [name,url]of Object.entries(replacements))code=code.replaceAll(`from "${name}"`,`from "${url}"`).replaceAll(`from '${name}'`,`from "${url}"`);return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');}
const pagination=compile('../src/components/PaginatedTable.tsx');
const {PaginatedTable}=await import(pagination);
const {DataTable,WorkspaceTabs,Panel,CollapsiblePanel,TwoCol,MetricCard}=await import(compile('../src/components/ui.tsx',{'./PaginatedTable':pagination,'./pendingUrgency':compile('../src/components/pendingUrgency.ts')}));

test('workspace tabs show one task, retain drafts and support keyboard navigation',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(document.getElementById('root'));
 try{
  await act(async()=>root.render(h(WorkspaceTabs,null,h(Panel,{key:'entry',title:'Entry',eyebrow:''},h('input',{'aria-label':'Draft',defaultValue:''})),h(CollapsiblePanel,{key:'history',title:'History',eyebrow:'',open:false,onToggle:()=>{}},'Previous receipts'))));
  const panels=()=>[...document.querySelectorAll('[role=tabpanel]')],tabs=()=>[...document.querySelectorAll('[role=tab]')];
  assert.equal(panels()[1].textContent,'','unopened tabs must not mount their data loaders');assert.equal(panels().filter(p=>!p.hidden).length,1);assert.equal(tabs()[0].getAttribute('aria-selected'),'true');
  document.querySelector('input').value='SO draft 42';await act(async()=>tabs()[1].click());
  assert.ok(panels()[0].hidden);assert.ok(!panels()[1].hidden);assert.match(panels()[1].textContent,/Previous receipts/);
  await act(async()=>tabs()[1].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})));
  assert.equal(document.activeElement,tabs()[0]);assert.equal(document.querySelector('input').value,'SO draft 42');
  await act(async()=>root.render(h(TwoCol,{left:h(Panel,{title:'Create',eyebrow:''},'Entry form'),right:h(Fragment,null,h(Panel,{title:'List',eyebrow:''},'Records'),h(Panel,{title:'History',eyebrow:''},'Old records'))})));
  assert.equal(tabs().length,3);assert.equal(panels().filter(p=>!p.hidden).length,1);
 }finally{await act(async()=>root.unmount());dom.window.close();}
});
test('tables paginate at ten, handle fragments, clamp after shrinking, and hide controls for ten rows',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(document.getElementById('root'));
 const render=(count)=>h(PaginatedTable,null,h('tbody',null,h(Fragment,null,Array.from({length:count},(_,i)=>h('tr',{key:i},h('td',null,'Row '+(i+1)))))));
 try{await act(async()=>root.render(render(23)));assert.equal(document.querySelectorAll('tbody tr').length,10);const next=()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Next');await act(async()=>next().click());assert.equal(document.querySelector('tbody td').textContent,'Row 11');await act(async()=>next().click());assert.equal(document.querySelectorAll('tbody tr').length,3);assert.equal(next().disabled,true);await act(async()=>root.render(render(11)));assert.equal(document.querySelectorAll('tbody tr').length,1);assert.equal(document.querySelector('tbody td').textContent,'Row 11');await act(async()=>root.render(render(10)));assert.equal(document.querySelectorAll('tbody tr').length,10);assert.equal(document.querySelector('nav'),null);
 }finally{await act(async()=>root.unmount());dom.window.close();}
});
test('shared table reaches all records and reset key returns filtered tables to page one',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot(document.getElementById('root'));
 try{await act(async()=>root.render(h(DataTable,{headers:['Order'],rows:Array.from({length:23},(_,i)=>['Order '+(i+1)])})));await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Last').click());assert.equal(document.querySelector('tbody td').textContent,'Order 21');assert.equal(document.querySelectorAll('tbody tr').length,3);
 const render=key=>h(PaginatedTable,{resetKey:key},h('tbody',null,Array.from({length:23},(_,i)=>h('tr',{key:i},h('td',null,'Row '+(i+1))))));await act(async()=>root.render(render('all')));await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Next').click());assert.equal(document.querySelector('tbody td').textContent,'Row 11');await act(async()=>root.render(render('filtered')));assert.equal(document.querySelector('tbody td').textContent,'Row 1');
 }finally{await act(async()=>root.unmount());dom.window.close();}
});

const {PaginatedList}=await import(compile('../src/components/PaginatedList.tsx'));
test('work queues show ten items per page and clamp after assigned work shrinks',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot(document.getElementById('root'));
 const render=count=>h(PaginatedList,{items:Array.from({length:count},(_,i)=>({id:String(i),name:'Job '+(i+1)})),getKey:i=>i.id,renderItem:i=>h('article',null,i.name)});
 try{await act(async()=>root.render(render(23)));assert.equal(document.querySelectorAll('article').length,10);const next=()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Next');await act(async()=>next().click());assert.equal(document.querySelector('article').textContent,'Job 11');await act(async()=>next().click());assert.equal(document.querySelectorAll('article').length,3);await act(async()=>root.render(render(4)));assert.equal(document.querySelectorAll('article').length,4);assert.equal(document.querySelector('nav'),null);}finally{await act(async()=>root.unmount());dom.window.close();}
});



test('card pagination renders only the visible page and resets when its filter changes',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot(document.getElementById('root'));let rendered=[];
 const render=key=>h(PaginatedList,{resetKey:key,searchable:false,items:Array.from({length:31},(_,i)=>({id:String(i)})),getKey:i=>i.id,renderItem:i=>{rendered.push(i.id);return h('article',null,'Job '+i.id);}});
 try{await act(async()=>root.render(render('all')));assert.equal(rendered.length,10);rendered=[];await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Next').click());assert.deepEqual(rendered,Array.from({length:10},(_,i)=>String(i+10)));rendered=[];await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Last').click());assert.deepEqual(rendered,['30']);await act(async()=>root.render(render('new-filter')));assert.equal(document.querySelector('article').textContent,'Job 0');}finally{await act(async()=>root.unmount());dom.window.close();}
});

test('pending Home cards change red to yellow to green as their queue clears',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot(document.getElementById('root'));try{for(const[count,color]of [[12,'red'],[6,'yellow'],[0,'green']]){await act(async()=>root.render(h(MetricCard,{label:'Pending sales',value:String(count),pendingCount:count})));assert.ok(document.querySelector('.metric-card').classList.contains('queue-'+color));assert.match(document.querySelector('.queue-urgency-label').textContent,new RegExp(count+' pending'));}await act(async()=>root.render(h(MetricCard,{label:'Available stock',value:'1000'})));assert.equal(document.querySelector('.queue-urgency-label'),null);}finally{await act(async()=>root.unmount());dom.window.close();for(const key of ['window','document','HTMLElement','Node','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
