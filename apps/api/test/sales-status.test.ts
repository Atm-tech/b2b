import {randomUUID} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { salesStatusReport } from '../src/sales-status.js';
const url=process.env.SALES_STATUS_TEST_DATABASE_URL;
test('isolated sales status: personal scope, SM breakdown, old pending and canonical ledger',{skip:!url},async()=>{
 const parsed=new URL(url!);assert.ok(['localhost','127.0.0.1'].includes(parsed.hostname)&&parsed.pathname.includes('_test'));
 const p=new Pool({connectionString:url,ssl:false});const c=await p.connect();const actor=(id:number,username:string)=>({id,username,fullName:'Same name',role:'Sales',roles:['Sales'],active:true,warehouseIds:[],mobileNumber:'',createdAt:''} as any);
 try{await c.query('BEGIN');const schema='qa_'+randomUUID().replaceAll('-','');await c.query(`CREATE SCHEMA ${schema}`);await c.query(`SET LOCAL search_path TO ${schema}`);await c.query(`CREATE TABLE IF NOT EXISTS users(id BIGINT,username TEXT,full_name TEXT,active BOOLEAN DEFAULT TRUE);CREATE TABLE IF NOT EXISTS counterparties(id TEXT,name TEXT);CREATE TABLE IF NOT EXISTS sales_orders(id TEXT,cart_id TEXT,salesman_id BIGINT,quantity DOUBLE PRECISION,total_amount DOUBLE PRECISION,status TEXT,created_at TIMESTAMPTZ,shop_id TEXT);CREATE TABLE IF NOT EXISTS ledger_entries(linked_order_id TEXT,paid_amount DOUBLE PRECISION,pending_amount DOUBLE PRECISION,side TEXT);CREATE TABLE IF NOT EXISTS sales_control_requests(owner_id BIGINT,status TEXT);CREATE TABLE IF NOT EXISTS sales_cart_holds(owner_id BIGINT,state TEXT,expires_at TIMESTAMPTZ,lines JSONB)`);
  await c.query('TRUNCATE users,counterparties,sales_orders,ledger_entries,sales_control_requests,sales_cart_holds');
  await c.query(`INSERT INTO users(id,username,full_name) VALUES(1,'s1','Same name'),(2,'s2','Same name'),(3,'s3','S3'),(4,'s4','S4'),(5,'sm','SM'),(9,'legacy','Legacy');INSERT INTO counterparties VALUES('SHOP','Customer');
   INSERT INTO sales_orders VALUES('L1','C1',1,5,100,'Booked','2020-01-01T00:00:00Z','SHOP'),('L2','C1',1,2,50,'Booked','2020-01-01T00:00:00Z','SHOP'),('L3','C2',2,10,200,'Delivered',NOW(),'SHOP'),('L4','C3',3,4,80,'Cancelled',NOW(),'SHOP'),('L5','C5',5,1,50,'Self Pickup',NOW(),'SHOP'),('L9','C9',9,100,1000,'Booked',NOW(),'SHOP');
   INSERT INTO ledger_entries VALUES('C1',90,60,'Sales'),('L1',999,999,'Sales'),('C2',200,0,'Sales'),('C9',0,1000,'Sales');INSERT INTO sales_control_requests VALUES(1,'Pending'),(2,'Used');
   INSERT INTO sales_cart_holds VALUES(2,'Draft',NOW()+INTERVAL '5 minutes','[{"quantity":2}]'),(1,'Draft',NOW()-INTERVAL '1 minute','[{"quantity":1}]');`);
  const own=await salesStatusReport(c,actor(1,'s1'));assert.equal(own.summary.length,1);assert.equal(own.orders.length,1);assert.equal(own.orders[0].reference,'C1');assert.equal(own.summary[0].orders,1);assert.equal(own.summary[0].pendingAmount,60);assert.equal(own.orders[0].paidAmount,90);assert.equal(own.summary[0].approvals,1);assert.equal(own.summary[0].carts,0);assert.ok(own.orders[0].createdAt.startsWith('2020'));
  await assert.rejects(()=>salesStatusReport(c,actor(1,'s1'),2),/only your own/);
  const manager=await salesStatusReport(c,actor(5,'sm'));assert.equal(manager.summary.length,5);assert.equal(manager.orders.length,4);assert.ok(!manager.orders.some(order=>order.salesmanId===9));assert.equal(manager.summary.find(row=>row.id===2)?.delivered,1);assert.equal(manager.summary.find(row=>row.id===2)?.pendingAmount,0);assert.equal(manager.summary.find(row=>row.id===2)?.carts,1);assert.equal(manager.summary.find(row=>row.id===3)?.cancelled,1);assert.equal(manager.summary.find(row=>row.id===3)?.pendingAmount,0);
  const selected=await salesStatusReport(c,actor(5,'sm'),1);assert.equal(selected.summary.length,1);assert.equal(selected.orders[0].salesmanId,1);

  await c.query("INSERT INTO sales_orders SELECT 'QA-L-'||n,'QA-SO-'||n,1,1,10,'Booked','2021-01-01'::timestamptz+n*INTERVAL '1 second','SHOP' FROM generate_series(1,25) n");
  const first=await salesStatusReport(c,actor(5,'sm'),undefined,{page:1,filter:'all'});assert.equal(first.orders.length,10);assert.equal(first.total,29);assert.equal(first.orders[0].reference,'C1');assert.equal(first.summary.find(p=>p.id===1)?.orders,26);
  const second=await salesStatusReport(c,actor(5,'sm'),undefined,{page:2,filter:'all'});assert.equal(second.orders.length,10);assert.equal(second.orders[0].reference,'QA-SO-10');assert.equal(second.summary.find(p=>p.id===1)?.orders,26);assert.ok(!first.orders.some(a=>second.orders.some(b=>a.reference===b.reference)));
  const last=await salesStatusReport(c,actor(5,'sm'),undefined,{page:999,filter:'all'});assert.equal(last.page,3);assert.equal(last.orders.length,9);
  const search=await salesStatusReport(c,actor(1,'s1'),undefined,{search:'QA-SO-2',filter:'all'});assert.equal(search.total,7);assert.equal(search.orders.length,7);
  assert.equal((await salesStatusReport(c,actor(5,'sm'),undefined,{filter:'delivered'})).total,1);
  assert.equal((await salesStatusReport(c,actor(5,'sm'),undefined,{search:'%',filter:'all'})).total,0,'search wildcard is literal');
  assert.equal((await salesStatusReport(c,actor(2,'s2'),undefined,{filter:'all'})).total,1);
  await assert.rejects(()=>salesStatusReport(c,actor(5,'sm'),undefined,{page:0}),/valid status/);
 }finally{await c.query('ROLLBACK');c.release();await p.end();}
});
