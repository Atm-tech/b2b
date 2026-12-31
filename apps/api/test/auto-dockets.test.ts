import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {recoverStagedDeliveries,warehousePicking} from "../src/warehouse-picking.js";
import {emptyStockV2} from "../src/stock-v2.js";

async function fixture(){
 const id="SO2-1", user:any={id:4,role:"Warehouse Manager",roles:[],warehouseIds:["C21"],fullName:"Test"};
 const state:any=emptyStockV2();
 state.orders=[{id,side:"Sales",details:{deliveryMode:"Delivery"},lines:[{id:"a",variantId:"p",quantity:3,fulfilled:0,cancelled:1}]}];
 state.workClaims=[{id:"claim",actorId:4,orderId:id}];
 const workspace={warehouse_id:"C21",state};
 let session:any;
 const events=new Set();
 const db={async query(sql:string,p:any[]=[]){
  if(sql.includes("current_database"))return {rows:[{}]};
  if(sql.includes("SELECT warehouse_id,state"))return {rows:[structuredClone(workspace)]};
  if(sql.includes("SELECT p.*"))return {rows:[{...session,...user}]};
  if(sql.includes("SELECT * FROM warehouse_pick_sessions"))return {rows:session?[session]:[]};
  if(sql.includes("SELECT request_id"))return {rows:events.has(p[1])?[{}]:[]};
  if(sql.includes("INSERT INTO warehouse_pick_sessions")){
   session={order_id:p[0],fingerprint:p[1],version:p[2],owner_id:p[3],progress:JSON.parse(p[5])};
   return {rows:[session]};
  }
  if(sql.includes("INSERT INTO warehouse_pick_events"))events.add(p[1]);
  else if(sql.includes("UPDATE stock_v2_workspaces"))workspace.state=JSON.parse(p[1]);
  else if(!sql.includes("pg_advisory"))throw Error(sql);
  return {rows:[]};
 }};
 const start=await warehousePicking(db,user,id);
 const action=(action:string,version:number)=>({fingerprint:start.fingerprint,version,requestId:randomUUID(),lineId:"a",quantity:2,action});
 await warehousePicking(db,user,id,action("quantity",0));
 const body=action("stage",1);
 return {db,workspace,session,stage:()=>warehousePicking(db,user,id,body)};
}
test("last stage creates only the open quantity and retry is idempotent",async()=>{
 const x=await fixture();
 assert.equal(x.workspace.state.dockets?.length||0,0);
 assert.equal((await x.stage()).docketReady,true);
 assert.equal((await x.stage()).docketReady,true);
 assert.deepEqual(x.workspace.state.dockets.map((d:any)=>[d.status,d.quantity,d.consignmentId]),[["Ready",2,undefined]]);
 assert.equal(x.workspace.state.workClaims.length,0);
 assert.equal(x.workspace.state.movements.length,0);
});
test("historical recovery creates once without a current claim",async()=>{
 const x=await fixture();
 x.session.progress.picks.a.inBay=true;
 x.workspace.state.workClaims=[];
 assert.deepEqual(await recoverStagedDeliveries(x.db),{orders:1,lines:1});
 assert.equal(await recoverStagedDeliveries(x.db),undefined);
 assert.equal(x.workspace.state.dockets.length,1);
});
test("recovery excludes incomplete, changed, held, assigned, self collection and closed orders",async()=>{
 for(const reason of ["incomplete","changed","held","assigned","self","closed","wrong quantity","existing"]){
  const x=await fixture(), s=x.workspace.state;
  x.session.progress.picks.a.inBay=reason!=="incomplete";
  if(reason==="wrong quantity")x.session.progress.picks.a.quantity=1;
  if(reason==="changed")x.session.fingerprint="stale";
  if(reason==="held")s.pickIssues=[{orderId:"SO2-1",status:"Pending"}];
  if(reason==="assigned")s.workClaims[0].actorId=12;
  if(reason==="self")s.orders[0].details.deliveryMode="Self Collection";
  if(reason==="closed")s.orders[0].lines[0].fulfilled=1;
  if(reason==="existing")s.dockets=[{salesOrderId:"a",status:"Ready"}];
  assert.equal((await recoverStagedDeliveries(x.db))?.orders,0,reason);
 }
});
