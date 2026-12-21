import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {applyStockV2,emptyStockV2,stockOnHand,reservedStock,orderLedger,type StockV2} from '../src/stock-v2.js';
import {createStockV2Router} from '../src/stock-v2-routes.js';
const post=(s:StockV2,action:string,payload:any)=>applyStockV2(s,action,payload,7);
function fixture(q=20){let s=post(emptyStockV2(),'variant',{barcode:'000123',mrp:100,name:'Test article',purchaseRate:60,sellingRate:80});return post(s,'opening',{cutoff:'2026-12-07T09:00:00+05:30',basis:'Physical',lines:[{variantId:s.variants[0].id,quantity:q}]});}
function order(s:StockV2,side='Sales',q=10){return post(s,'order',{side,party:'Test party',lines:[{variantId:s.variants[0].id,quantity:q,rate:100,gstRate:5}]});}
test('same barcode has distinct MRP stock; opening basis excludes unbilled dispatch exactly once',()=>{
 let s=post(emptyStockV2(),'variant',{barcode:'000123',mrp:100,name:'A',purchaseRate:60,sellingRate:80});s=post(s,'variant',{barcode:'000123',mrp:110,name:'A',purchaseRate:65,sellingRate:90});assert.equal(s.variants.length,2);assert.throws(()=>post(s,'variant',{barcode:'000123',mrp:'100.00',name:'A',purchaseRate:0,sellingRate:0}),/already exists/);
 s=post(s,'opening',{cutoff:'2026-12-07T09:00+05:30',basis:'ERP before unbilled dispatch',lines:[{variantId:s.variants[0].id,quantity:20,unbilledQuantity:3},{variantId:s.variants[1].id,quantity:5}]});assert.equal(stockOnHand(s,s.variants[0].id),17);assert.equal(stockOnHand(s,s.variants[1].id),5);assert.equal(s.variants[0].barcode,'000123');assert.throws(()=>post(s,'opening',{}),/only be posted once/);
});
test('partial dispatch, split bills, GST and advance settle without double stock deduction',()=>{
 let s=order(fixture());const o=s.orders[0],l=o.lines[0],vid=l.variantId;
 s=post(s,'payment',{orderId:o.id,kind:'Payment',amount:1050,reference:'PAY1'});
 s=post(s,'dispatch',{orderId:o.id,reference:'D1',lines:[{lineId:l.id,quantity:8}]});assert.equal(stockOnHand(s,vid),12);assert.equal(reservedStock(s,vid),2);
 const first=s.movements.find(m=>m.kind==='Dispatch')!;s=post(s,'bill',{orderId:o.id,reference:'B1',movementIds:[first.id]});assert.equal(stockOnHand(s,vid),12);assert.deepEqual(orderLedger(s,s.orders[0]),{billed:840,credits:0,paid:1050,due:0,advance:210});
 s=post(s,'dispatch',{orderId:o.id,reference:'D2',lines:[{lineId:l.id,quantity:2}]});s=post(s,'bill',{orderId:o.id,reference:'B2',movementIds:[s.movements.at(-1)!.id]});assert.equal(stockOnHand(s,vid),10);assert.equal(orderLedger(s,s.orders[0]).advance,0);assert.equal(s.bills.length,2);
 assert.throws(()=>post(s,'bill',{orderId:o.id,reference:'B3',movementIds:[first.id]}),/already billed/);
 assert.throws(()=>post(s,'dispatch',{orderId:o.id,reference:'D3',lines:[{lineId:l.id,quantity:1}]}),/pending/);
});
test('negative sales and aggregate duplicate-line overselling are blocked; cancellation releases reservation',()=>{
 let s=order(fixture(10));assert.throws(()=>order(s,'Sales',1),/Insufficient/);const o=s.orders[0];s=post(s,'cancel',{orderId:o.id,lineId:o.lines[0].id,quantity:4});assert.equal(reservedStock(s,o.lines[0].variantId),6);s=order(s,'Sales',4);assert.equal(s.orders.length,2);
 const base=fixture(10);assert.throws(()=>post(base,'order',{side:'Sales',party:'P',lines:[{variantId:base.variants[0].id,quantity:6,rate:1},{variantId:base.variants[0].id,quantity:6,rate:1}]}),/Insufficient/);assert.equal(base.orders.length,0);
});
test('PO does not add stock; ERP actual receipt can change MRP and rate with pending balance preserved',()=>{
 let s=order(fixture(0),'Purchase',100);const o=s.orders[0],l=o.lines[0];assert.equal(stockOnHand(s,l.variantId),0);
 s=post(s,'receipt',{orderId:o.id,reference:'ERP1',supplierInvoice:true,invoiceReference:'SUP1',lines:[{lineId:l.id,quantity:90,rate:72,mrp:110}]});assert.equal(s.variants.length,2);assert.equal(stockOnHand(s,l.variantId),0);assert.equal(stockOnHand(s,s.variants[1].id),90);assert.equal(s.orders[0].lines[0].rate,100);assert.equal(s.orders[0].lines[0].quantity-s.orders[0].lines[0].fulfilled,10);assert.equal(s.bills[0].amount,6804);
 assert.throws(()=>post(s,'receipt',{orderId:o.id,reference:'ERP1',lines:[{lineId:l.id,quantity:10,rate:72}]}),/already been posted/);
 const old=structuredClone(s);assert.throws(()=>post(s,'receipt',{orderId:o.id,reference:'ERP2',lines:[{lineId:l.id,quantity:5,rate:72},{lineId:'missing',quantity:1,rate:1}]}),/Unknown/);assert.deepEqual(s,old);
});
test('returns create credits; refunds are bounded and stock remains correct',()=>{
 let s=order(fixture(10));const o=s.orders[0];s=post(s,'dispatch',{orderId:o.id,reference:'D',lines:[{lineId:o.lines[0].id,quantity:10}]});const movement=s.movements.at(-1)!;s=post(s,'bill',{orderId:o.id,reference:'B',movementIds:[movement.id]});s=post(s,'payment',{orderId:o.id,kind:'Payment',amount:1050,reference:'P'});s=post(s,'return',{movementId:movement.id,quantity:2});assert.equal(stockOnHand(s,o.lines[0].variantId),2);assert.equal(orderLedger(s,s.orders[0]).advance,210);
 assert.throws(()=>post(s,'payment',{orderId:o.id,kind:'Refund',amount:211,reference:'R'}),/exceeds/);s=post(s,'payment',{orderId:o.id,kind:'Refund',amount:210,reference:'R'});assert.equal(orderLedger(s,s.orders[0]).advance,0);assert.throws(()=>post(s,'return',{movementId:movement.id,quantity:9}),/exceeds/);
});
test('post-dispatch shortage needs verification, creates a credit, and never adds phantom stock',()=>{
 let s=order(fixture(10));const o=s.orders[0];s=post(s,'dispatch',{orderId:o.id,reference:'SHORT-D',lines:[{lineId:o.lines[0].id,quantity:10}]});const m=s.movements.at(-1)!;
 s=post(s,'shortage',{movementId:m.id,quantity:2,reason:'Customer received eight'});assert.equal(orderLedger(s,s.orders[0]).credits,0);assert.equal(stockOnHand(s,m.variantId),0);
 s=post(s,'shortage',{claimId:s.shortages[0].id,decision:'Approved',note:'Warehouse and customer verified'});assert.equal(orderLedger(s,s.orders[0]).credits,0,'credit waits for original bill');
 s=post(s,'bill',{orderId:o.id,reference:'SHORT-B',movementIds:[m.id]});assert.equal(orderLedger(s,s.orders[0]).credits,210);assert.equal(orderLedger(s,s.orders[0]).due,840);assert.equal(stockOnHand(s,m.variantId),0);
 assert.throws(()=>post(s,'return',{movementId:m.id,quantity:9}),/exceeds/);assert.throws(()=>post(s,'shortage',{movementId:m.id,quantity:9,reason:'Duplicate claim'}),/exceed/);assert.throws(()=>post(s,'shortage',{claimId:s.shortages[0].id,decision:'Approved',note:'Again'}),/unresolved/);
});
test('bulk catalog import preserves identifiers and rejects the whole batch on duplicate variants',()=>{
 const row={barcode:'00000123',name:'Bulk article',mrp:100,purchaseRate:70,sellingRate:90};const base=emptyStockV2();const s=post(base,'catalog-import',{reference:'C1',lines:[row,{...row,mrp:110}]});assert.equal(s.variants.length,2);assert.equal(s.variants[0].barcode,'00000123');assert.throws(()=>post(base,'catalog-import',{reference:'C2',lines:[row,row]}),/already exists/);assert.equal(base.variants.length,0);assert.throws(()=>post(s,'catalog-import',{reference:'C1',lines:[{...row,mrp:120}]}),/already been posted/);
});
test('submitted staff payments change balances only after Accounts verification',()=>{
 let s=order(fixture());const o=s.orders[0];s=post(s,'payment',{orderId:o.id,kind:'Payment',amount:100,reference:'STAFF',status:'Submitted'});assert.equal(orderLedger(s,s.orders[0]).paid,0);
 s=post(s,'payment-review',{paymentId:s.payments[0].id,status:'Verified',reviewNote:'Bank entry matched'});assert.equal(orderLedger(s,s.orders[0]).paid,100);assert.throws(()=>post(s,'payment-review',{paymentId:s.payments[0].id,status:'Rejected',reviewNote:'Again'}),/submitted/);
});
test('100 in stock and 1000 wanted creates exactly a 900-unit request; only approval enables the full order',()=>{
 let s=fixture(100),variantId=s.variants[0].id;const request={cartId:'C1',cartLineId:'CL1',variantId,requestedTotal:1000};s=post(s,'stock-request',request);const r=s.stockRequests[0];assert.equal(r.availableAtRequest,100);assert.equal(r.shortageQuantity,900);assert.equal(stockOnHand(s,variantId),100);assert.equal(reservedStock(s,variantId),0);
 assert.throws(()=>post(s,'order',{side:'Sales',party:'P',cartId:'C1',lines:[{variantId,quantity:1000,rate:10}]}),/Insufficient/);
 s=applyStockV2(s,'stock-request-decision',{requestId:r.id,decision:'Approved',note:'Purchase the additional 900'},99);
 const body={side:'Sales',party:'P',cartId:'C1',lines:[{variantId,cartLineId:'CL1',stockRequestId:r.id,quantity:1000,rate:10}]};
 assert.throws(()=>applyStockV2(s,'order',body,8),/does not match/);assert.throws(()=>post(s,'order',{...body,cartId:'other'}),/does not match/);
 s=post(s,'order',body);assert.equal(s.orders[0].lines[0].quantity,1000);assert.equal(s.stockRequests[0].status,'Used');assert.equal(stockOnHand(s,variantId),100);assert.equal(reservedStock(s,variantId),1000);assert.throws(()=>post(s,'order',body),/already used/);
 assert.throws(()=>post(s,'dispatch',{orderId:s.orders[0].id,reference:'Too much',lines:[{lineId:s.orders[0].lines[0].id,quantity:1000}]}),/physical stock/);
});
test('declined requests never grant extra quantity; normal stocked cart can still be submitted',()=>{
 let s=fixture(100),variantId=s.variants[0].id;s=post(s,'stock-request',{cartId:'C2',cartLineId:'CL2',variantId,requestedTotal:1000});s=applyStockV2(s,'stock-request-decision',{requestId:s.stockRequests[0].id,decision:'Rejected',note:'Supplier unavailable'},99);
 assert.throws(()=>order(s,'Sales',1000),/Insufficient/);s=post(s,'order',{side:'Sales',party:'P',cartId:'C2',lines:[{variantId,quantity:100,rate:10}]});assert.equal(s.orders[0].lines[0].quantity,100);assert.equal(stockOnHand(s,variantId),100);assert.equal(s.stockRequests[0].status,'Rejected');
});
test('pending and discarded requests do not reserve stock or grant a reusable override',()=>{
 let s=fixture(100),variantId=s.variants[0].id;const payload={cartId:'C3',cartLineId:'CL3',variantId,requestedTotal:1000};s=post(s,'stock-request',payload);s=post(s,'stock-request',payload);assert.equal(s.stockRequests.length,1);assert.equal(reservedStock(s,variantId),0);
 s=post(s,'order',{side:'Sales',party:'P',cartId:'C3',lines:[{variantId,quantity:100,rate:1}]});assert.equal(s.stockRequests[0].status,'Cancelled');assert.throws(()=>applyStockV2(s,'stock-request-decision',{requestId:s.stockRequests[0].id,decision:'Approved',note:'Late approval'},99),/no longer pending/);
 let other=fixture(100);other=post(other,'stock-request',{...payload,variantId:other.variants[0].id});other=post(other,'stock-request-cancel',{cartId:'C3'});assert.equal(other.stockRequests[0].status,'Cancelled');
});
test('approved purchase requests can be sourced once through linked POs without creating stock',()=>{
 let s=fixture(100),variantId=s.variants[0].id;s=post(s,'stock-request',{cartId:'SOURCE',cartLineId:'L',variantId,requestedTotal:1000});const requestId=s.stockRequests[0].id;s=applyStockV2(s,'stock-request-decision',{requestId,decision:'Approved',note:'Source 900'},99);
 const po={side:'Purchase',party:'Supplier',procurementRequestId:requestId,lines:[{variantId,quantity:900,rate:60}]};s=post(s,'order',po);assert.equal(stockOnHand(s,variantId),100);assert.equal(s.orders[0].procurementRequestId,requestId);assert.throws(()=>post(s,'order',po),/already cover/);
});
test('stock changes require the updated shortage rather than reusing a stale approval quantity',()=>{
 let s=fixture(100),variantId=s.variants[0].id;const request={cartId:'REVALIDATE',cartLineId:'L',variantId,requestedTotal:1000};s=post(s,'stock-request',request);const firstId=s.stockRequests[0].id;s=applyStockV2(s,'stock-request-decision',{requestId:firstId,decision:'Approved',note:'Approve 900'},99);
 s=applyStockV2(s,'order',{side:'Sales',party:'Other customer',lines:[{variantId,quantity:50,rate:10}]},8);s=post(s,'stock-request',request);assert.equal(s.stockRequests[0].status,'Cancelled');assert.equal(s.stockRequests[1].shortageQuantity,950);assert.equal(s.stockRequests[1].status,'Pending');
});
test('New API enforces authentication, role, warehouse, ownership and revision checks',async()=>{
 let state=fixture(),revision=0;const identities:any={admin:{id:7,role:'Admin',roles:['Admin']},seller:{id:8,role:'Sales',roles:['Sales'],warehouseIds:['W']},outsider:{id:9,role:'Sales',roles:['Sales'],warehouseIds:['X']},sm:{id:10,username:'sm',role:'Sales',roles:['Sales'],warehouseIds:['W']}};
 const pushes:any[]=[];let committed=false;
 const db={query:async(sql:string,p:any[]=[])=>{if(sql.includes('SELECT id,full_name FROM users'))return {rows:[{id:'8',full_name:'Sales Test'}]};if(sql.includes("lower(username)='sm'"))return {rows:[identities.sm,identities.outsider]};if(sql.includes('SELECT warehouse_id,state FROM stock_v2_workspaces'))return {rows:[{warehouse_id:'W',state}]};if(sql.includes('SELECT state,revision'))return {rows:[{state,revision}]};if(sql.startsWith('UPDATE stock_v2_workspaces')){state=JSON.parse(p[1]);revision++;}return {rows:[]};}};
 const app=express();app.use(express.json());app.use('/stock-v2',createStockV2Router({getUser:async t=>identities[t]||null,transaction:async run=>{committed=false;const result=await run(db);committed=true;return result;},push:async(...args)=>{pushes.push({args,committed})}}));const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const base=`http://127.0.0.1:${(server.address() as any).port}/stock-v2`;
 const call=(token:string,path:string,payload?:any)=>fetch(base+path,{method:payload?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:payload?JSON.stringify(payload):undefined});
 try{assert.equal((await call('','/W')).status,401);assert.equal((await call('outsider','/W')).status,403);assert.equal((await call('seller','/W/opening',{revision:0,payload:{}})).status,403);assert.equal((await call('admin','/W/order',{revision:99,payload:{}})).status,409);
 for(const details of [{deliveryMode:'Delivery'},{cashTiming:'Later'}]){
  const invalid=await call('seller','/W/order',{revision:0,payload:{side:'Sales',party:'Customer',details,lines:[{variantId:state.variants[0].id,quantity:1,rate:10}]}});
  assert.equal(invalid.ok,false);assert.equal(revision,0);
 }
 const result=await call('seller','/W/order',{revision:0,payload:{side:'Sales',party:'Customer',details:{deliveryMode:'Delivery',cashTiming:'At Delivery'},lines:[{variantId:state.variants[0].id,quantity:1,rate:10}]}});assert.equal(result.status,200);assert.equal(revision,1);const before=state;assert.equal((await call('admin','/W/order',{revision:0,payload:{}})).status,409);assert.equal(state,before);
 const other=await call('admin','/W/order',{revision:1,payload:{side:'Sales',party:'Private party',details:{deliveryMode:'Delivery',cashTiming:'Later'},lines:[{variantId:state.variants[0].id,quantity:1,rate:10}]}});assert.equal(other.status,200);const visible=await (await call('seller','/W')).json();assert.equal(visible.state.orders.length,1);assert.equal(visible.state.variants[0].purchaseRate,60);assert.equal(visible.state.variants[0].suggestedRate,61.8);assert.equal(visible.state.stock[0].reserved,2);
 const submitted=await call('seller','/W/stock-request',{revision:2,payload:{cartId:'API-CART',cartLineId:'API-LINE',variantId:state.variants[0].id,requestedTotal:1000}});assert.equal(submitted.status,200);assert.equal((await submitted.json()).state.stockRequests[0].salesmanName,'Sales Test');const requestId=state.stockRequests[0].id;
 const reminder={cartId:'API-CART',cartLineId:'API-LINE',variantId:state.variants[0].id,requestedTotal:1000,resendRequestId:requestId};
 assert.equal((await call('admin','/W/stock-request',{revision:3,payload:reminder})).status,409);
 assert.equal(pushes.length,0);
 assert.equal((await call('seller','/W/stock-request',{revision:3,payload:reminder})).status,200);
 assert.equal(state.stockRequests.length,1);
 assert.equal(state.stockRequests[0].id,requestId);
 assert.equal(state.stockRequests[0].reminderCount,1);
 assert.ok(state.stockRequests[0].urgentAt);
 assert.equal(pushes.length,1);assert.equal(pushes[0].committed,true);
 assert.equal(pushes[0].args[0],10);assert.equal(pushes[0].args[3],'/?stockRequests=1');
 assert.equal((await call('admin','/W/stock-request-decision',{revision:4,payload:{requestId,decision:'Approved',note:'Admin cannot substitute for SM'}})).status,403);
 assert.equal((await call('seller','/W/stock-request-decision',{revision:4,payload:{requestId,decision:'Approved',note:'Cannot self-authorize'}})).status,409);
 assert.equal((await call('sm','/W/stock-request-decision',{revision:4,payload:{requestId,decision:'Approved',note:'SM approved'}})).status,200);assert.equal(state.stockRequests[0].status,'Approved');
 assert.equal((await call('seller','/W/stock-request',{revision:5,payload:reminder})).status,409);
 assert.equal(pushes.length,1);
 const denied=await call('seller','/request-summary');assert.equal(denied.status,403);
 // New and previously reported shortages share the SM inbox and use the same verification record.
 state=order(fixture());
 const o=state.orders[0];
 state=post(state,'dispatch',{orderId:o.id,reference:'DOOR',lines:[{lineId:o.lines[0].id,quantity:10}]});
 const movementId=state.movements.find(m=>m.kind==='Dispatch')!.id;
 const report={movementId,quantity:3,reason:'Short supply'};
 assert.equal((await call('admin','/W/shortage',{revision,payload:report})).status,200);
 assert.equal(pushes.length,2);
 assert.equal(pushes[1].committed,true);
 assert.deepEqual(pushes[1].args.slice(0,2),[10,'Short supply approval']);
 assert.equal(pushes[1].args[3],'/?stockRequests=1');
 const summary=async()=>await (await call('sm','/request-summary')).json() as any;
 assert.equal((await summary()).warehouses[0].shortages,1);
 const decision={claimId:state.shortages[0].id,decision:'Approved',note:'Confirmed missing'};
 assert.equal((await call('seller','/W/shortage',{revision,payload:decision})).status,409);
 assert.equal((await call('sm','/W/shortage',{revision,payload:decision})).status,200);
 assert.equal(state.shortages[0].decidedBy,10);
 assert.equal((await summary()).pending,0);
 assert.equal((await call('sm','/W/shortage',{revision,payload:decision})).status,409);
 assert.equal(pushes.length,2);


 }finally{server.close();}
});

