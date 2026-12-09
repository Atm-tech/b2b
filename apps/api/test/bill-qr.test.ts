import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';
import {billQrFacts,createBillQrRouter} from '../src/bill-qr.js';
const order={id:'L1',cart_id:'C1',warehouse_id:'W',created_at:'2026-12-08T08:00:00Z',salesman_id:1,status:'Booked',delivery_mode:'Delivery',cash_timing:'Before Delivery',total_amount:100};
function database(){return {query:async(sql:string)=>({rows:sql.includes('FROM sales_orders')?[order]:sql.includes('FROM ledger_entries')?[{linked_order_id:'C1',pending_amount:100}]:sql.includes('FROM sales_collection_assignments')?[{collector_username:'staff'}]:[]})};}
test('line QR resolves to canonical multi-line bill with server ledger and collection assignment',async()=>{const f=await billQrFacts(database(),{side:'Sales',orderId:'L1'});assert.equal(f?.target.orderId,'C1');assert.equal(f?.due,100);assert.deepEqual(f?.collectors,['staff']);});
test('bill QR requires active authentication, validates targets and returns fresh minimal workflow decisions',async()=>{
 let reads=0,missing=false,fail=false;const app=express();app.use('/bill-qr',createBillQrRouter({getUser:async token=>['inactive','owner','wh','other','admin'].includes(token)?{id:2,active:token!=='inactive',username:'staff',role:token==='owner'?'Owner':token==='admin'?'Admin':token==='wh'?'Warehouse Manager':'Sales',roles:[],warehouseIds:['W']} as any:null,transaction:async fn=>{reads++;if(fail)throw Error('offline');return fn(missing?{query:async()=>({rows:[]})}:database());}}));const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const url='http://127.0.0.1:'+(server.address() as any).port+'/bill-qr';
 try{const get=(q:string,token='')=>fetch(url+q,{headers:{authorization:'Bearer '+token}});assert.equal((await get('?side=Sales&orderId=L1')).status,401);assert.equal((await get('?side=Sales&orderId=L1','inactive')).status,401);assert.equal((await get('?side=Sales&orderId=L1','owner')).status,403);assert.equal((await get('?side=Bad&orderId=L1','wh')).status,400);assert.equal(reads,0);
 const r=await get('?side=Sales&orderId=L1','wh'),b=await r.json();assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(b.state,'action');assert.equal(b.action.view,'WarehouseDispatch');assert.equal(b.target.orderId,'C1');assert.ok(!JSON.stringify(b).includes('pending_amount'));assert.equal(b.due,undefined);assert.equal((await (await get('?side=Sales&orderId=L1','other')).json()).state,'wait');assert.equal(reads,2);const contextual=await (await get('?side=Sales&orderId=L1&module=Payments','admin')).json();assert.equal(contextual.action.view,'Payments');missing=true;assert.equal((await get('?side=Sales&orderId=missing','wh')).status,404);fail=true;assert.equal((await get('?side=Sales&orderId=L1','wh')).status,503);
 }finally{server.close();}
});
test('New QR evaluates physical movement billing and active job claim from current state',async()=>{
 const state={orders:[{id:'SO2-1',side:'Sales',createdBy:1,createdAt:'2026-12-08T08:00:00Z',lines:[{id:'LINE',quantity:2,cancelled:0,fulfilled:2,rate:10,gstRate:0}],details:{deliveryMode:'Self Collection'}}],movements:[{id:'M',orderId:'SO2-1',kind:'Dispatch'}],bills:[],payments:[],shortages:[],workClaims:[{orderId:'SO2-1',actorId:5}]};
 const f=await billQrFacts({query:async()=>({rows:[{warehouse_id:'W',state}]})},{side:'Sales',orderId:'SO2-1'});assert.equal(f?.workspace,'new');assert.equal(f?.warehouseDone,true);assert.equal(f?.billingDue,true);assert.equal(f?.claimedBy,5);
});

test('supplier handover unlocks GRC before the warehouse closes the pickup task',async()=>{
 const state={orders:[{id:'PO2-1',side:'Purchase',createdBy:1,createdAt:'2026-12-08T08:00:00Z',lines:[{id:'LINE',quantity:2,cancelled:0,fulfilled:0,rate:10,gstRate:0}],details:{deliveryMode:'Self Collection'}}],movements:[],bills:[],payments:[],shortages:[],deliveryTasks:[{id:'T',side:'Purchase',linkedOrderId:'PO2-1',linkedOrderIds:[],status:'Handed Over',assignedTo:'staff'}]};
 const f=await billQrFacts({query:async()=>({rows:[{warehouse_id:'W',state}]})},{side:'Purchase',orderId:'PO2-1'});assert.equal(f?.warehouseDone,false);assert.equal(f?.deliveryDone,true);
});

test('Old multi-stop route resolves this delivered bill independently of the other pending stops',async()=>{
 const task={id:'T',assigned_to:'staff',status:'In Transit',route_json:[{orderId:'C1',picked:true},{orderId:'C2',picked:false}]};
 const db={query:async(sql:string)=>({rows:sql.includes('FROM delivery_tasks')?[task]:sql.includes('FROM sales_orders')?[{...order,status:'Out for Delivery'}]:sql.includes('FROM ledger_entries')?[{linked_order_id:'C1',pending_amount:100}]:sql.includes('FROM sales_collection_assignments')?[{collector_username:'staff'}]:[]})};
 const f=await billQrFacts(db,{side:'Sales',orderId:'C1'});assert.equal(f?.deliveryDone,true);assert.equal(f?.warehouseDone,true);
 task.route_json[0].picked=false;assert.equal((await billQrFacts(db,{side:'Sales',orderId:'C1'}))?.deliveryDone,false);
});
