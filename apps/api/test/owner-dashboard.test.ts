import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import pg from 'pg';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {ownerWorkingMinutes} from '@aapoorti-b2b/domain';
import {ownerBoundary,createOwnerRouter,ownerReport,ownerCompletion} from '../src/owner-dashboard.js';
import {initializeUat} from '../src/uat.js';
import {initializeCollectionOperations} from '../src/collection-operations.js';
import {initializeReturnTransfers} from '../src/sales-return-transfers.js';
const owner={id:1,username:'master',fullName:'MASTER',role:'Owner',roles:['Owner']} as any;
test('owner clock pauses overnight and ages in the same eight-hour working day',()=>{
 assert.equal(ownerWorkingMinutes('2026-11-27T05:30:00Z',Date.parse('2026-11-27T13:30:00Z')),480);
 assert.equal(ownerWorkingMinutes('2026-11-27T05:30:00Z',Date.parse('2026-11-28T05:30:00Z')),480);
 assert.equal(ownerWorkingMinutes('2026-11-27T05:30:00Z',Date.parse('2026-11-28T07:30:00Z')),600);
 assert.equal(ownerWorkingMinutes('2026-11-27T13:30:00Z',Date.parse('2026-11-28T05:30:00Z')),0);
 assert.equal(ownerWorkingMinutes('bad'),null);assert.equal(ownerWorkingMinutes('2030-01-01',Date.parse('2026-11-29')),0);
});
test('MASTER can only read the owner dashboard and log out; transactions and admin URLs stay blocked',async()=>{
 let businessCalls=0;const app=express();app.use(express.json());const getUser=async(token:string)=>token==='owner'?owner:token==='admin'?{...owner,role:'Admin',roles:['Admin']}:null;
 app.use(ownerBoundary(getUser));app.use('/owner',createOwnerRouter({getUser,read:async()=>{throw Error('No DB expected');}}));app.all('/business',(_req,res)=>{businessCalls++;res.json({ok:true});});app.get('/snapshot',(_req,res)=>{businessCalls++;res.json({sensitive:'not allowed'});});app.post('/auth/logout',(_req,res)=>res.json({ok:true}));
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const base='http://127.0.0.1:'+(server.address() as any).port;
 try{for(const [method,path] of [['POST','/business'],['GET','/business'],['GET','/snapshot'],['POST','/uat/123/reset'],['GET','/admin/workflow-tracker']])assert.equal((await fetch(base+path,{method,headers:{authorization:'Bearer owner'}})).status,403);
  assert.equal(businessCalls,0);assert.equal((await fetch(base+'/owner/dashboard')).status,401);assert.equal((await fetch(base+'/owner/dashboard',{headers:{authorization:'Bearer admin'}})).status,403);assert.equal((await fetch(base+'/auth/logout',{method:'POST',headers:{authorization:'Bearer owner'}})).status,200);
 }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
const url=process.env.OWNER_TEST_DATABASE_URL;
test('owner totals group SO lines, exclude UAT/cancelled rows, retain canonical balances and paginate oldest delays',{skip:!url},async()=>{
 assert.ok(['127.0.0.1','localhost'].includes(new URL(url!).hostname));const db=new pg.Client({connectionString:url});await db.connect();const now=Date.parse('2026-11-29T07:30:00Z');
 try{await db.query('BEGIN');const schema='owner_test_'+randomUUID().replaceAll('-','');await db.query(`CREATE SCHEMA ${schema}`);await db.query(`SET LOCAL search_path TO ${schema}`);await db.query(readFileSync('postgres/init/001-schema.sql','utf8'));await initializeUat(db);await initializeCollectionOperations(db);await initializeReturnTransfers(db);
  await db.query(`INSERT INTO users(id,username,full_name,role,password,active) VALUES(1,'master','MASTER','Owner','1234',TRUE),(2,'s','Sales','Sales','x',TRUE),(3,'pur','Purchaser','Purchaser','x',TRUE),(4,'acc','Accounts','Accounts','x',TRUE);
  INSERT INTO counterparties(id,type,name,created_by) VALUES('SHOP','Shop','Business customer','Test'),('SUP','Supplier','Supplier','Test');
  INSERT INTO purchase_orders(id,supplier_id,product_sku,purchaser_id,warehouse_id,quantity_ordered,quantity_received,rate,taxable_amount,total_amount,expected_weight_kg,delivery_mode,payment_mode,status,created_at) VALUES('PO1','SUP','REAL',3,'W',20,0,10,200,200,20,'Dealer Delivery','Cash','Order Placed - Pending Delivery','2026-11-10');
  INSERT INTO sales_orders(id,cart_id,shop_id,product_sku,salesman_id,warehouse_id,quantity,rate,taxable_amount,total_amount,delivery_charge,payment_mode,delivery_mode,status,created_at) VALUES
  ('L1','SO1','SHOP','REAL',2,'W',4,10,40,40,5,'Cash','Delivery','Booked','2026-11-20'),('L2','SO1','SHOP','REAL',2,'W',6,10,60,60,0,'Cash','Delivery','Booked','2026-11-20'),
  ('L3','SO2','SHOP','REAL',2,'W',1,50,50,50,0,'Cash','Delivery','Delivered','2020-01-01'),('L4','SO3','SHOP','REAL',2,'W',100,10,1000,1000,0,'Cash','Delivery','Cancelled','2026-11-20'),
  ('UT','UAT-SO','SHOP','UAT-SKU',2,'W',100,50,5000,5000,0,'Cash','Delivery','Booked','2026-11-20');
  INSERT INTO ledger_entries(id,side,linked_order_id,party_name,goods_value,paid_amount,pending_amount,status) VALUES('A','Sales','SO1','Shop',105,30,75,'Pending'),('B','Sales','L1','Shop',999,999,999,'Pending'),('C','Purchase','PO1','Supplier',200,200,0,'Settled');
  INSERT INTO payments(id,side,linked_order_id,amount,mode,verification_status,created_by,verified_by,created_at) VALUES('PAY1','Sales','SO1',30,'Cash','Submitted','Sales',NULL,'2026-11-28'),('PAY2','Sales','SO2',10,'Cash','Verified','Sales','Accounts','2026-11-28'),('PAY3','Purchase','PO1',200,'Cash','Verified','Accounts','Accounts','2026-11-28');`);
  await db.query("INSERT INTO uat_runs(id,label,warehouse_id,sku,supplier_id,shop_id,participants,assignments,created_by) VALUES($1,'UAT','W','UAT-SKU','UAT-SUP','UAT-SHOP','[]','{}',1)",[randomUUID()]);
  await db.query("INSERT INTO sales_orders(id,cart_id,shop_id,product_sku,salesman_id,warehouse_id,quantity,rate,taxable_amount,total_amount,payment_mode,delivery_mode,status,created_at) SELECT 'QA-L-'||n,'QA-SO-'||n,'SHOP','REAL',2,'W',1,10,10,10,'Cash','Delivery','Booked','2026-11-21'::timestamptz+n*INTERVAL '1 minute' FROM generate_series(1,25)n");
  const home=await ownerReport(db,{from:'2026-11-01',to:'2026-11-29'},now);assert.equal(home.summary.purchases,1);assert.equal(home.summary.sales,26);assert.equal(home.summary.salesValue,355);assert.equal(home.summary.verifiedCollections,10);assert.equal(home.summary.verifiedSupplierPayments,200);assert.equal(home.summary.unverifiedReceipts,1);
  const sales=await ownerReport(db,{tab:'sales',from:'2026-11-01',to:'2026-11-29'},now);assert.equal(sales.total,26);assert.equal(sales.items.length,10);assert.equal((sales.items[0] as any).pending,75);assert.equal((sales.items[0] as any).quantity,10);
  const page2=await ownerReport(db,{tab:'sales',page:2,from:'2026-11-01',to:'2026-11-29'},now);assert.equal(page2.items.length,10);assert.ok(!sales.items.some((a:any)=>page2.items.some((b:any)=>a.reference===b.reference)));
  const delays=await ownerReport(db,{tab:'delays'},now);assert.equal((delays.items[0] as any).reference,'SO2');assert.ok(delays.items.every((d:any)=>d.minutes>480));assert.ok(!JSON.stringify(delays).includes('UAT-SO'));
  const team=await ownerReport(db,{tab:'team',role:'Accounts'},now);assert.equal((team.items[0] as any).completed,2);assert.equal((team.items[0] as any).value,210);assert.ok(!JSON.stringify(home).includes('1234'));assert.ok(!JSON.stringify(home).includes('password'));
  await db.query('CREATE TABLE stock_v2_workspaces (state jsonb)');
  const opening={sourceSha256:'verified',cutoff:'2026-12-01T14:00:00Z'};
  const sale={id:'SO2-LIVE',side:'Sales',party:'Customer',createdBy:2,createdAt:'2026-12-01T15:00:00Z',lines:[{id:'L',quantity:6,cancelled:1,fulfilled:0,rate:10,gstRate:5}]};
  await db.query('INSERT INTO stock_v2_workspaces VALUES ($1)',[JSON.stringify({opening,orders:[sale],movements:[],bills:[],payments:[],audit:[]})]);
  const production=await ownerReport(db,{from:'2026-11-01',to:'2026-12-02',tab:'sales'},Date.parse('2026-12-02T06:00:00Z'));
  assert.equal(production.summary.sales,1);assert.equal(production.summary.salesValue,52.5);assert.equal(production.summary.pendingDeliveries,1);assert.equal(production.summary.pendingCollection,0);
  assert.equal(production.from,'2026-12-01');
  assert.equal((await ownerReport(db,{from:'2026-11-01',to:'2026-11-29'},now)).summary.sales,26);
  await assert.rejects(()=>ownerReport(db,{from:'2026-02-30'},now),/valid dates/);await assert.rejects(()=>ownerReport(db,{page:0},now),/valid page/);
 }finally{await db.query('ROLLBACK');await db.end();}
});

test('completion uses the same order cohort and verified payments, with empty stages shown as N/A',()=>{
 const now=Date.parse('2026-11-29T13:30:00Z');
 const rows=ownerCompletion([
  {side:'Sales',created_at:'2026-11-27T05:30:00Z',goods_pending:false,bill:100,verified:100},
  {side:'Sales',created_at:'2026-11-27T05:30:00Z',goods_pending:true,bill:100,verified:0,ledger_pending:0},
  {side:'Sales',created_at:'2026-11-29T12:30:00Z',goods_pending:true,bill:100,verified:20}
 ],now);
 assert.deepEqual(rows[0],{stage:'Sales fulfilment',total:3,completed:1,pending:2,overdue:1,percent:33.33});
 assert.equal(rows[1].percent,null);assert.equal(rows[1].total,0);
 assert.equal(rows[2].completed,1);assert.equal(rows[2].overdue,1);
 assert.equal(rows[3].percent,null);
});
