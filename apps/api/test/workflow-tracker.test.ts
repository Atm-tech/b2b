import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import pg from 'pg';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {buildWorkflowTrack,loadWorkflowTrack,searchWorkflowOrders,type TrackingFacts} from '../src/workflow-tracker.js';
import {createWorkflowTrackerRouter} from '../src/workflow-tracker-routes.js';
const date='2026-11-29T06:00:00Z';
function facts(patch:Partial<TrackingFacts>={}):TrackingFacts{return {side:'Sales',orders:[{id:'L1',cart_id:'SO1',status:'Booked',quantity:10,total_amount:100,delivery_charge:0,delivery_mode:'Delivery',warehouse_id:'WH',party_name:'Party',owner_name:'S1',created_at:date}],payments:[],tasks:[],receipts:[],dockets:[],packing:[],assignment:[],ledger:[],returns:[],exceptions:[],refunds:[],credits:[],channels:[],visits:[],...patch};}
function delivered():TrackingFacts{const f=facts();f.orders[0].status='Delivered';f.dockets=[{id:'D1',sales_order_id:'L1',status:'Delivered',created_at:date}];f.tasks=[{id:'T1',assigned_to:'out',status:'Delivered',route_json:[{orderId:'SO1',warehouseReached:true,delivered:true}],created_at:date}];f.assignment=[{order_id:'SO1',collector_username:'out'}];f.ledger=[{id:'LED1',pending_amount:0}];return f;}
const stop=(report:ReturnType<typeof buildWorkflowTrack>,id:string)=>report.lanes.flatMap(l=>l.stops).find(s=>s.id===id)!;
test('booked SO waits for real packing, handover and delivery evidence',()=>{
 const r=buildWorkflowTrack(facts());assert.equal(stop(r,'order').state,'complete');assert.equal(stop(r,'packing').state,'current');assert.equal(stop(r,'handover').state,'waiting');assert.equal(stop(r,'delivery').state,'waiting');assert.equal(r.cohort,'Unclassified');assert.ok(r.nextActions.some(a=>a.role==='Warehouse'));assert.equal(stop(r,'cash').state,'not-required');
});
test('agent assignment does not prove acceptance or physical handover',()=>{
 const f=facts({dockets:[{id:'D1',sales_order_id:'L1',status:'Ready'}],tasks:[{id:'T1',assigned_to:'out',status:'Planned',route_json:[]}]});
 const r=buildWorkflowTrack(f);assert.equal(stop(r,'dco').state,'complete');assert.equal(stop(r,'agent-acceptance').state,'current');assert.equal(stop(r,'handover').state,'waiting');
});
test('delivery and submitted cash do not mark Accounts verification complete',()=>{
 const f=delivered();f.payments=[{id:'PAY1',amount:100,mode:'Cash',verification_status:'Submitted',created_at:date}];const r=buildWorkflowTrack(f);
 assert.equal(stop(r,'delivery').state,'complete');assert.equal(stop(r,'payment').state,'complete');assert.equal(stop(r,'cash').state,'unknown');assert.equal(stop(r,'verification').state,'current');assert.equal(stop(r,'closure').state,'waiting');
 f.payments[0].verification_status='Verified';const v=buildWorkflowTrack(f);assert.equal(stop(v,'verification').state,'complete');assert.equal(stop(v,'closure').state,'complete');
});
test('historical completed status does not invent missing packing/handover proof',()=>{
 const f=delivered();f.dockets=[];f.tasks=[];const r=buildWorkflowTrack(f);assert.equal(stop(r,'packing').state,'unknown');assert.equal(stop(r,'handover').state,'unknown');assert.equal(stop(r,'closure').state,'waiting');
});
test('a partial route is not reported fully delivered',()=>{
 const f=facts();f.orders.push({...f.orders[0],id:'L2',status:'Delivered'});f.tasks=[{id:'T1',assigned_to:'out',status:'Handed Over',route_json:[{orderId:'SO1',delivered:true},{orderId:'SO1',delivered:false}]}];assert.equal(stop(buildWorkflowTrack(f),'delivery').state,'partial');
});
test('partial PO receipt and flagged count keep Warehouse and Purchaser work open',()=>{
 const f=facts({side:'Purchase',orders:[{id:'P1',cart_id:'PO1',status:'Partially Received',quantity_ordered:5,quantity_received:2,total_amount:50,warehouse_id:'WH',delivery_mode:'Dealer Delivery',created_at:date}],receipts:[{grc_number:'G1',flagged:true,created_at:date}]});const r=buildWorkflowTrack(f);
 assert.equal(stop(r,'pickup').state,'not-required');assert.equal(stop(r,'receipt').state,'partial');assert.equal(stop(r,'inspection').state,'blocked');assert.match(stop(r,'receipt').summary,/2 of 5/);
});
test('received generic return still requires financial resolution; assignment uses current collector',()=>{
 const f=delivered();f.assignment=[{order_id:'SO1',collector_username:'c2'}];f.returns=[{id:'R1',status:'Received',category:'Normal',created_at:date}];f.payments=[{id:'PAY',amount:100,mode:'UPI',verification_status:'Verified'}];const r=buildWorkflowTrack(f);
 assert.equal(stop(r,'return-R1').state,'complete');assert.equal(stop(r,'return-finance').state,'unknown');assert.equal(stop(r,'closure').state,'waiting');assert.equal(stop(r,'collector').owner,'c2');
});
test('verified excess without a linked disposition cannot pass reconciliation',()=>{
 const f=delivered();f.payments=[{id:'PAY',amount:150,mode:'UPI',verification_status:'Verified'}];const r=buildWorkflowTrack(f);assert.equal(stop(r,'excess-credit').state,'unknown');assert.equal(stop(r,'closure').state,'unknown');
});
test('pending amendment exposes an SM action and prevents a reconciled result',()=>{
 const f=delivered();f.payments=[{id:'PAY',amount:100,mode:'UPI',verification_status:'Verified'}];f.approvals=[{id:'A1',kind:'Amendment',status:'Pending',reason:'Change quantity'}];const r=buildWorkflowTrack(f);assert.equal(stop(r,'approval-A1').role,'SM');assert.equal(stop(r,'approval-A1').state,'current');assert.equal(stop(r,'closure').state,'waiting');
});
test('tracker API rejects anonymous/non-admin users before reading business data',async()=>{
 let role='',queries=0;const app=express();app.use('/tracker',createWorkflowTrackerRouter({getUser:async()=>role?({id:1,role,roles:[role]} as any):null,transaction:async run=>{queries++;return run({query:async()=>({rows:[]})} as any);}}));
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const url='http://127.0.0.1:'+(server.address() as any).port+'/tracker?reference=SO1';
 try{assert.equal((await fetch(url)).status,401);assert.equal((await fetch(url.replace('?reference=SO1','/search?q=1234'))).status,401);role='Sales';assert.equal((await fetch(url)).status,403);assert.equal((await fetch(url.replace('?reference=SO1','/search?q=1234'))).status,403);assert.equal(queries,0);role='Admin';assert.equal((await fetch(url)).status,404);assert.equal(queries,1);}finally{server.closeAllConnections();await new Promise<void>((r,e)=>server.close(err=>err?e(err):r()));}
});

