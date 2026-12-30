import {changePickIssue} from './picking-issues.js';
import {assertWarehousePickingReady} from './warehouse-picking.js';
import {fifoLots} from './stock-v2-fifo.js';
import {applyStockV2Page,returnPending} from './stock-v2-pages.js';
import {changeStockWork,assertStockWork,workOrderId,releaseCompletedStockWork} from './stock-v2-work.js';
import express from 'express';
import {isSalesTeamManager,stockRateReference,stockRateSpread,type AppUser} from '@aapoorti-b2b/domain';
import { assignOrderNumbers, applyStockV2, emptyStockV2, stockOnHand, reservedStock, orderLedger, type StockV2 } from './stock-v2.js';

type Db={query:(sql:string,params?:any[])=>Promise<{rows:any[]}>};
type Deps={push?:(userId:number,title:string,body:string,url:string)=>Promise<void>;getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(db:Db)=>Promise<T>)=>Promise<T>};
export async function initializeStockV2(db:Db){await db.query(`CREATE TABLE IF NOT EXISTS picking_photos(id TEXT PRIMARY KEY,warehouse_id TEXT NOT NULL,photo TEXT NOT NULL); CREATE TABLE IF NOT EXISTS stock_v2_workspaces (
 warehouse_id TEXT PRIMARY KEY REFERENCES warehouses(id), state JSONB NOT NULL, revision INTEGER NOT NULL DEFAULT 0
); CREATE TABLE IF NOT EXISTS stock_v2_drafts (
 user_id INTEGER NOT NULL REFERENCES users(id), version TEXT NOT NULL CHECK(version IN ('old','new')), warehouse_id TEXT NOT NULL DEFAULT '',
 draft JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(user_id,version,warehouse_id)
)`);}
const rights:Record<string,string[]>={
 'pick-report':['Warehouse Manager','Admin'],'pick-review':['Warehouse Manager','Admin'],
 'purchase-return':['Admin','Purchaser','Warehouse Manager','Accounts'],
 'workspace-note':['Admin','Sales','Purchaser','Accounts','Warehouse Manager','Delivery','Out Delivery','In Delivery','Collection Agent'],
 'variant-update':['Admin','Accounts','Purchaser'],'variant-delete':['Admin'],'special-price':['Sales'],'special-price-stop':['Sales'],
 'bundle-tag':['Admin','Warehouse Manager','Delivery Manager'],'bundle-handover':['Admin','Warehouse Manager'],
 'order-ready':['Admin','Warehouse Manager'],'docket-create':['Admin','Warehouse Manager'],'consignment':['Admin','Warehouse Manager','Delivery Manager'],'bundle-add':['Admin','Warehouse Manager','Delivery Manager'],'delivery-merge':['Admin','Delivery Manager'],
 'party-advance':['Admin','Accounts'],'delivery-task':['Admin','Accounts','Warehouse Manager','Delivery Manager'],'delivery-check':['Out Delivery','Delivery','Collection Agent'],'delivery-update':['Admin','Warehouse Manager','Delivery Manager','Delivery','In Delivery','Out Delivery','Collection Agent'],'order-note':['Admin','Sales','Collection Agent'],
 'order-update':['Admin','Sales','Purchaser'],'collector':['Admin','Sales'],'return-request':['Admin','Sales','Out Delivery','Collection Agent'],'return-decision':['Sales'],'return-receive':['Admin','Warehouse Manager'],'return-discrepancy':['Admin','Warehouse Manager'],'payment-update':['Admin','Accounts','Collection Agent','Sales','Purchaser'],
 'work-claim':['Purchaser','Accounts','Admin','Warehouse Manager','In Delivery','Out Delivery','Delivery Manager'],'work-release':['Purchaser','Accounts','Admin','Warehouse Manager','In Delivery','Out Delivery','Delivery Manager'],'work-takeover':['Admin'],
 variant:['Admin','Accounts','Purchaser'],'catalog-import':['Admin','Accounts','Purchaser'],opening:['Admin','Accounts'],order:['Admin','Purchaser','Sales'],
 receipt:['Admin','Warehouse Manager','In Delivery','Delivery Manager'],dispatch:['Admin','Warehouse Manager','Out Delivery','Delivery Manager'],
 bill:['Admin','Accounts'],'cheque-request':['Admin','Accounts','Collection Agent','Sales','Out Delivery','Delivery'],'cheque-decision':['Sales'],
 payment:['Admin','Accounts','Collection Agent','Sales','Purchaser','Out Delivery','Delivery'],'payment-review':['Admin','Accounts'],
 cancel:['Admin','Sales','Purchaser'],return:['Admin','Warehouse Manager','Accounts'],shortage:['Admin','Warehouse Manager','Accounts','Sales'],'stock-request':['Admin','Sales'],'stock-request-cancel':['Admin','Sales'],'stock-request-decision':['Sales']
};
const roles=(u:AppUser)=>new Set([u.role,...u.roles||[]]);
const has=(u:AppUser,list:string[])=>list.some(r=>roles(u).has(r as any));
function canWarehouse(u:AppUser,id:string){return has(u,['Admin','Accounts','Data Analyst'])||!u.warehouseIds?.length||u.warehouseIds.includes(id);}
async function assignedReturnParties(db:Db,u:AppUser):Promise<{id:string;name:string}[]>{
 if(!has(u,['Sales'])||isSalesTeamManager(u))return [];
 return (await db.query("SELECT DISTINCT p.id,p.name FROM whatsapp_retailers wr JOIN counterparties p ON p.id=wr.counterparty_id WHERE wr.active=TRUE AND wr.salesman_id=$1 AND p.type='Shop'",[u.id])).rows;
}