test('SM bulk decisions are atomic, retain individual audit entries and require pending requests',()=>{
 let state=fixture(1);
 for(const cartId of ['A','B','C'])state=post(state,'stock-request',{cartId,cartLineId:'L',variantId:state.variants[0].id,requestedTotal:10});
 const [a,b,c]=state.stockRequests.map(r=>r.id);
 const approve=(requestIds:string[])=>applyStockV2(state,'stock-request-decision',{requestIds,decision:'Approved',note:'Checked'},9);
 assert.throws(()=>approve([]));
 assert.throws(()=>approve([a,a]));
 assert.throws(()=>approve([a,'missing']));
 state=approve([a,c]);
 assert.deepEqual(state.stockRequests.map(r=>r.status),['Approved','Pending','Approved']);
 assert.deepEqual(state.audit.slice(-2).map(r=>r.id),[a,c]);
 assert.throws(()=>approve([b,c]),/no longer pending/);
 assert.equal(state.stockRequests[1].status,'Pending');
});

test('only normal sales returns replenish available stock',()=>{
 let s=order(fixture(10));
 const o=s.orders[0];
 s=post(s,'dispatch',{orderId:o.id,reference:'D',lines:[{lineId:o.lines[0].id,quantity:10}]});
 const movementId=s.movements.at(-1)!.id;
 s=post(s,'bill',{orderId:o.id,reference:'B',movementIds:[movementId]});
 for(const condition of ['Damage','Expired','Normal']){
  s=post(s,'return',{movementId,quantity:2,condition});
  assert.equal(s.movements.at(-1)!.condition,condition);
  assert.equal(stockOnHand(s,o.lines[0].variantId),condition==='Normal'?2:0);
 }
 assert.throws(()=>post(s,'return',{movementId,quantity:1,condition:'Unknown'}),/valid sales return condition/);
});