const url=process.env.WORKFLOW_TRACKER_TEST_DATABASE_URL;
test('Postgres PO lookup uses exact references, supports line IDs and reads partial quantities',{skip:!url},async()=>{
 assert.ok(['localhost','127.0.0.1','::1'].includes(new URL(url!).hostname));const db=new pg.Client({connectionString:url});await db.connect();
 try{await db.query('BEGIN');const schema='tracker_'+randomUUID().replaceAll('-','');await db.query(`CREATE SCHEMA ${schema}`);await db.query(`SET LOCAL search_path TO ${schema}`);await db.query(readFileSync('postgres/init/001-schema.sql','utf8'));await db.query("ALTER TABLE delivery_tasks ADD COLUMN route_json JSONB NOT NULL DEFAULT '[]'");await db.query('CREATE TABLE workflow_channels(kind TEXT,entity_id TEXT,channel TEXT,version INTEGER)');
  await db.query("INSERT INTO purchase_orders(id,cart_id,supplier_id,product_sku,purchaser_id,warehouse_id,quantity_ordered,quantity_received,rate,taxable_amount,total_amount,expected_weight_kg,delivery_mode,payment_mode,status) VALUES('P1','PO1','S','SKU',1,'WH',5,2,10,50,50,5,'Dealer Delivery','Cash','Partially Received')");
  const report=await loadWorkflowTrack(db,'p1','Auto');assert.equal(report.reference,'PO1');assert.equal(report.side,'Purchase');assert.equal(stop(report,'receipt').state,'partial');assert.match(stop(report,'receipt').summary,/2 of 5/);
  await assert.rejects(()=>loadWorkflowTrack(db,"' OR 1=1 --",'Auto'),/No SO or PO/);await assert.rejects(()=>loadWorkflowTrack(db,'PO1','Sales'),/No SO or PO/);
  await db.query("INSERT INTO counterparties(id,type,name,created_by) VALUES('S','Supplier','Sharma Trading','test')");
  await db.query("INSERT INTO purchase_orders(id,cart_id,supplier_id,product_sku,purchaser_id,warehouse_id,quantity_ordered,quantity_received,rate,taxable_amount,total_amount,expected_weight_kg,delivery_mode,payment_mode,status) SELECT 'LOOKUP-LINE-'||n,'LOOKUP-PO-'||n,'S','SKU',1,'WH',1,0,10,10,10,1,'Dealer Delivery','Cash','Order Placed - Pending Delivery' FROM generate_series(1,12) n");
  await db.query("UPDATE purchase_orders SET cart_id='PO-1234' WHERE id='LOOKUP-LINE-1'; UPDATE purchase_orders SET cart_id='PCART-1795842484-917' WHERE id='LOOKUP-LINE-2'");
  const dealer=await searchWorkflowOrders(db,'TRADING sharma','Purchase');assert.equal(dealer.total,13);assert.equal(dealer.items.length,10);assert.equal((await searchWorkflowOrders(db,'sharma','Purchase',2)).items.length,3);
  assert.equal((await searchWorkflowOrders(db,'1234','Auto')).items[0].reference,'PO-1234');
  assert.equal((await searchWorkflowOrders(db,'4917','Auto')).items[0].reference,'PCART-1795842484-917');
  assert.equal((await searchWorkflowOrders(db,'Sharma','Sales')).total,0);assert.equal((await searchWorkflowOrders(db,'%_','Auto')).total,0);
 }finally{await db.query('ROLLBACK');await db.end();}
});