async function visibleState(s:StockV2,u:AppUser,db:Db){
 assignOrderNumbers(s.orders);
 const full=has(u,['Admin','Accounts','Data Analyst','Warehouse Manager','Delivery Manager','In Delivery','Out Delivery']);
 const assignedSales=new Set((s.deliveryTasks||[]).filter(t=>t.side==='Sales'&&t.assignedTo===u.username&&has(u,['Delivery','Collection Agent'])).flatMap(t=>t.routeStops.map(stop=>stop.orderId)));
 const orders=full?s.orders:s.orders.filter(o=>o.createdBy===u.id||(o.side==='Sales'&&assignedSales.has(o.id))||(o.side==='Sales'&&(isSalesTeamManager(u)||(has(u,['Collection Agent'])&&o.collectorUsername===u.username.toLowerCase()))));
 const ids=new Set(orders.map(o=>o.id));
 const result={...s,orders,chequeRequests:(s.chequeRequests||[]).filter(r=>ids.has(r.orderId)&&(isSalesTeamManager(u)||r.requesterId===u.id)),stockRequests:(s.stockRequests||[]).filter(r=>r.createdBy===u.id||isSalesTeamManager(u)||(has(u,['Purchaser'])&&['Approved','Used'].includes(r.status))),shortages:(s.shortages||[]).filter(c=>ids.has(c.orderId)),movements:full?s.movements:s.movements.filter(m=>m.orderId&&ids.has(m.orderId)),bills:s.bills.filter(b=>ids.has(b.orderId)),payments:s.payments.filter(p=>ids.has(p.orderId)||(full&&!p.orderId)),audit:full?s.audit:s.audit.filter(a=>a.actor===u.id),imports:[]};
 const authors=[...new Set(result.stockRequests.map(r=>r.createdBy))];
 const names=new Map<number,string>();
 if(authors.length){
  const people=await db.query('SELECT id,full_name FROM users WHERE id=ANY($1::bigint[])',[authors]);
  for(const person of people.rows)names.set(Number(person.id),person.full_name);
 }
 const stockRequests=result.stockRequests.map(r=>({...r,salesmanName:names.get(Number(r.createdBy))||'Name unavailable'}));
 result.variants=s.variants.map(v=>({...v,suggestedRate:stockRateReference(v.purchaseRate),spreadAmount:stockRateSpread(v.purchaseRate,v.sellingRate).amount,spreadPercent:stockRateSpread(v.purchaseRate,v.sellingRate).percent,purchaseRate:has(u,['Admin','Accounts','Purchaser','Data Analyst','Sales'])?v.purchaseRate:0}));
 const returnParties=await assignedReturnParties(db,u);
 return {...result,pickIssues:has(u,['Admin','Warehouse Manager'])||isSalesTeamManager(u)?s.pickIssues||[]:[],returnParties,stockRequests,fifoLots:fifoLots(s).map(l=>({...l,unitCost:has(u,['Admin','Accounts','Purchaser','Data Analyst'])?l.unitCost:undefined})),notes:(s.notes||[]).filter(n=>full||n.createdBy===u.fullName||ids.has(n.entityId)&&n.visibility==='Operational'),specialPrices:(s.specialPrices||[]).filter(p=>isSalesTeamManager(u)||!p.targetIds.length||p.targetIds.includes(u.id)),dockets:full?s.dockets||[]:[],consignments:full?s.consignments||[]:[],deliveryTasks:(s.deliveryTasks||[]).filter(t=>full||t.assignedTo===u.username),returnHandovers:(s.returnHandovers||[]).filter(r=>ids.has(r.orderId)||r.ownerId===u.id),workClaims:(s.workClaims||[]).filter(c=>ids.has(c.orderId)),stock:s.variants.map(v=>({variantId:v.id,onHand:stockOnHand(s,v.id),reserved:reservedStock(s,v.id),available:Math.max(0,stockOnHand(s,v.id)-reservedStock(s,v.id)),blocked:(s.pickIssues||[]).filter(r=>r.sku===v.id&&r.status!=='Rejected'&&r.kind!=='Short').reduce((n,r)=>n+r.quantity,0)+s.movements.filter(m=>m.variantId===v.id&&m.kind==='Sales return'&&m.condition&&m.condition!=='Normal').reduce((n,m)=>n+m.quantity,0),backordered:Math.max(0,reservedStock(s,v.id)-stockOnHand(s,v.id))})),ledger:orders.map(o=>({orderId:o.id,...orderLedger(s,o)}))};
}
export function createStockV2Router(deps:Deps){
 const router=express.Router();router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
 router.use(async(req,res,next)=>{try{const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!user){res.status(401).json({message:'Sign in first.'});return;}
 if(!has(user,Object.values(rights).flat().concat('Data Analyst'))){res.status(403).json({message:'Your role cannot access New operations.'});return;}res.locals.user=user;next();}catch{res.status(503).json({message:'Unable to verify access.'});}});
 router.get('/warehouses',async(_req,res)=>{try{const u=res.locals.user as AppUser;res.json(await deps.transaction(async db=>(await db.query('SELECT id,name FROM warehouses ORDER BY name')).rows.filter(w=>canWarehouse(u,w.id))));}catch{res.status(503).json({message:'Unable to load warehouses.'});}});
 router.get('/request-summary',async(_req,res)=>{const u=res.locals.user as AppUser;if(!isSalesTeamManager(u)){res.status(403).json({message:'Only SM can view the approval summary.'});return;}try{const warehouses=await deps.transaction(async db=>(await db.query('SELECT warehouse_id,state FROM stock_v2_workspaces')).rows.filter(r=>canWarehouse(u,r.warehouse_id)).map(r=>({warehouseId:r.warehouse_id,urgent:(r.state.stockRequests||[]).filter((q:any)=>q.status==='Pending'&&q.urgentAt).map((q:any)=>({id:q.id,at:q.urgentAt})),shortages:(r.state.shortages||[]).filter((q:any)=>q.status==='Reported').length,pending:(r.state.stockRequests||[]).filter((q:any)=>q.status==='Pending').length+(r.state.shortages||[]).filter((q:any)=>q.status==='Reported').length})).filter(r=>r.pending>0));res.json({pending:warehouses.reduce((n,w)=>n+w.pending,0),warehouses});}catch{res.status(503).json({message:'Unable to load purchase requests.'});}});
 router.get('/draft/:version/:warehouse',async(req,res)=>{try{if(!['old','new'].includes(req.params.version as string))throw Error('Invalid version.');res.json(await deps.transaction(async db=>(await db.query('SELECT draft,updated_at FROM stock_v2_drafts WHERE user_id=$1 AND version=$2 AND warehouse_id=$3',[res.locals.user.id,req.params.version,req.params.warehouse])).rows[0]||null));}catch{res.status(400).json({message:'Unable to load draft.'});}});
 router.put('/draft/:version/:warehouse',async(req,res)=>{try{if(!['old','new'].includes(req.params.version as string)||JSON.stringify(req.body).length>500000)throw Error('Draft too large or invalid version.');await deps.transaction(db=>db.query('INSERT INTO stock_v2_drafts(user_id,version,warehouse_id,draft) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(user_id,version,warehouse_id) DO UPDATE SET draft=EXCLUDED.draft,updated_at=now()',[res.locals.user.id,req.params.version,req.params.warehouse,JSON.stringify(req.body)]));res.json({ok:true});}catch(e){res.status(400).json({message:e instanceof Error?e.message:'Draft not saved.'});}});
 router.delete('/draft/:version/:warehouse',async(req,res)=>{try{await deps.transaction(db=>db.query('DELETE FROM stock_v2_drafts WHERE user_id=$1 AND version=$2 AND warehouse_id=$3',[res.locals.user.id,req.params.version,req.params.warehouse]));res.json({ok:true});}catch{res.status(503).json({message:'Draft not removed.'});}});
 router.get('/:warehouse/picking-photo/:id',async(req,res)=>{
  const u=res.locals.user as AppUser,w=String(req.params.warehouse);
  if(!canWarehouse(u,w)||(!has(u,['Admin','Warehouse Manager'])&&!isSalesTeamManager(u))){res.sendStatus(403);return;}
  try{
   const row=await deps.transaction(async db=>(await db.query('SELECT photo FROM picking_photos WHERE id=$1 AND warehouse_id=$2',[req.params.id,w])).rows[0]);
   if(!row){res.sendStatus(404);return;}
   res.setHeader('Cache-Control','no-store');res.json({photo:row.photo});
  }catch{res.sendStatus(503);}
 });
 router.get('/:warehouse',async(req,res)=>{try{const u=res.locals.user as AppUser,w=req.params.warehouse as string;if(!canWarehouse(u,w)){res.status(403).json({message:'Warehouse access denied.'});return;}
 res.json(await deps.transaction(async db=>{const row=(await db.query('SELECT state,revision FROM stock_v2_workspaces WHERE warehouse_id=$1',[w])).rows[0];return {state:await visibleState(row?.state||emptyStockV2(),u,db),revision:row?.revision||0};}));}catch{res.status(503).json({message:'Unable to load New version.'});}});
 router.post('/:warehouse/:action',async(req,res)=>{try{
  const u=res.locals.user as AppUser,w=req.params.warehouse as string,action=req.params.action as string;
  if(!canWarehouse(u,w)||!rights[action]||!has(u,rights[action])){res.status(403).json({message:'You cannot perform this operation in this warehouse.'});return;}
  const alerts:{id:number;body:string;picking?:boolean;shortage?:boolean}[]=[];
  const result=await deps.transaction(async db=>{
   await db.query('INSERT INTO stock_v2_workspaces(warehouse_id,state) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING',[w,JSON.stringify(emptyStockV2())]);
   const row=(await db.query('SELECT state,revision FROM stock_v2_workspaces WHERE warehouse_id=$1 FOR UPDATE',[w])).rows[0];
   if(req.body.revision!==row.revision)throw Error('Records changed. Refresh and review before posting again.');
   const payload=req.body.payload||{};
   if(action==='return-request'&&isSalesTeamManager(u))throw Error('SM reviews returns. Submit from the salesperson account.');const s=row.state as StockV2;
   if(['stock-request-decision','return-decision','special-price','special-price-stop'].includes(action)&&!isSalesTeamManager(u))throw Error('Only the SM login can approve or decline purchase requests.');
   if(['order-update','collector','order-note','return-request','purchase-return'].includes(action)&&!has(u,['Admin'])&&!isSalesTeamManager(u)){const o=s.orders.find(o=>o.id===(action==="return-request"?payload.linkedOrderId:payload.orderId||payload.linkedOrderId));const collectorAccess=(action==='order-note'||(action==='return-request'&&!has(u,['Sales'])))&&o?.collectorUsername===u.username;
   if(!o||(o.createdBy!==u.id&&!collectorAccess))throw Error('Only your own or assigned orders may be changed.');}
   if(action==='order-update'&&!has(u,['Admin'])){const o=s.orders.find(o=>o.id===payload.orderId);if(!o||!has(u,o.side==='Sales'?['Sales']:['Purchaser']))throw Error('Your role cannot amend this order type.');}
   if(action==='return'&&returnPending(s,payload.movementId)>0)throw Error('An approved or pending return already holds this dispatch balance. Use its return handover.');
   if(action==='order'&&payload.side==='Sales'){
     if(!['In Hand','At Delivery','Later'].includes(payload.details?.cashTiming))throw Error('Select cash timing.');
     if(!['Delivery','Self Collection'].includes(payload.details?.deliveryMode))throw Error('Select delivery mode.');
   }
   if(action==='order'&&!has(u,['Admin'])&&!has(u,payload.side==='Sales'?['Sales']:['Purchaser']))throw Error('Your role cannot create this order type.');
   if(['order','collector'].includes(action)&&payload.collectorUsername){const found=(await db.query("SELECT id FROM users WHERE active=TRUE AND lower(username)=$1 AND (role=ANY($2) OR roles_json ?| $2)",[String(payload.collectorUsername).trim().toLowerCase(),['Collection Agent','Delivery','Out Delivery']])).rows[0];if(!found)throw Error('Choose an active collection / outbound staff login.');}
   if(action==='workspace-note'&&!has(u,['Admin','Accounts','Warehouse Manager'])){const order=s.orders.find(o=>o.id===payload.entityId||o.lines.some(l=>l.id===payload.entityId));if(order&&order.createdBy!==u.id&&order.collectorUsername!==u.username)throw Error('Choose your own or assigned order.');}
   if(action==='special-price'&&payload.targetIds?.length){const team=(await db.query("SELECT id FROM users WHERE active=TRUE AND (role='Sales' OR roles_json ? 'Sales')")).rows;if(payload.targetIds.some((id:number)=>!team.some(r=>Number(r.id)===id)))throw Error('Choose active salespeople.');}
   if(action==='party-advance'&&!(await db.query("SELECT id FROM counterparties WHERE id=$1 AND type='Supplier'",[payload.supplierId])).rows.length)throw Error('Choose an existing supplier.');
   if(['docket-create','consignment','bundle-add','bundle-tag','bundle-handover'].includes(action))payload.warehouseId=w;
   if(action==='bundle-tag'&&!(await db.query("SELECT id FROM users WHERE active=TRUE AND lower(username)=$1 AND (role=ANY($2) OR roles_json ?| $2) AND (role='Collection Agent' OR roles_json ? 'Collection Agent')",[String(payload.assignedTo||'').trim().toLowerCase(),['Delivery','Out Delivery']])).rows.length)throw Error('Select an active outbound Wishmaster.');
   if(action==='delivery-task'&&payload.side==='Sales'&&(!payload.mode||payload.mode==='Delivery'))throw Error('Create a bundle and tag a Wishmaster from Dispatch.');
   if(action==='delivery-task'&&!(await db.query("SELECT id FROM users WHERE active=TRUE AND lower(username)=$1 AND (role=ANY($2) OR roles_json ?| $2)",[String(payload.assignedTo||'').trim().toLowerCase(),['Delivery','In Delivery','Out Delivery','Collection Agent','Warehouse Manager','Delivery Manager']])).rows.length)throw Error('Choose active delivery or warehouse staff.');
   if(action==='delivery-update'&&!has(u,['Admin','Warehouse Manager','Delivery Manager'])){const task=s.deliveryTasks?.find(t=>t.id===payload.taskId);if(!task||task.assignedTo!==u.username)throw Error('This delivery task is not assigned to you.');}
   if(['payment','cheque-request'].includes(action)){
     const order=s.orders.find(o=>o.id===payload.orderId);
     const assigned=order?.collectorUsername===u.username.toLowerCase();
     if(has(u,['Delivery','Out Delivery','Collection Agent'])&&!has(u,['Admin','Accounts'])&&(!assigned||order?.side!=='Sales'))throw Error('This collection is not assigned to you.');
     if(action==='cheque-request'&&!has(u,['Admin','Accounts'])&&!assigned&&order?.createdBy!==u.id)throw Error('Choose your own or assigned SO.');
     if(action==='cheque-request'||(order?.side==='Sales'&&payload.mode==='Cheque')){
       const party=await db.query('SELECT allow_cheque_collection FROM counterparties WHERE id=$1 AND type=$2',[order?.details?.partyId,'Shop']);
       if(!party.rows[0]?.allow_cheque_collection)throw Error('Cheque collection is disabled for this customer.');
     }
   }
   if(action==='payment'){payload.status=has(u,['Admin','Accounts'])?'Verified':'Submitted';if(payload.kind==='Refund'&&!has(u,['Admin','Accounts']))throw Error('Accounts must record refunds.');}
   if(action==='shortage'){if(payload.decision&&!isSalesTeamManager(u)&&!has(u,['Admin','Accounts','Warehouse Manager']))throw Error('Only SM, Accounts or warehouse management can verify a shortage.');if(!payload.decision&&!has(u,['Admin','Accounts','Warehouse Manager'])){const m=s.movements.find(m=>m.id===payload.movementId);if(!s.orders.some(o=>o.id===m?.orderId&&o.createdBy===u.id))throw Error('Only shortages against your own orders may be reported.');}}
   if(['cancel','payment'].includes(action)&&!has(u,['Admin','Accounts','Collection Agent'])&&!(action==='payment'&&has(u,['Delivery','Out Delivery']))){const o=s.orders.find(o=>o.id===payload.orderId);if(!o||o.createdBy!==u.id)throw Error('Only your own orders may be changed.');}
   const held=new Set((s.pickIssues||[]).filter(r=>r.status==='Pending').map(r=>r.orderId));
   if((['order-ready','dispatch','order-update','cancel','bill'].includes(action)&&held.has(payload.orderId))||
      (action==='docket-create'&&payload.orderIds?.some((id:string)=>held.has(id))))throw Error('Warehouse review pending. Resolve the picking report first.');
   if(action==='dispatch'&&s.pickIssues?.some(r=>r.orderId===payload.orderId)&&!s.dockets?.some(d=>s.orders.find(o=>o.id===payload.orderId)?.lines.some(l=>l.id===d.salesOrderId)))await assertWarehousePickingReady(db,payload.orderId,u);
   const job=workOrderId(s,action,payload);
   if(['dispatch','receipt','return','return-receive','return-discrepancy','order-ready','purchase-return'].includes(action)){if(!job)throw Error('Choose the original SO or PO.');assertStockWork(s,job,u,payload.workClaimId);}
   if(action==='docket-create')for(const id of payload.orderIds||[])assertStockWork(s,id,u,payload.workClaims?.[id]);
   if(action==='order-ready')await assertWarehousePickingReady(db,String(payload.orderId||''),u);
   if(action==='docket-create')for(const id of payload.orderIds||[])await assertWarehousePickingReady(db,String(id),u);
   const issue=action==='pick-report'||action==='pick-review'?changePickIssue(s,action,payload,u):undefined;
   if(issue){
    const r=issue.report;
    if(action==='pick-review')releaseCompletedStockWork(issue.state,action,r.orderId);
    if(action==='pick-report'){
     await db.query("SELECT pg_advisory_xact_lock(hashtextextended('warehouse-picking:'||$1,0))",[r.orderId]);
     const session=(await db.query('SELECT owner_id,version,progress FROM warehouse_pick_sessions WHERE order_id=$1 FOR UPDATE',[r.orderId])).rows[0];
     if(session&&(Number(session.owner_id)!==u.id||session.version!==payload.pickVersion))throw Error('Picking changed. Refresh this order.');
     if(session){
      delete session.progress.picks[r.lineId];
      await db.query('UPDATE warehouse_pick_sessions SET version=version+1,progress=$2::jsonb WHERE order_id=$1',[r.orderId,JSON.stringify(session.progress)]);
     }
     if(!session){
      // Require a fresh, complete bay count even if the first action was a report.
      await db.query("INSERT INTO warehouse_pick_sessions(order_id,fingerprint,version,owner_id,owner_name,progress) VALUES($1,'recount',1,$2,$3,$4)",[r.orderId,u.id,u.fullName,JSON.stringify({picks:{}})]);
     }
     if(r.photo)await db.query('INSERT INTO picking_photos(id,warehouse_id,photo) VALUES($1,$2,$3)',[r.id,w,payload.photo]);
    }
    if(deps.push){
     const people=await db.query('SELECT id,username,role,roles_json AS roles,warehouse_ids_json AS "warehouseIds" FROM users WHERE active=TRUE');
     for(const person of people.rows){
      const manager=isSalesTeamManager(person);
      if(Number(person.id)===u.id||!canWarehouse(person,w))continue;
      if((manager&&r.quantity>r.replace)||(action==='pick-report'&&has(person,['Warehouse Manager','Admin']))||(action==='pick-review'&&Number(person.id)===r.pickerId))
       alerts.push({id:Number(person.id),picking:true,body:r.party+' / '+r.article+' / '+r.kind+' '+r.quantity+' / '+r.status+'. '+(manager?'See Stock Approvals.':'See Dispatch.')});
     }
    }
   }
   const next=issue?issue.state:action.startsWith('work-')?changeStockWork(s,action,payload,u):applyStockV2Page(s,action,payload,u);
   assignOrderNumbers(next.orders);
   if(job)releaseCompletedStockWork(next,action,job);
   // Notify only for newly created claims, including claims raised during payment verification.
   const newClaims=(next.shortages||[]).slice(s.shortages?.length||0).filter(c=>c.status==='Reported');
   if((newClaims.length||action==='cheque-request'||(action==='stock-request'&&payload.resendRequestId))&&deps.push){
    const managers=await db.query(`SELECT id,username,role,roles_json AS roles,warehouse_ids_json AS "warehouseIds" FROM users WHERE active=TRUE AND lower(username)='sm'`);
    const article=next.variants.find(v=>v.id===payload.variantId);
    for(const manager of managers.rows){
     if(newClaims.length&&isSalesTeamManager(manager)&&canWarehouse(manager,w)){
      const order=next.orders.find(o=>o.id===newClaims[0].orderId);
      alerts.push({id:Number(manager.id),shortage:true,body:(order?.party||'Customer')+' - '+newClaims.reduce((n,c)=>n+c.quantity,0)+' pcs short. Review in Stock Approvals.'});
     }else if(isSalesTeamManager(manager)&&canWarehouse(manager,w))alerts.push({id:Number(manager.id),body:action==='cheque-request'?u.fullName+' requested cheque collection for '+next.orders.find(o=>o.id===payload.orderId)?.party+'. Review in Payments.':u.fullName+' requested '+Number(payload.requestedTotal)+' units of '+(article?.name||'an item')+'. Review Stock Approvals.'});
    }
   }
   await db.query('UPDATE stock_v2_workspaces SET state=$2::jsonb,revision=revision+1 WHERE warehouse_id=$1',[w,JSON.stringify(next)]);
   return {state:await visibleState(next,u,db),revision:row.revision+1};
  });
  // Only notify after the transaction commits. Push failure must not replay a successful mutation.
  for(const alert of alerts)void deps.push?.(alert.id,alert.picking?'Picking report':alert.shortage?'Short supply approval':action==='cheque-request'?'Cheque approval':'Urgent stock approval',alert.body,alert.picking||action==='cheque-request'?'/':'/?stockRequests=1').catch(()=>console.warn('Stock reminder push unavailable'));
  res.json(result);
 }catch(e){res.status(409).json({message:e instanceof Error?e.message:'Operation rejected. Nothing was posted.'});}});
 return router;
}
