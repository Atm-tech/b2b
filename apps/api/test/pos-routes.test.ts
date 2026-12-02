import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createPosRouter} from '../src/pos-routes.js';

/** Transaction fixture: commits become visible atomically to the next request. */
function database(){
 let state:any={users:[],terminals:[{id:'EXH-01',name:'Counter',code:'test'}],points:[{id:'MAIN',name:'Stock'}],stock:{},receipts:[],promotions:[],customers:[],bills:[],audit:[],authSessions:{}};
 let tail=Promise.resolve();
 return {connect:async()=>{let release=()=>{},local:any;return {query:async(sql:string,args?:any[])=>{
  if(sql==='BEGIN'){const previous=tail;tail=new Promise<void>(r=>release=r);await previous;local=structuredClone(state)}
  if(sql.startsWith('SELECT payload'))return {rows:[{payload:local,revision:0}]};
  if(sql.startsWith('UPDATE pos_state'))local=JSON.parse(args![0]);
  if(sql==='COMMIT'){state=local;release()}
  if(sql==='ROLLBACK')release();return {rows:[]};
 },release(){}}},read:()=>structuredClone(state)};
}
test('POS uses isolated sessions, central stock and atomic concurrent checkout',async()=>{
 const db=database(),app=express();let router=createPosRouter(async(username,password)=>username==='owner'&&password==='b2b-test'?{id:1,role:'Admin'}:null,{pool:db as any});app.use('/pos',router);
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const port=(server.address() as any).port;
 const call=async(path:string,body?:any,token?:string,expected=200)=>{const r=await fetch(`http://127.0.0.1:${port}/pos/api/${path}`,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token||'')},body:body?JSON.stringify(body):undefined});const value=await r.json();assert.equal(r.status,expected,JSON.stringify(value));return value};
 try{
  await call('bootstrap',{username:'no',password:'no',name:'Admin',pin:'123456'},undefined,403);
  await call('bootstrap',{username:'owner',password:'b2b-test',name:'Admin',pin:'123456'});
  await call('bootstrap',{username:'owner',password:'b2b-test',name:'Admin',pin:'123456'},undefined,409);
  const admin=(await call('login',{name:'Admin',pin:'123456'})).token;
  await call('users',{name:'Cashier A',pin:'111111'},admin);await call('users',{name:'Cashier B',pin:'222222'},admin);
  await call('users',{name:'Head',role:'head_cashier',pin:'333333'},admin);
  await call('users',{name:'Duplicate Head',role:'head_cashier',pin:'444444'},admin,400);
  await call('terminals',{name:'Counter two'},admin);
  const a=(await call('login',{name:'Cashier A',pin:'111111'})).token,b=(await call('login',{name:'Cashier B',pin:'222222'})).token;
  await call('bind',{terminal:'EXH-01'},a);await call('bind',{terminal:'EXH-02'},b);
  await call('drawer/open',{terminal:'EXH-01',opening:100},admin);await call('drawer/open',{terminal:'EXH-02',opening:100},admin);
  await call('session/open',{opening:100},a);await call('session/open',{opening:100},b);
  const product=(await call('products?q=exhibition-2',undefined,admin)).products.find((p:any)=>p.id==='exhibition-2');assert(product);
  await call('stock',{point:'MAIN',items:[{id:product.id,qty:1}],reference:'Test receipt'},a,403);
  await call('stock',{point:'MAIN',items:[{id:product.id,qty:1}],reference:'Test receipt'},admin);
  const sale=(requestId:string)=>({requestId,point:'MAIN',items:[{id:product.id,qty:1}],payments:[{method:'CASH',amount:product.price}]});
  const results=await Promise.all([fetch(`http://127.0.0.1:${port}/pos/api/checkout`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+a},body:JSON.stringify(sale('sale-a'))}),fetch(`http://127.0.0.1:${port}/pos/api/checkout`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+b},body:JSON.stringify(sale('sale-b'))})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(db.read().bills.length,1);assert.equal(db.read().stock['MAIN|'+product.id],0);
  const winner=results[0].status===200?a:b,key=results[0].status===200?'sale-a':'sale-b';const bill=await call('checkout',sale(key),winner);assert.equal(bill.id,db.read().bills[0].id);
  assert(!JSON.stringify(db.read().authSessions).includes(admin),'Raw tokens must not be stored');
  // Reconstruct router as a deployment/restart would; token remains in POS DB.
  const renewed=express();renewed.use('/pos',createPosRouter(async()=>null,{pool:db as any}));const restarted=renewed.listen(0,'127.0.0.1');await new Promise<void>(resolve=>restarted.once('listening',resolve));const state=await fetch(`http://127.0.0.1:${(restarted.address() as any).port}/pos/api/state`,{headers:{Authorization:'Bearer '+a}});assert.equal(state.status,200);await new Promise<void>(resolve=>restarted.close(()=>resolve()));
  await call('logout',{},a);await call('state',undefined,a,401);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()))}
});
