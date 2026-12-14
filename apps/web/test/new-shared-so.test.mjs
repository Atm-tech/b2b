import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {writeFile,unlink} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createElement,act,useState} from 'react';
test('shared SO cart keeps the new SM quantity gate, recalculates totals and posts only New orders',async()=>{
 const output=fileURLToPath(new URL(`.shared-so-${process.pid}.mjs`,import.meta.url)),rootDir=fileURLToPath(new URL('../../../',import.meta.url));
 const result=await build({stdin:{contents:"export {api} from './apps/web/src/app/shared';export {StockV2Workspace} from './apps/web/src/features/stock-v2/StockV2Workspace';export {emptyGenesisB2bSnapshot} from '@aapoorti-b2b/domain';",resolveDir:rootDir,loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl'},write:false,plugins:[{name:'css',setup(b){b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));}}]});await writeFile(output,result.outputFiles[0].contents);
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'}),names=['window','document','HTMLElement','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','Event','CustomEvent','localStorage'];const saved=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));for(const k of names)Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;document.body.classList.add('bconnect-new-version');let confirms=0;window.confirm=()=>{confirms++;return false;};let root;
 try{const m=await import(pathToFileURL(output).href);const user={id:7,username:'sachin',fullName:'SACHIN SAHU',role:'Sales',roles:['Sales'],active:true,mobileNumber:'',warehouseIds:[],createdAt:''},collector={...user,id:8,username:'ravi',fullName:'RAVI MARKAM',role:'Out Delivery',roles:['Out Delivery','Collection Agent']};const shared=m.emptyGenesisB2bSnapshot();shared.users=[user,collector];shared.warehouses=[{id:'W',name:'Warehouse',city:'',address:'',type:'Warehouse',createdAt:''}];shared.counterparties=[{id:'P',name:'Customer',type:'Shop',gstNumber:'N/A',bankName:'',bankAccountNumber:'',ifscCode:'',mobileNumber:'',address:'',city:'',contactPerson:'',createdBy:'',createdAt:''}];
 const state={opening:{basis:'Physical',cutoff:'2026-12-08'},variants:[{id:'V',barcode:'0001',name:'Article',mrp:100,purchaseRate:60,sellingRate:80}],stock:[{variantId:'V',onHand:100,reserved:0,available:100}],orders:[],movements:[],bills:[],payments:[],ledger:[],stockRequests:[],shortages:[],audit:[]},calls=[];let revision=0;
 m.api.defaults.adapter=async config=>{const body=typeof config.data==='string'?JSON.parse(config.data):config.data;calls.push({url:config.url,method:config.method,body});let data;if(config.url==='/stock-v2/warehouses')data=[{id:'W',name:'Warehouse'}];else if(config.url==='/collection-desk/staff')data={staff:[collector]};else if(config.url==='/stock-v2/W/stock-request-cancel'){assert.equal(body.payload.requestId,'pending-butter');state.stockRequests=[];data={state:structuredClone(state),revision:++revision};}
 else if(config.url==='/stock-v2/W/stock-request'&&body.payload.resendRequestId){assert.equal(body.payload.resendRequestId,'pending-butter');state.stockRequests[0].urgentAt=new Date().toISOString();data={state:structuredClone(state),revision:++revision};}
 else if(config.url==='/stock-v2/W/stock-request'){const p=body.payload;state.stockRequests=state.stockRequests.map(r=>({...r,status:'Cancelled'}));state.stockRequests.push({...p,id:'REQ'+(state.stockRequests.length+1),shortageQuantity:p.requestedTotal-100,status:'Pending',createdBy:7});revision++;data={state:structuredClone(state),revision};}else if(config.url==='/stock-v2/W/order'){revision++;data={state:structuredClone(state),revision};}else if(config.url==='/stock-v2/W')data={state:structuredClone(state),revision};else throw Error('Unexpected cross-workspace request '+config.url);return {data,status:200,statusText:'OK',headers:{},config};};
 const initial={module:'Sales',action:'',values:{cartId:'CART',orderForm:JSON.stringify({warehouseId:'W',shopId:'P',billingType:'B2C',paymentMode:'Cash',cashTiming:'Later',deliveryMode:'Self Collection',note:''}),catalogDraft:JSON.stringify({flowStep:'catalog',cartOpen:true,cartStep:'cart',cartLines:[{productSku:'V',quantity:'100',rate:'80',cdTodRate:'80',cdAmount:'0',todAmount:'0',mrp:'100',previousRate:'60',taxableAmount:'8000',gstRate:'0',gstAmount:'0',taxMode:'Exclusive'}]})},lines:[],selected:[],importName:''};
 // Reproduce an in-stock cart line alongside an SM request with zero bookable stock.
 state.variants.push({...state.variants[0],id:'BUTTER',name:'GOOD DAY BUTTER COMBI',barcode:'002'});
 state.stock.push({variantId:'BUTTER',onHand:0,reserved:0,available:0});
 state.stockRequests.push({id:'pending-butter',cartId:'CART',variantId:'BUTTER',requestedTotal:10,status:'Pending',createdBy:7});
 const draft=JSON.parse(initial.values.catalogDraft);
 draft.cartLines.push({...draft.cartLines[0],productSku:'BUTTER',quantity:'0',taxableAmount:'0'});
 initial.values.catalogDraft=JSON.stringify(draft);
 function Harness(){const [editor,setEditor]=useState(initial);return createElement(m.StockV2Workspace,{user,token:'test',warehouse:'W',setWarehouse:()=>{},editor,setEditor,busyChanged:()=>{},sharedSnapshot:shared});}const {createRoot}=await import('react-dom/client');root=createRoot(document.getElementById('root'));await act(async()=>{root.render(createElement(Harness));await new Promise(r=>setTimeout(r,30));});
 const button=text=>[...document.querySelectorAll('button')].find(n=>n.textContent===text),click=async text=>{assert.ok(button(text),'Button '+text);await act(async()=>{button(text).click();await new Promise(r=>setTimeout(r,10));});};const change=async(label,value)=>{const n=[...document.querySelectorAll('label')].find(n=>n.textContent.startsWith(label))?.querySelector('input,select');assert.ok(n,'Field '+label);await act(async()=>{Object.getOwnPropertyDescriptor(n instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(n,value);n.dispatchEvent(new Event(n instanceof HTMLSelectElement?'change':'input',{bubbles:true}));});};const qty=()=>document.querySelector('.cart-product-line input[type=number]:not(.v2-stock-request input)');
 let feedback;
 window.addEventListener('aapoorti:feedback',event=>{feedback=event.detail;});
 await click('Proceed');
 assert.match(feedback.message,/GOOD DAY BUTTER COMBI.*SM approval pending for 10 units/);
 assert.equal(feedback.target.dataset.productSku,'BUTTER');
 assert.equal(document.querySelector('[data-product-sku="V"] input[aria-invalid=true]'),null);
 assert.equal(document.querySelectorAll('.cart-line-issue').length,1);
 assert.equal(calls.some(c=>c.url.endsWith('/order')),false);
 await click('Resend SM Request');
 assert.equal(state.stockRequests.length,1);
 assert.match(document.body.textContent,/Urgent/);
 await click('Continue without this product');
 assert.equal(state.stockRequests.length,0);
 assert.equal(document.querySelectorAll('.cart-product-line').length,1);
 assert.equal(qty().value,'100');
 await click('Refresh');
 assert.ok(document.querySelector('.cart-overlay[data-workspace=new]'),'The shared cart is visible in New');assert.equal(button('Request extra quantity from SM'),undefined);
 await change('Wanted quantity','99');assert.equal(button('Request extra quantity from SM'),undefined);
 await change('Wanted quantity','101');assert.ok(button('Request extra quantity from SM'));
 await change('Wanted quantity','100');assert.equal(button('Request extra quantity from SM'),undefined);
 await change('Wanted quantity','1000');await click('Request extra quantity from SM');assert.equal(qty().value,'100');assert.equal(state.stockRequests[0].shortageQuantity,900);assert.equal(calls.filter(c=>c.url==='/stock-v2/W/order').length,0);
 state.stockRequests=state.stockRequests.map(r=>({...r,status:'Rejected'}));await click('Refresh');assert.equal(qty().value,'100');assert.match(document.body.textContent,/SM Rejected/);
 await click('Request extra quantity from SM');state.stockRequests=state.stockRequests.map((r,i)=>({...r,status:i===1?'Approved':'Cancelled'}));await click('Refresh');assert.equal(qty().value,'1000');assert.ok(document.body.textContent.includes('80000.00'),'Cart totals follow the approved quantity');
 assert.equal(button('Request extra quantity from SM'),undefined);
 await click('Proceed');await act(async()=>document.querySelector('.checkout-modal-sheet .cart-head button').click());assert.equal(qty().value,'1000');
 await click('Proceed');await click('Continue');await change('Tag payment collection person','ravi');await click('Continue and finalize');const order=calls.find(c=>c.url==='/stock-v2/W/order');assert.ok(order,'Checkout posts a New order');assert.equal(order.body.payload.lines[0].quantity,1000);assert.equal(order.body.payload.lines[0].stockRequestId,'REQ2');assert.equal(order.body.payload.lines[0].cartLineId,'V');assert.equal(order.body.payload.cartId,'CART');assert.equal(order.body.payload.details.partyId,'P');assert.equal(confirms,0,'New approval never falls back to the Old probationary-sale override');assert.equal(calls.some(c=>c.url==='/sales-orders/cart'||c.url==='/sales-controls/requests'||c.url==='/workflow-channel/resolve'),false);
 }finally{if(root)await act(async()=>root.unmount());dom.window.close();for(const k of names){if(saved[k])Object.defineProperty(globalThis,k,saved[k]);else delete globalThis[k];}delete globalThis.IS_REACT_ACT_ENVIRONMENT;await unlink(output);}
});
