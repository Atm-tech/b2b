import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { initializeSalesControls,saveCartHold,salesAvailable,createSalesRequest,decideSalesRequest,prepareHeldCheckout,assertSalesAmendmentApproval,validateReservationLines } from "../src/sales-controls.js";
const url=process.env.SALES_CONTROLS_TEST_DATABASE_URL;
const actor=(id:number,username:string)=>({id,username,role:'Sales' as const,roles:['Sales' as const]});
test('cart inputs reject duplicate products, non-finite and non-positive quantities',()=>{
 for(const quantity of [0,-1,NaN,Infinity])assert.throws(()=>validateReservationLines([{warehouseId:'W',productSku:'SKU',quantity}]));
 assert.throws(()=>validateReservationLines([{warehouseId:'W',productSku:'SKU',quantity:1},{warehouseId:'W',productSku:'SKU',quantity:2}]));
});
test('isolated PostgreSQL: holds, concurrent carts, expiry, approvals and rollback',{skip:!url},async()=>{
 const parsed=new URL(url!);assert.ok(['127.0.0.1','localhost'].includes(parsed.hostname)&&parsed.pathname.includes('_test'));
 const schema='qa_controls_'+randomUUID().replaceAll('-','');
 const setup=new Pool({connectionString:url,ssl:false});await setup.query(`CREATE SCHEMA ${schema}`);
 const p=new Pool({connectionString:url,ssl:false,options:`-c search_path=${schema}`});
 async function tx<T>(fn:(c:any)=>Promise<T>){const c=await p.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 const a=actor(1,'s1'),b=actor(2,'s2'),sm=actor(5,'sm');const line=(quantity:number)=>[{warehouseId:'W',productSku:'SKU',quantity}];
 try{
  await p.query('CREATE TABLE IF NOT EXISTS products(sku TEXT,allowed_warehouse_ids_json JSONB);CREATE TABLE IF NOT EXISTS inventory_lots(warehouse_id TEXT,product_sku TEXT,quantity_available DOUBLE PRECISION);CREATE TABLE IF NOT EXISTS sales_orders(id TEXT,cart_id TEXT,salesman_id BIGINT,warehouse_id TEXT,product_sku TEXT,quantity DOUBLE PRECISION,status TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
  await initializeSalesControls(p);await p.query('TRUNCATE products,inventory_lots,sales_orders,sales_cart_holds,sales_control_requests,sales_control_events,sales_stock_watches');await p.query("INSERT INTO inventory_lots VALUES('W','SKU',10)");await p.query(`INSERT INTO products VALUES('SKU','["W"]')`);
  const first=randomUUID(),second=randomUUID();const results=await Promise.allSettled([tx(c=>saveCartHold(c,a,{id:first,lines:line(8)})),tx(c=>saveCartHold(c,b,{id:second,lines:line(8)}))]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(await salesAvailable(p,'W','SKU'),2);
  const winner=results[0].status==='fulfilled'?{id:first,user:a}:{id:second,user:b};
  await assert.rejects(tx(c=>saveCartHold(c,winner.user.id===1?b:a,{id:winner.id,version:1,lines:line(1)})),/belongs to another/);
  await assert.rejects(tx(c=>saveCartHold(c,winner.user,{id:winner.id,version:0,lines:line(1)})),/another tab/);
  await p.query("UPDATE sales_cart_holds SET expires_at=NOW()-INTERVAL '1 minute'");assert.equal(await salesAvailable(p,'W','SKU'),10);
  await p.query("INSERT INTO sales_orders(id,cart_id,salesman_id,warehouse_id,product_sku,quantity,status) VALUES('SO1','CART1',1,'W','SKU',6,'Booked')");assert.equal(await salesAvailable(p,'W','SKU'),4);
  await p.query("UPDATE sales_orders SET status='Cancelled'");assert.equal(await salesAvailable(p,'W','SKU'),10);
  const id=randomUUID();const request=await tx(c=>createSalesRequest(c,a,'Stock',id,line(12),'Customer requires additional stock'));
  await assert.rejects(tx(c=>decideSalesRequest(c,b,request.id,'Approved','')),/Only SM/);
  await tx(c=>decideSalesRequest(c,sm,request.id,'Approved','Approved exact request'));
  await assert.rejects(tx(c=>saveCartHold(c,a,{id,lines:line(13)})),/available/);
  await tx(c=>saveCartHold(c,a,{id,lines:line(12)}));assert.equal(await salesAvailable(p,'W','SKU'),0);
  assert.equal(await tx(c=>prepareHeldCheckout(c,a,id,line(12))),true);
  await assert.rejects(tx(c=>prepareHeldCheckout(c,a,id,line(12))),/expired/);
  const amend=await tx(c=>createSalesRequest(c,a,'Amendment','CART1',{},'Correct ordered quantity'));
  await tx(c=>decideSalesRequest(c,sm,amend.id,'Approved','One amendment'));
  await assert.rejects(tx(async c=>{await assertSalesAmendmentApproval(c,a,'CART1');throw Error('simulate failed save');}),/failed save/);
  await tx(c=>assertSalesAmendmentApproval(c,a,'CART1'));
  await assert.rejects(tx(c=>assertSalesAmendmentApproval(c,a,'CART1')),/SM approval/);
 }finally{await p.end();await setup.query(`DROP SCHEMA ${schema} CASCADE`);await setup.end();}
});
