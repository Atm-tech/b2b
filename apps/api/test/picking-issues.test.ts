import test from 'node:test';
import assert from 'node:assert/strict';
import {applyStockV2,emptyStockV2,stockOnHand,reservedStock} from '../src/stock-v2.js';
import {changePickIssue} from '../src/picking-issues.js';
import {fifoLots} from '../src/stock-v2-fifo.js';
import {applyStockV2Page} from '../src/stock-v2-pages.js';
const picker:any={id:7,role:'Warehouse Manager',roles:['Warehouse Manager'],fullName:'Picker'};
const reviewer={...picker,id:8,fullName:'Manager'};
function setup(n=10){
 let s=applyStockV2(emptyStockV2(),'variant',{barcode:'001',mrp:100,name:'Biscuit',purchaseRate:50,sellingRate:80},1);
 const variantId=s.variants[0].id;
 s=applyStockV2(s,'opening',{basis:'Physical',cutoff:'2026-11-01',lines:[{variantId,quantity:n}]},1);
 s=applyStockV2(s,'order',{side:'Sales',party:'Shop',lines:[{variantId,quantity:10,rate:80}]},2);
 const orderId=s.orders[0].id,lineId=s.orders[0].lines[0].id;
 s.workClaims=[{id:'job',orderId,actorId:7,actorName:'Picker',claimedAt:new Date().toISOString()}];
 const body={orderId,lineId,workClaimId:'job',kind:'Damage',reason:'Broken seal',photo:'data:image/jpeg;base64,/9j/AA==',quantity:2,replace:0};
 return {s,body,variantId};
}
test('damage holds lots, blocks self-approval, reduces docket and never bills the two damaged pieces',()=>{
 const {s,body,variantId}=setup();
 const {state,report}=changePickIssue(s,'pick-report',body,picker);
 assert.equal(stockOnHand(state,variantId),8);
 assert.equal(fifoLots(state)[0].quantity,8);
 const decision={issueId:report.id,decision:'Approved'};
 assert.throws(()=>changePickIssue(state,'pick-review',decision,picker),/different/);
 const approved=changePickIssue(state,'pick-review',decision,reviewer).state;
 assert.equal(reservedStock(approved,variantId),8);
 assert.throws(()=>changePickIssue(approved,'pick-review',decision,reviewer),/already/);
 const docket=applyStockV2Page(approved,'docket-create',{orderIds:[body.orderId],warehouseId:'W'},picker);
 assert.equal(docket.dockets![0].quantity,8);
 assert.throws(()=>applyStockV2(approved,'dispatch',{orderId:body.orderId,reference:'D',lines:[{lineId:body.lineId,quantity:10}]},7));
 const dispatched=applyStockV2(approved,'dispatch',{orderId:body.orderId,reference:'D',lines:[{lineId:body.lineId,quantity:8}]},7);
 assert.equal(stockOnHand(dispatched,variantId),0);
 assert.equal(dispatched.movements.at(-1)?.quantity,-8);
});
test('replace expired stock from free units only and reject mistaken reports without losing lots',()=>{
 const {s,body,variantId}=setup(12);
 assert.throws(()=>changePickIssue(s,'pick-report',{...body,quantity:3,replace:3},picker),/unreserved/);
 for(const kind of ['Damage','Expired','Short']){
  for(const photo of [undefined,''])assert.equal(changePickIssue(s,'pick-report',{...body,kind,photo},picker).report.photo,false);
 }
 assert.throws(()=>changePickIssue(s,'pick-report',{...body,photo:'invalid'},picker),/JPEG/);
 const {state,report}=changePickIssue(s,'pick-report',{...body,kind:'Expired',replace:2},picker);
 assert.equal(stockOnHand(state,variantId),10);
 const ok=changePickIssue(state,'pick-review',{issueId:report.id,decision:'Approved'},reviewer).state;
 assert.equal(reservedStock(ok,variantId),10);
 const restored=changePickIssue(state,'pick-review',{issueId:report.id,decision:'Rejected',note:'Wrong lot'},reviewer).state;
 assert.equal(fifoLots(restored)[0].quantity,12);
 assert.equal(restored.pickIssues![0].status,'Rejected');
});
test('short picks reduce only the SO after approval and require a valid claim',()=>{
 const {s,body,variantId}=setup();
 assert.throws(()=>changePickIssue(s,'pick-report',body,reviewer),/handling/);
 const {state,report}=changePickIssue(s,'pick-report',{...body,kind:'Short',photo:''},picker);
 assert.equal(reservedStock(state,variantId),10);
 assert.throws(()=>changePickIssue(state,'pick-report',body,picker),/reviewed/);
 const ok=changePickIssue(state,'pick-review',{issueId:report.id,decision:'Approved'},reviewer).state;
 assert.equal(reservedStock(ok,variantId),8);
 assert.equal(stockOnHand(ok,variantId),10);
});
import express from 'express';
import {createStockV2Router} from '../src/stock-v2-routes.js';
test('API holds dispatch until separate review, restricts proof and alerts SM on a shortage',async()=>{
 const {s,body}=setup();let state=s,revision=0,photo='',session:any;
 const alerted:number[]=[];
 const sm={id:9,fullName:'SM',username:'sm',role:'Sales',roles:['Sales'],warehouseIds:['W']};
 const actors:any={picker:{...picker,username:'pick'},reviewer:{...reviewer,username:'verify'},sm,sales:{...sm,id:10,username:'seller'}};
 const db={query:async(sql:string,p:any[]=[])=>{
  if(sql.startsWith('SELECT state,revision'))return {rows:[{state,revision}]};
  if(sql.startsWith('UPDATE stock_v2_workspaces')){state=JSON.parse(p[1]);revision++;}
  if(sql.startsWith('INSERT INTO picking_photos'))photo=p[2];
  if(sql.startsWith('SELECT photo FROM'))return {rows:[{photo}]};
  if(sql.startsWith('INSERT INTO warehouse_pick_sessions'))session=p[0];
  if(sql.includes('FROM users WHERE active=TRUE'))return {rows:Object.values(actors)};
  return {rows:[] as any[]};
 }};
 const app=express();app.use(express.json());app.use('/stock-v2',createStockV2Router({getUser:async token=>actors[token],transaction:async run=>run(db),push:async(id:number)=>{alerted.push(id);}}));
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+(server.address() as any).port+'/stock-v2/W/';
 async function post(token:string,action:string,payload:object){
  const r=await fetch(base+action,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({revision,payload})});
  return {status:r.status,body:await r.json() as any};
 }
 try{
  assert.equal((await post('sales','pick-report',body)).status,403);
  const sent=await post('picker','pick-report',body);
  assert.equal(sent.status,200,sent.body.message);
  assert.equal(session,body.orderId);
  assert.ok(alerted.includes(sm.id));
  const id=state.pickIssues![0].id;
  assert.equal((await fetch(base+'picking-photo/'+id,{headers:{authorization:'Bearer sales'}})).status,403);
  assert.equal((await fetch(base+'picking-photo/'+id,{headers:{authorization:'Bearer reviewer'}})).status,200);
  assert.equal((await post('picker','docket-create',{orderIds:[body.orderId]})).status,409);
  const decision={issueId:id,decision:'Approved'};
  assert.equal((await post('picker','pick-review',decision)).status,409);
  const resolved=await post('reviewer','pick-review',decision);
  assert.equal(resolved.status,200,resolved.body.message);
  assert.equal(state.orders[0].lines[0].cancelled,2);
 }finally{server.close();}
});
