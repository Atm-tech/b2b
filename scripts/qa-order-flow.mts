import assert from 'node:assert/strict';
import {appendFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

// This runner deliberately refuses the application's default/prod environment.
const target=process.env.QA_DATABASE_URL;
if(!target)throw Error('Set QA_DATABASE_URL to a dedicated localhost _test database.');
const parsed=new URL(target);
assert.ok(['localhost','127.0.0.1'].includes(parsed.hostname)&&parsed.pathname.includes('_test'));
process.env.DATABASE_URL=target;process.env.PGSSLMODE='disable';process.env.PGSSL='false';
process.env.STOCK_STRICT_MODE='true';
const runId='QA-'+Date.now();
mkdirSync('output/qa',{recursive:true});
const logPath='output/qa/order-flow.jsonl';
const log=(step:string,data:unknown={})=>{const entry={at:new Date().toISOString(),runId,step,data};appendFileSync(logPath,JSON.stringify(entry)+'\n');console.log(step,JSON.stringify(data));};
let checks=0;
async function step(name:string,run:()=>Promise<unknown>){log(name+' START');try{const result=await run();checks++;log(name+' PASS',result??{});return result;}catch(error){log(name+' FAIL',{message:(error as Error).message,stack:(error as Error).stack});throw error;}}
try{
 const api=await import('../apps/api/src/db.js');
 const {saveCartHold}=await import('../apps/api/src/sales-controls.js');
 const {createPackingService}=await import('../apps/api/src/whatsapp-packing.js');
 const {reconcileRetailerFinance}=await import('../apps/api/src/retailer-finance.js');
 const {loadWorkflowTrack}=await import('../apps/api/src/workflow-tracker.js');
 const q=api.executeDatabaseQuery;
 await api.getSnapshot();
 const actors:any={};
 await step('Create dummy master records',async()=>{
  for(const [username,role] of [['qa.purchaser','Purchaser'],['s1','Sales'],['qa.wh','Warehouse Manager'],['qa.out','Out Delivery'],['qa.accounts','Accounts']]){
   const r=await q(`INSERT INTO users(username,full_name,role,roles_json,password,warehouse_ids_json) VALUES($1,$1,$2,$3::jsonb,'qa-unused','["QA-WH"]') ON CONFLICT(username) DO UPDATE SET active=TRUE RETURNING id`,[username,role,JSON.stringify([role])]);
   actors[role]={id:Number(r.rows[0].id),username,fullName:username,role,roles:[role],warehouseIds:['QA-WH']};
  }
  await q(`INSERT INTO warehouses(id,name,city,address,type) VALUES('QA-WH','Dummy QA warehouse','Test','Test','Warehouse') ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO counterparties(id,type,name,created_by) VALUES('QA-SUP','Supplier','Dummy supplier','QA'),('QA-SHOP','Shop','Dummy shop','QA') ON CONFLICT DO NOTHING`);
  const sku=runId+'-SKU';
  await q(`INSERT INTO products(sku,name,category,unit,default_weight_kg,tolerance_kg,tolerance_percent,allowed_warehouse_ids_json,slabs_json,created_by) VALUES($1,$1,'QA','Piece',1,0,0,'["QA-WH"]','[]','QA')`,[sku]);
  actors.sku=sku;
  return {database:parsed.pathname.slice(1),sku};
 });
 const sku=actors.sku;
 const stock=async()=>Number((await q('SELECT COALESCE(SUM(quantity_available),0) n FROM inventory_lots WHERE product_sku=$1',[sku])).rows[0].n);
 let po='',so='',line='',task='';
 await step('PO: create 20 units at 10',async()=>{
  await api.createPurchaseOrder({supplierId:'QA-SUP',productSku:sku,warehouseId:'QA-WH',quantityOrdered:20,rate:10,mrp:20,gstRate:0,deliveryMode:'Dealer Delivery',paymentMode:'Cash',note:runId},actors.Purchaser);
  po=String((await q('SELECT id FROM purchase_orders WHERE product_sku=$1',[sku])).rows[0].id);assert.equal(await stock(),0);return {po,stock:0};
 });
 await step('Warehouse: receive all 20 with matching weight',async()=>{
  await api.createReceiptCheck({purchaseOrderId:po,warehouseId:'QA-WH',receivedQuantity:20,actualWeightKg:20,note:runId,confirmPartial:false},actors['Warehouse Manager']);
  assert.equal(await stock(),20);return {stock:20};
 });
 await step('Reject duplicate receipt without increasing stock',async()=>{
  await assert.rejects(()=>api.createReceiptCheck({purchaseOrderId:po,warehouseId:'QA-WH',receivedQuantity:20,actualWeightKg:20,note:runId,confirmPartial:false},actors['Warehouse Manager']),/fully received/);assert.equal(await stock(),20);
 });
 await step('SO: reserve and book 6 units at 15 with collector',async()=>{
  const reservationId=randomUUID();await api.executeDatabaseTransaction(db=>saveCartHold(db,actors.Sales,{id:reservationId,lines:[{warehouseId:'QA-WH',productSku:sku,quantity:6}]}));
  await api.createSalesCart({reservationId,collectorUsername:'qa.out',shopId:'QA-SHOP',billingType:'B2C',warehouseId:'QA-WH',paymentMode:'Cash',deliveryMode:'Delivery',note:runId,lines:[{productSku:sku,quantity:6,rate:15,gstRate:0}]},actors.Sales);
  const order=(await q('SELECT id,cart_id FROM sales_orders WHERE product_sku=$1',[sku])).rows[0];line=String(order.id);so=String(order.cart_id);assert.equal(await stock(),20);return {so,line,physicalStock:20};
 });
 await step('Reject overselling under strict stock policy',async()=>{
  await assert.rejects(()=>api.executeDatabaseTransaction(db=>saveCartHold(db,actors.Sales,{id:randomUUID(),lines:[{warehouseId:'QA-WH',productSku:sku,quantity:21}]})));assert.equal(await stock(),20);
 });
 await step('Warehouse: physical packing count and finalize',async()=>{
  const pack=createPackingService({reviewsEnabled:true,query:q,transaction:api.executeDatabaseTransaction});
  const review=await pack.open(so,actors['Warehouse Manager']);await pack.report(review.id,{lines:[{id:line,quantity:6,issue:'None'}],weight:6,reason:'QA counted six',machineBroken:false},actors['Warehouse Manager']);await pack.finalize(review.id,actors['Warehouse Manager']);await pack.finalize(review.id,actors['Warehouse Manager']);
  assert.equal(Number((await q('SELECT count(*) n FROM delivery_dockets WHERE sales_order_id=$1',[line])).rows[0].n),1);return {physicalStock:await stock(),dockets:1};
 });
 await step('Delivery: assign route, hand over goods and deliver',async()=>{
  await api.createDeliveryTask({side:'Sales',linkedOrderId:so,mode:'Delivery',from:'QA-WH',to:'QA-SHOP',assignedTo:'qa.out',status:'Planned',cashCollectionRequired:false});
  task=String((await q('SELECT id FROM delivery_tasks WHERE linked_order_id=$1',[so])).rows[0].id);
  const update={assignedTo:'qa.out',cashCollectionRequired:false};
  await api.updateDeliveryTask(task,{...update,status:'Handed Over',routeStops:[{orderId:so,supplierId:'QA-SHOP',warehouseReached:true,delivered:false} as any]});assert.equal(await stock(),14);
  await api.updateDeliveryTask(task,{...update,status:'Delivered',routeStops:[{orderId:so,supplierId:'QA-SHOP',warehouseReached:true,delivered:true} as any]});await api.updateDeliveryTask(task,{...update,status:'Delivered'});assert.equal(await stock(),14);assert.equal((await q('SELECT status FROM sales_orders WHERE id=$1',[line])).rows[0].status,'Delivered');assert.deepEqual((await q('SELECT linked_order_ids_json FROM delivery_tasks WHERE id=$1',[task])).rows[0].linked_order_ids_json,[so]);return {task,stock:14,orderStatus:'Delivered'};
 });
 const total=Number((await q('SELECT total_amount+delivery_charge total FROM sales_orders WHERE id=$1',[line])).rows[0].total);
 await step('Collection: partial receipt, retry and remaining balance',async()=>{
  const payload={side:'Sales' as const,linkedOrderId:so,amount:30,mode:'Cash' as const,referenceNumber:runId+'-PAY-1',verificationStatus:'Submitted' as const};
  await api.createPayment(payload,actors['Out Delivery']);await api.createPayment(payload,actors['Out Delivery']);
  assert.equal(Number((await q("SELECT count(*) n FROM payments WHERE linked_order_id=$1",[so])).rows[0].n),1);
  await api.createPayment({...payload,amount:total-30,referenceNumber:runId+'-PAY-2'},actors['Out Delivery']);
  await assert.rejects(()=>api.createPayment({...payload,amount:1,referenceNumber:runId+'-EXCESS'},actors['Out Delivery']),/exceeds/);
  return {billed:total,submitted:total,receiptCount:2};
 });
 await step('Accounts: verify sales collections and supplier payment',async()=>{
  for(const payment of (await q('SELECT id FROM payments WHERE linked_order_id=$1',[so])).rows)await api.verifyPayment(String(payment.id),'Verified','Dummy receipt matched',actors.Accounts);
  await api.createPayment({side:'Purchase',linkedOrderId:po,amount:200,mode:'Cash',referenceNumber:runId+'-SUPPLIER',verificationStatus:'Submitted'},actors.Accounts);
  const payment=(await q('SELECT id FROM payments WHERE linked_order_id=$1',[po])).rows[0];await api.verifyPayment(String(payment.id),'Verified','Dummy supplier settlement',actors.Accounts);
 });
 await step('Reconciliation: stock, receipts, sales and purchase ledgers',async()=>{
  await api.executeDatabaseTransaction(db=>reconcileRetailerFinance(db,so));await api.executeDatabaseTransaction(db=>reconcileRetailerFinance(db,so));
  const ledger=(await q('SELECT side,goods_value AS total_amount,paid_amount,pending_amount FROM ledger_entries WHERE linked_order_id=ANY($1::text[])',[[so,po]])).rows;
  assert.equal(ledger.length,2);for(const row of ledger){assert.equal(Number(row.pending_amount),0);assert.equal(Number(row.total_amount),Number(row.paid_amount));}
  assert.equal(await stock(),20-6);const paid=Number((await q("SELECT SUM(amount) n FROM payments WHERE linked_order_id=$1 AND verification_status='Verified'",[so])).rows[0].n);assert.equal(paid,total);
  return {stockEquation:'20 received - 6 dispatched = 14',stock:await stock(),ledger,verifiedSalesReceipts:paid};
 });
 await step('Tracker: inspect persisted goods and finance milestones',async()=>{
  const tracker=await api.executeDatabaseReadTransaction(db=>loadWorkflowTrack(db,so,'Sales'));
  assert.ok(tracker);for(const id of ['handover','delivery','verification','closure'])assert.equal(tracker.lanes.flatMap(l=>l.stops).find(s=>s.id===id)?.state,'complete',id+' must reconcile');writeFileSync('output/qa/order-flow-tracker.json',JSON.stringify(tracker,null,2));return {reference:tracker.reference,milestones:tracker.lanes.flatMap(l=>l.stops).map(s=>({id:s.id,state:s.state}))};
 });
 writeFileSync('output/qa/order-flow-summary.json',JSON.stringify({runId,status:'PASS',checks,po,so,line,task,total,stock:14,database:parsed.pathname.slice(1)},null,2));log('RUN PASS',{checks,po,so});process.exit(0);
}catch(error){writeFileSync('output/qa/order-flow-summary.json',JSON.stringify({runId,status:'FAIL',checks,error:(error as Error).message},null,2));log('RUN FAIL',{error:(error as Error).message});process.exit(1);}

