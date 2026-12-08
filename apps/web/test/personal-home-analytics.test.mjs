import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';import {JSDOM} from 'jsdom';import {act,createElement as h} from 'react';
const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
function compile(path,replacements={}){let code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;for(const name of ['react','react/jsx-runtime','@aapoorti-b2b/domain'])for(const quote of ['"',"'"])code=code.replaceAll(`from ${quote}${name}${quote}`,`from "${import.meta.resolve(name)}"`);for(const [name,target]of Object.entries(replacements))for(const quote of ['"',"'"])code=code.replaceAll(`from ${quote}${name}${quote}`,`from "${target}"`);return url(code);}
test('s1-s4 home analytics use only their own rows and hide team controls',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'});for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;const {createRoot}=await import('react-dom/client');
 const shared=url('export const api={get:async()=>({data:globalThis.analyticsFixture})};export const indiaDateKey=()=>"2026-11-29";export const formatMoney=value=>"INR "+value;');const ui=url(`import {createElement as h} from "${import.meta.resolve('react')}";export const Panel=({title,children})=>h('section',null,h('h2',null,title),children);export const DataTable=()=>null;`);const charts=url('export const SalesAnalyticsCharts=props=>JSON.stringify(props);');const {SalesAnalyticsPage}=await import(compile('../src/features/sales/SalesAnalyticsPage.tsx',{'../../app/feedback':compile('../src/app/feedback.ts'),'../../app/shared':shared,'../../app/operationsClient':url('import * as shared from '+JSON.stringify(shared)+';export const useOperationsClient=()=>shared;'),'../../components/ui':ui,'./SalesAnalyticsCharts':charts}));const root=createRoot(document.getElementById('root'));
 try{for(const id of [1,2,3,4]){const user={id,username:'s'+id,fullName:'Own salesperson',role:'Sales'};const own={id:'OWN-'+id,salesmanId:id,quantity:2,totalAmount:100,status:'Booked',createdAt:'2026-11-29T04:00:00Z'};const other={...own,id:'PRIVATE-OTHER',salesmanId:99,totalAmount:99999};globalThis.analyticsFixture={people:[user,{id:99,username:'private-other',fullName:'Other salesperson'}],current:[own,other],previous:[{...own,totalAmount:50},other],ranges:{currentStart:'2026-11-28T18:30:00Z',currentEnd:'2026-11-29T05:00:00Z',previousStart:'2026-11-27T18:30:00Z',previousEnd:'2026-11-28T05:00:00Z',live:true}};
 await act(async()=>root.render(h(SalesAnalyticsPage,{key:id,snapshot:{users:globalThis.analyticsFixture.people},user,token:'test-'+id,compact:true})));const text=document.body.textContent;assert.equal(document.querySelector('.sales-analytics-dark'),null,'staff analytics retains the original theme');assert.ok(text.includes('My sales analytics'));assert.ok(text.includes('INR 100'));assert.ok(text.includes('INR 50'));assert.ok(text.includes('OWN-'+id));for(const hidden of ['PRIVATE-OTHER','Other salesperson','99999','All salespeople'])assert.ok(!text.includes(hidden),hidden);assert.ok(document.querySelector('details.personal-analytics-details'));}
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.analyticsFixture;}
});


test('live sales refresh retains chart nodes, expanded detail and measure; failed polls retain figures',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost',pretendToBeVisual:true});for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let poll;dom.window.setInterval=callback=>{poll=callback;return 1;};dom.window.clearInterval=()=>{};
 const shared=url('export const api={get:()=>globalThis.analyticsRequest()};export const indiaDateKey=()=>"2026-12-08";export const formatMoney=value=>"INR "+value;');
 const ui=url(`import {createElement as h} from "${import.meta.resolve('react')}";export const Panel=({children})=>h('section',null,children);export const DataTable=()=>null;`);
 const {SalesAnalyticsPage}=await import(compile('../src/features/sales/SalesAnalyticsPage.tsx',{'../../app/feedback':compile('../src/app/feedback.ts'),'../../app/shared':shared,'../../app/operationsClient':url('import * as shared from '+JSON.stringify(shared)+';export const useOperationsClient=()=>shared;'),'../../components/ui':ui,'./SalesAnalyticsCharts':compile('../src/features/sales/SalesAnalyticsCharts.tsx',{'../../app/shared':shared})}));
 const user={id:1,username:'sm',fullName:'Manager',role:'Sales'},row={id:'SO-1',salesmanId:1,quantity:5,totalAmount:100,status:'Booked',createdAt:'2026-12-08T04:00:00Z'};
 const result=(value,status='Booked')=>({people:[user],current:[{...row,totalAmount:value,status}],previous:[],ranges:{currentStart:'2026-12-07T18:30:00Z',currentEnd:'2026-12-08T06:00:00Z',previousStart:'2026-12-06T18:30:00Z',previousEnd:'2026-12-07T06:00:00Z',live:true}});
 globalThis.analyticsRequest=async()=>({data:result(100)});const {createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));
 try{
  await act(async()=>root.render(h(SalesAnalyticsPage,{snapshot:{users:[user]},user,token:'live',compact:true})));
  const chart=document.querySelector('.sales-comparison-value'),details=document.querySelector('details');details.open=true;
  const quantity=[...document.querySelectorAll('.sales-chart-tabs button')].find(b=>b.textContent==='Quantity');await act(async()=>quantity.click());
  window.scrollY=350;
  let resolve;globalThis.analyticsRequest=()=>new Promise(r=>{resolve=r;});await act(async()=>poll());
  assert.equal(document.querySelector('.sales-comparison-value'),chart);assert.equal(chart.textContent,'INR 100');assert.ok(!document.body.textContent.includes('Loading both comparison periods'));
  await act(async()=>resolve({data:result(250,'Delivered')}));
  assert.equal(document.querySelector('.sales-comparison-value'),chart);assert.equal(chart.textContent,'INR 250');assert.equal(details.open,true);assert.equal(quantity.getAttribute('aria-pressed'),'true');assert.equal(window.scrollY,350);
  assert.ok(document.querySelector('[aria-label="Order status: Open 0, Delivered / Closed 1, Cancelled 0"]'));assert.equal(document.querySelector('.analytics-change').classList.contains('positive'),true);
  globalThis.analyticsRequest=async()=>{throw Error('offline');};await act(async()=>poll());assert.equal(document.querySelector('.sales-comparison-value'),chart);assert.equal(chart.textContent,'INR 250');assert.ok(document.body.textContent.includes('Showing the last loaded figures.'));
  let stale;globalThis.analyticsRequest=()=>new Promise(r=>{stale=r;});await act(async()=>poll());
  const week=[...document.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Week on week');let selected;globalThis.analyticsRequest=()=>new Promise(r=>{selected=r;});await act(async()=>week.click());
  assert.equal(document.querySelector('.sales-comparison-value'),null,'new filters do not label old data as the new period');
  await act(async()=>selected({data:result(400)}));await act(async()=>stale({data:result(999)}));assert.equal(document.querySelector('.sales-comparison-value').textContent,'INR 400');
 }finally{await act(async()=>root.unmount());dom.window.close();delete globalThis.analyticsRequest;}
});
