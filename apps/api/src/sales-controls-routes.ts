import {smApprovalNotifications} from './sm-approvals.js';
import {strictStockMode} from "./stock-policy.js";
import { listSpecialPrices,publishSpecialPrice,stopSpecialPrice } from "./sales-special-prices.js";
import express from "express";
import { randomUUID } from "node:crypto";
import { salesComparisonRanges } from "./sales-comparison.js";
import { salesStatusReport } from "./sales-status.js";
import { isManagedSalesAccount,isStockControlledSalesAccount,isSalesTeamManager,scopeSalesTeamSnapshot,type AppUser } from "@aapoorti-b2b/domain";
import type { PoolClient } from "pg";
import { saveCartHold,createSalesRequest,decideSalesRequest,salesAvailable,lockSalesStock,releaseCartHold,salesHeldByProduct,stockRequestHome,remindStockRequest,pauseStockReminder,cancelStockRequest,resumeStockRequest,closeStockFollowup } from "./sales-controls.js";
type C=Pick<PoolClient,"query">;
type Dependencies={push?:(userId:number,title:string,body:string,url:string)=>Promise<void>;getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(c:C)=>Promise<T>)=>Promise<T>};
export function salesTeamResponseBoundary(getUser:Dependencies['getUser'],transaction:Dependencies['transaction']):express.RequestHandler{return async(req,res,next)=>{
 const token=req.headers.authorization?.replace(/^Bearer /,'');if(!token){next();return;}
 try{const user=await getUser(token);if(isManagedSalesAccount(user)){
  const json=res.json.bind(res);res.json=((body:any)=>{if(body&&Array.isArray(body.salesOrders)&&body.metrics){const scoped=scopeSalesTeamSnapshot(body,user);scoped.metrics={...scoped.metrics,partyCount:scoped.counterparties.length,activeUsers:scoped.users.length,pendingPurchasePayments:0,partialReceipts:0,flaggedReceipts:0,pendingSalesPayments:scoped.ledgerEntries.filter((r:any)=>r.pendingAmount>0).length,openSalesOrders:scoped.salesOrders.filter((r:any)=>!['Delivered','Closed','Cancelled'].includes(r.status)).length,liveDeliveryTasks:0};return json(scoped);}return json(body);}) as typeof res.json;
  // Detailed permissions are intentionally limited to B2B sales until finalized.
  const managerOperations=isSalesTeamManager(user)&&((req.method==='GET'&&/^\/(?:collection-desk(?:\/|$)|delivery-exceptions(?:\/|$)|whatsapp\/(?:finance|packing-reviews)(?:\/|$))/.test(req.path))||(req.method==='POST'&&/^\/(?:collection-desk(?:\/|$)|delivery-exceptions(?:\/|$)|whatsapp\/(?:finance|packing-reviews)(?:\/|$))/.test(req.path)));
  const invoiceRead = req.method === 'GET' && /^\/counterparties\/[^/]+\/invoice$/.test(req.path);
 const allowed = invoiceRead || /^\/stock-v2(?:\/|$)/.test(req.path) || /^\/workflow-channel\/(?:states?|select|takeover|history|resolve)$/.test(req.path) || managerOperations || (req.method==='GET'&&req.path==='/collection-desk/staff') || (req.method==='GET' && /^\/(?:sales-return-transfers(?:\/|$)|bill-qr(?:\/|$)|snapshot|sales-controls(?:\/|$)|push\/config|guides(?:\/|$)|health)/.test(req.path))
    || (req.method==='POST' && /^\/(?:sales-return-transfers(?:\/|$)|auth\/logout|sales-orders(?:\/cart)?$|sales-controls(?:\/|$)|counterparties$|sales-returns$|payments$|payments\/upload-proof$|returns\/upload-proof$|notes$|push\/subscription$)/.test(req.path))
    || (req.method==='PATCH' && /^\/(?:sales-orders\/[^/]+|counterparties\/[^/]+)$/.test(req.path))
    || (['PUT','DELETE'].includes(req.method) && /^\/sales-controls\/carts\//.test(req.path));
  if(req.method==='POST'&&['/payments','/sales-returns','/notes'].includes(req.path)){
    const target=req.path==='/notes'?req.body?.entityId:req.body?.linkedOrderId;
    if(req.path!=='/notes'||req.body?.entityType==='Sales Order'){
      const own=target?await transaction(async c=>{const rows=(await c.query('SELECT salesman_id FROM sales_orders WHERE id=$1 OR cart_id=$1',[target])).rows;return rows.length>0&&rows.every(row=>Number(row.salesman_id)===user!.id);}):false;
      if(!own||(req.path==='/payments'&&req.body?.side!=='Sales')){res.status(403).json({message:'Use one of your own sales orders for this action.'});return;}
    }
  }
  if(!allowed){console.warn('Sales access denied',{username:user!.username,method:req.method,path:req.path});res.status(403).json({message:'This account is limited to B2B Sales. Ask SM for access.'});return;}
 }next();}catch{res.status(503).json({message:'Unable to verify sales access.'});}
};}
export function createSalesControlsRouter(deps:Dependencies){
 const router=express.Router();router.use(async(req,res,next)=>{try{const u=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');const demandRead=Boolean(u&&(u.roles?.length?u.roles:[u.role]).includes('Purchaser')&&req.method==='GET'&&req.path==='/demand');if(!u||(!isStockControlledSalesAccount(u)&&!demandRead)){res.status(403).json({message:'Use a B2B salesperson or SM login.'});return;}res.locals.user=u;res.setHeader('Cache-Control','no-store');next();}catch{res.status(503).json({message:'Unable to verify sales login.'});}});
 const run=(fn:(c:C,u:AppUser,req:express.Request)=>Promise<unknown>,after?:(result:any,u:AppUser)=>Promise<void>):express.RequestHandler=>async(req,res)=>{try{const result=await deps.transaction(c=>fn(c,res.locals.user,req));res.json(result);if(after)void after(result,res.locals.user).catch(()=>console.warn('Stock request push delivery failed. The request remains visible in Stock Approvals.'));}catch(error){res.status(409).json({message:error instanceof Error?error.message:'Sales action failed.'});}};
 const managers=async(title:string,body:string)=>{const push=deps.push;if(!push)return;const people=await deps.transaction(async c=>(await c.query("SELECT id FROM users WHERE active=TRUE AND LOWER(username)='sm'",[])).rows);await Promise.all(people.map(p=>push(Number(p.id),title,body,'/?stockRequests=1')));};
 router.get('/policy',run(async()=>({strictStock:strictStockMode()})));
 router.get('/approval-notifications',(req,res,next)=>{if(!isSalesTeamManager(res.locals.user)){res.status(403).json({message:'Only SM can view the approval inbox.'});return;}next();},run((c,_u,req)=>smApprovalNotifications(c,req.query.page?Number(req.query.page):1)));
 router.get('/status',run((c,u,req)=>salesStatusReport(c,u,req.query.person?Number(req.query.person):undefined,{page:req.query.page?Number(req.query.page):1,filter:String(req.query.filter||'pending'),search:String(req.query.search||'')})));
 router.get('/analytics',run(async(c,u,req)=>{
  const ranges=salesComparisonRanges(String(req.query.mode||'day'),String(req.query.date||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})));
  const person=req.query.person?Number(req.query.person):null;
  if(person!==null&&(!Number.isSafeInteger(person)||(!isSalesTeamManager(u)&&person!==u.id)))throw Error('Choose an allowed salesperson.');
  const rows=(await c.query(`SELECT so.id,so.cart_id,so.salesman_id,so.quantity,so.total_amount,so.status,so.created_at,u.full_name AS salesman_name
    FROM sales_orders so JOIN users u ON u.id=so.salesman_id
    WHERE (($1 AND u.username=ANY($2)) OR (NOT $1 AND so.salesman_id=$3)) AND ($4::bigint IS NULL OR so.salesman_id=$4)
    AND ((so.created_at >= $5::timestamptz AND so.created_at < $6::timestamptz) OR (so.created_at >= $7::timestamptz AND so.created_at < $8::timestamptz))
    ORDER BY so.created_at,so.id`,[isSalesTeamManager(u),['s','s1','s2','s3','s4','amar','ashish','gaurav','sachin','sm'],u.id,person,ranges.currentStart,ranges.currentEnd,ranges.previousStart,ranges.previousEnd])).rows;
  const map=(row:any)=>({id:row.id,cartId:row.cart_id,salesmanId:Number(row.salesman_id),salesmanName:row.salesman_name,quantity:Number(row.quantity),totalAmount:Number(row.total_amount),status:row.status,createdAt:new Date(row.created_at).toISOString()});
  const people=(await c.query('SELECT id,username,full_name FROM users WHERE active=TRUE AND (($1 AND username=ANY($2)) OR (NOT $1 AND id=$3)) ORDER BY username',[isSalesTeamManager(u),['s','s1','s2','s3','s4','amar','ashish','gaurav','sachin','sm'],u.id])).rows.map(row=>({id:Number(row.id),username:row.username,fullName:row.full_name}));
  return {ranges,people,current:rows.filter(row=>new Date(row.created_at).getTime()>=Date.parse(ranges.currentStart)).map(map),previous:rows.filter(row=>new Date(row.created_at).getTime()<Date.parse(ranges.currentStart)).map(map)};
 }));
 router.get('/special-prices',run((c,u)=>listSpecialPrices(c,u)));
 router.post('/special-prices',run((c,u,req)=>publishSpecialPrice(c,u,req.body)));
 router.post('/special-prices/:id/stop',run((c,u,req)=>stopSpecialPrice(c,u,String(req.params.id))));
 router.put('/carts/:id',run((c,u,req)=>saveCartHold(c,u,{id:String(req.params.id),version:req.body.version,lines:req.body.lines})));
 router.get('/carts/:id',run(async(c,u,req)=>{const row=(await c.query('SELECT * FROM sales_cart_holds WHERE id=$1 AND owner_id=$2',[req.params.id,u.id])).rows[0];return row||null;}));
 router.get('/availability',run(async(c,u,req)=>{
  const id=typeof req.query.cart==='string'?req.query.cart:undefined;
  const own=id?(await c.query('SELECT owner_id,lines,state,expires_at FROM sales_cart_holds WHERE id=$1',[id])).rows[0]:null;
  if(own&&Number(own.owner_id)!==u.id)throw Error('This cart belongs to another salesperson.');
  const inventory=(await c.query('SELECT warehouse_id,product_sku,SUM(quantity_available) physical FROM inventory_lots GROUP BY warehouse_id,product_sku')).rows;
  const held=await salesHeldByProduct(c);const heldMap=new Map(held.map(row=>[JSON.stringify([row.warehouse_id,row.product_sku]),Number(row.quantity)]));
  const ownLines=own?.state==='Draft'&&new Date(own.expires_at).getTime()>Date.now()?own.lines:[];
  return inventory.map(key=>{const free=Number(key.physical)-(heldMap.get(JSON.stringify([key.warehouse_id,key.product_sku]))||0);const mine=ownLines.find((line:any)=>line.warehouseId===key.warehouse_id&&line.productSku===key.product_sku)?.quantity||0;return {warehouseId:key.warehouse_id,productSku:key.product_sku,available:Math.max(0,free),availableForCart:Math.max(0,free+Number(mine))};});
 }));
 router.delete('/carts/:id',run((c,u,req)=>releaseCartHold(c,u,String(req.params.id))));
 router.post('/requests',run((c,u,req)=>createSalesRequest(c,u,req.body.kind,String(req.body.target||''),req.body.payload,String(req.body.reason||''),req.body.bookingContext),async(row,u)=>{if(!row.reused)await managers('Additional stock requested',u.username+' needs additional stock approval. Open Stock Approvals to review the demand.');}));
 router.post('/requests/:id/decision',run((c,u,req)=>decideSalesRequest(c,u,String(req.params.id),req.body.decision,String(req.body.note||'')),async row=>{if(deps.push)await deps.push(Number(row.owner_id),'Stock request '+row.status.toLowerCase(),row.status==='Approved'?'Your stock request is approved. Open Stock Approvals and select Proceed to book.':'SM declined this stock request. Open Stock Approvals to review the decision.','/?stockRequests=1');}));
 router.get('/demand',run((c,u,req)=>stockRequestHome(c,u,req.query.page?Number(req.query.page):1,req.query.history==='true',true)));
 router.get('/stock-requests',run((c,u,req)=>stockRequestHome(c,u,req.query.page?Number(req.query.page):1,req.query.history==='true')));
 router.post('/stock-requests/:id/remind',run((c,u,req)=>remindStockRequest(c,u,String(req.params.id)),async(_row,u)=>managers('Stock follow-up reminder',u.username+' is waiting for a stock / purchase decision. Review the request in Stock Approvals.')));
 router.post('/stock-requests/:id/pause',run((c,u,req)=>pauseStockReminder(c,u,String(req.params.id),String(req.body.note||''))));
 router.post('/stock-requests/:id/close-followup',run((c,u,req)=>closeStockFollowup(c,u,String(req.params.id),String(req.body.note||''))));
 router.post('/stock-requests/:id/reopen-followup',run((c,u,req)=>closeStockFollowup(c,u,String(req.params.id),String(req.body.note||''),true)));
 router.post('/stock-requests/:id/cancel',run((c,u,req)=>cancelStockRequest(c,u,String(req.params.id))));
 router.get('/stock-requests/:id/resume',run((c,u,req)=>resumeStockRequest(c,u,String(req.params.id))));
 router.post('/watch',run(async(c,u,req)=>{const {warehouseId,productSku,quantity}=req.body;if(typeof warehouseId!=='string'||typeof productSku!=='string'||!Number.isFinite(quantity)||quantity<=0)throw Error('Choose a product, warehouse and positive quantity.');await c.query('INSERT INTO sales_stock_watches(id,owner_id,warehouse_id,product_sku,quantity) VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner_id,warehouse_id,product_sku) DO UPDATE SET quantity=$5,notified=FALSE',[randomUUID(),u.id,warehouseId,productSku,quantity]);return {ok:true};}));
 router.get('/activity',run(async(c,u,req)=>{
  const manager=isSalesTeamManager(u);
  const requests=(await c.query("SELECT r.*,u.username AS requester FROM sales_control_requests r JOIN users u ON u.id=r.owner_id WHERE ($1 OR r.owner_id=$2) AND ($3::text IS NULL OR r.id::text=$3) ORDER BY r.created_at DESC LIMIT 100",[manager,u.id,req.query.requestId?String(req.query.requestId):null])).rows;
  const watches=(await c.query('SELECT * FROM sales_stock_watches WHERE owner_id=$1',[u.id])).rows;
  const availability=[];for(const watch of watches){const available=await salesAvailable(c,watch.warehouse_id,watch.product_sku);if(available>=Number(watch.quantity)){await c.query('UPDATE sales_stock_watches SET notified=TRUE WHERE id=$1',[watch.id]);availability.push({...watch,available});}}
  const holds=(await c.query("SELECT id,owner_id,lines,expires_at,state,order_id FROM sales_cart_holds WHERE ($1 OR owner_id=$2) AND (state='Draft' AND expires_at>NOW() AND jsonb_array_length(lines)>0) ORDER BY updated_at DESC",[manager,u.id])).rows;
  const events=(await c.query("SELECT id,actor_id,actor_username,action,target,at FROM sales_control_events WHERE ($1 OR actor_id=$2) ORDER BY at DESC LIMIT 50",[manager,u.id])).rows;
  return {requests,availability,holds,events,strictStock:strictStockMode(),specialPrices:await listSpecialPrices(c,u)};
 }));return router;
}
