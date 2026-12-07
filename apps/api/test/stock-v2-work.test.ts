import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import express from 'express';
import {initializeStockV2,createStockV2Router} from '../src/stock-v2-routes.js';
import {emptyStockV2,applyStockV2} from '../src/stock-v2.js';
const url=process.env.STOCK_V2_TEST_DATABASE_URL;
test('one worker owns each SO/PO; other jobs remain available and stale or competing warehouse posts cannot write',{skip:!url},async()=>{
 assert.ok(['localhost','127.0.0.1','::1'].includes(new URL(url!).hostname));const pool=new Pool({connectionString:url}),schema='claims_'+randomUUID().replaceAll('-','');await pool.query(`CREATE SCHEMA ${schema}`);const db=new Pool({connectionString:url,options:'-c search_path='+schema});
 const transaction=async<T>(run:(c:any)=>Promise<T>)=>{const c=await db.connect();try{await c.query('BEGIN');const value=await run(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}};
 const users:any={admin:{id:1,username:'admin',fullName:'Admin',role:'Admin',roles:['Admin']},pradeep:{id:2,username:'pradeep',fullName:'PRADEEP MEENA',role:'Warehouse Manager',roles:['Warehouse Manager'],warehouseIds:['W']},sudhir:{id:3,username:'sudhir',fullName:'SUDHIR YADUWANSHI',role:'Warehouse Manager',roles:['Warehouse Manager'],warehouseIds:['W']},amar:{id:4,username:'amar',fullName:'AMAR',role:'Sales',roles:['Sales'],warehouseIds:['W']},outsider:{id:5,username:'outside',fullName:'Outside',role:'Warehouse Manager',roles:['Warehouse Manager'],warehouseIds:['X']}};
 let server:ReturnType<typeof express.application.listen>|undefined;
 try{
  await db.query("CREATE TABLE warehouses(id TEXT PRIMARY KEY,name TEXT);CREATE TABLE users(id INTEGER PRIMARY KEY);INSERT INTO warehouses VALUES('W','Warehouse'),('X','Other');INSERT INTO users VALUES(1),(2),(3),(4),(5)");await initializeStockV2(db);
  let state=applyStockV2(emptyStockV2(),'variant',{name:'A',barcode:'001',mrp:100,purchaseRate:50,sellingRate:80},1);const variantId=state.variants[0].id;state=applyStockV2(state,'opening',{basis:'Physical',cutoff:'2026-12-08',lines:[{variantId,quantity:10}]},1);for(const side of ['Sales','Purchase'])state=applyStockV2(state,'order',{side,party:'Party',lines:[{variantId,quantity:5,rate:80}]},1);const so=state.orders[0].id,po=state.orders[1].id;await db.query('INSERT INTO stock_v2_workspaces(warehouse_id,state) VALUES($1,$2::jsonb)',['W',JSON.stringify(state)]);
  const app=express();app.use(express.json());app.use('/stock-v2',createStockV2Router({getUser:async token=>users[token]||null,transaction}));server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server!.once('listening',r));const base=`http://127.0.0.1:${(server.address() as any).port}/stock-v2/W`;
  const get=async()=>await (await fetch(base,{headers:{authorization:'Bearer admin'}})).json() as any;
  const call=async(user:string,action:string,payload:any,revision?:number)=>{const r=await fetch(base+'/'+action,{method:'POST',headers:{authorization:'Bearer '+user,'content-type':'application/json'},body:JSON.stringify({revision:revision??(await get()).revision,payload})});return {status:r.status,body:await r.json() as any};};
  assert.equal((await call('amar','work-claim',{orderId:so})).status,403);assert.equal((await call('outsider','work-claim',{orderId:so})).status,403);
  const races=await Promise.all(['pradeep','sudhir'].map(u=>call(u,'work-claim',{orderId:so},0)));assert.deepEqual(races.map(r=>r.status).sort(),[200,409]);const owner=races[0].status===200?'pradeep':'sudhir',other=owner==='pradeep'?'sudhir':'pradeep';let live=await get(),claim=live.state.workClaims.find((c:any)=>c.orderId===so);const firstToken=claim.id;
  assert.equal((await call(other,'work-claim',{orderId:so})).status,409);
  assert.equal((await call(other,'work-claim',{orderId:po})).status,200,'A different PO stays available while the SO is occupied');
  const dispatch={orderId:so,reference:'D1',lines:[{lineId:state.orders[0].lines[0].id,quantity:2}]};
  assert.equal((await call(owner,'dispatch',dispatch)).status,409,'No direct post without an acquired claim token');assert.equal((await call(other,'dispatch',{...dispatch,workClaimId:claim.id})).status,409,'Another person cannot reuse the owner token');
  assert.equal((await call(owner,'dispatch',{...dispatch,workClaimId:claim.id})).status,200);live=await get();assert.equal(live.state.stock[0].onHand,8);assert.ok(live.state.workClaims.some((c:any)=>c.orderId===so),'A partial job stays assigned');
  assert.equal((await call(other,'work-release',{orderId:so,workClaimId:claim.id})).status,409);assert.equal((await call(owner,'work-release',{orderId:so,workClaimId:claim.id})).status,200);
  assert.equal((await call(other,'work-claim',{orderId:so})).status,200);live=await get();claim=live.state.workClaims.find((c:any)=>c.orderId===so);assert.notEqual(claim.id,firstToken);assert.equal((await call(owner,'dispatch',{...dispatch,reference:'STALE',workClaimId:firstToken})).status,409);
  assert.equal((await call(owner,'work-takeover',{orderId:so,workClaimId:claim.id,reason:'Transfer'})).status,403);assert.equal((await call('admin','work-takeover',{orderId:so,workClaimId:claim.id,reason:''})).status,409);
  assert.equal((await call('admin','work-takeover',{orderId:so,workClaimId:claim.id,reason:'Supervisor handover'})).status,200);assert.equal((await call(other,'dispatch',{...dispatch,reference:'OLD-OWNER',workClaimId:claim.id})).status,409);
  live=await get();claim=live.state.workClaims.find((c:any)=>c.orderId===so);assert.equal((await call('admin','dispatch',{...dispatch,reference:'D2',lines:[{lineId:state.orders[0].lines[0].id,quantity:3}],workClaimId:claim.id})).status,200);live=await get();assert.equal(live.state.stock[0].onHand,5);assert.equal(live.state.workClaims.some((c:any)=>c.orderId===so),false,'Completed dispatch releases its job');assert.ok(live.state.workClaims.some((c:any)=>c.orderId===po),'Completing SO preserves the other worker PO');assert.ok(live.state.audit.some((a:any)=>a.action.includes('Supervisor handover')));
 }finally{server?.close();await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();}
});
