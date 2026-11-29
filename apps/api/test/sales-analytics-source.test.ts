import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createSalesControlsRouter} from '../src/sales-controls-routes.js';
test('SM analytics includes legacy s while personal analytics remains scoped',async()=>{
 for(const username of ['sm','s1','s2','s3','s4']){
  const manager=username==='sm';const user={id:manager?5:Number(username.slice(1)),username,role:'Sales',roles:['Sales']} as any;
  const calls:any[]=[];
  const app=express();app.use('/sales-controls',createSalesControlsRouter({getUser:async()=>user,transaction:async(fn:any)=>fn({query:async(sql:string,params:any[])=>{calls.push(params);return {rows:sql.includes('FROM sales_orders')?[{id:'SO1',salesman_id:manager?9:user.id,quantity:3,total_amount:30,status:'Booked',created_at:'2026-11-20T05:00:00Z'}]:[{id:manager?9:user.id,username:manager?'s':username,full_name:'Sales'}]};}})}));
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  try{const addr=server.address() as any;const response=await fetch(`http://127.0.0.1:${addr.port}/sales-controls/analytics?mode=day&date=2026-11-20`,{headers:{authorization:'Bearer test'}});assert.equal(response.status,200);const body=await response.json();assert.equal(body.current.length,1);assert.equal(body.people[0].username,manager?'s':username);assert.equal(calls.length,2);for(const params of calls){assert.equal(params[0],manager);assert.ok(params[1].includes('s'));assert.equal(params[2],user.id);}}
  finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
 }
});
