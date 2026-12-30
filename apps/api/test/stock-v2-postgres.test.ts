import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import express from 'express';
import {initializeStockV2,createStockV2Router} from '../src/stock-v2-routes.js';
const url=process.env.STOCK_V2_TEST_DATABASE_URL;
test('PostgreSQL serializes competing sales, isolates warehouses and keeps drafts per user/version',{skip:!url},async()=>{
 assert.ok(['localhost','127.0.0.1','::1'].includes(new URL(url!).hostname),'Use a local test database');
 const pool=new Pool({connectionString:url}),schema='stock_v2_test_'+randomUUID().replaceAll('-','');await pool.query(`CREATE SCHEMA ${schema}`);
 const db=new Pool({connectionString:url,options:`-c search_path=${schema}`});
 const transaction=async<T>(run:(c:any)=>Promise<T>)=>{const c=await db.connect();try{await c.query('BEGIN');const result=await run(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}};
 let server:ReturnType<typeof express.application.listen>|undefined;
 try{
  await db.query("CREATE TABLE whatsapp_retailers(counterparty_id TEXT,salesman_id BIGINT,active BOOLEAN);CREATE TABLE counterparties(id TEXT,name TEXT,type TEXT);CREATE TABLE warehouses(id TEXT PRIMARY KEY,name TEXT);CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO warehouses VALUES('W','Test warehouse'),('X','Other warehouse');INSERT INTO users VALUES(1),(2)");await initializeStockV2(db);await initializeStockV2(db);
  const admin:any={id:1,fullName:'Test',role:'Admin',roles:['Admin']},seller:any={id:2,fullName:'Seller',role:'Sales',roles:['Sales'],warehouseIds:['W']};const app=express();app.use(express.json());app.use('/stock-v2',createStockV2Router({getUser:async t=>t==='admin'?admin:t==='seller'?seller:null,transaction}));server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server!.once('listening',r));const base=`http://127.0.0.1:${(server.address() as any).port}/stock-v2`;
  async function call(path:string,payload?:any,token='admin',method=payload?'POST':'GET'){const r=await fetch(base+path,{method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:payload?JSON.stringify(payload):undefined});return {status:r.status,body:await r.json()};}
  let result=await call('/W/variant',{revision:0,payload:{barcode:'00123',mrp:100,name:'A',purchaseRate:50,sellingRate:80}});assert.equal(result.status,200);const variantId=result.body.state.variants[0].id;
  result=await call('/W/opening',{revision:1,payload:{cutoff:'2026-12-07T10:00+05:30',basis:'Physical',lines:[{variantId,quantity:10}]}});assert.equal(result.status,200);
  const sales=await Promise.all([1,2].map(()=>call('/W/order',{revision:2,payload:{side:'Sales',party:'Customer',details:{deliveryMode:'Delivery',cashTiming:'At Delivery'},lines:[{variantId,quantity:8,rate:80}]}},'seller')));assert.deepEqual(sales.map(r=>r.status).sort(),[200,409]);
  result=await call('/W');assert.equal(result.body.state.orders.length,1);assert.equal(result.body.state.stock[0].available,2);assert.equal((await call('/X')).body.state.orders.length,0);
  assert.equal((await call('/W/order',{revision:3,payload:{side:'Sales',party:'Customer',details:{deliveryMode:'Delivery',cashTiming:'At Delivery'},lines:[{variantId,quantity:3,rate:80}]}},'seller')).status,409);assert.equal((await call('/W')).body.revision,3);
  await call('/draft/new/workspace',{editors:{Sales:{party:'Unfinished'}}},'seller','PUT');assert.equal((await call('/draft/old/workspace',undefined,'seller')).body,null);assert.equal((await call('/draft/new/workspace')).body,null);assert.equal((await call('/draft/new/workspace',undefined,'seller')).body.draft.editors.Sales.party,'Unfinished');await call('/draft/new/workspace',undefined,'seller','DELETE');assert.equal((await call('/draft/new/workspace',undefined,'seller')).body,null);
 }finally{server?.close();await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();}
});
