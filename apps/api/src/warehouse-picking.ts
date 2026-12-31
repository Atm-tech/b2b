import {applyStockV2Page} from './stock-v2-pages.js';
import {assertStockWork} from './stock-v2-work.js';
import express from 'express';
import {createHash} from 'node:crypto';
import {articleCodes,commonBarcode,isStockControlledSalesAccount,type AppUser} from '@aapoorti-b2b/domain';
import type {StockV2} from './stock-v2.js';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
export type PickLine={id:string;sku:string;name:string;additionalBarcodes?:string[];barcode:string;mrp:number;quantity:number};
export type PickProgress={activeLineId?:string;picks:Record<string,{quantity:number;inBay:boolean;mrpConfirmed?:boolean}>};
export function pickingComplete(lines:PickLine[],progress:PickProgress){return lines.length>0&&lines.every(l=>progress.picks[l.id]?.inBay&&Math.abs(progress.picks[l.id].quantity-l.quantity)<.000001);}
export function applyPickingAction(lines:PickLine[],source:PickProgress,body:any):PickProgress{
 const line=lines.find(l=>l.id===body.lineId);if(!line)throw Error('Choose an article on this bill.');const progress=structuredClone(source),current=progress.picks[line.id]||{quantity:0,inBay:false};let next={...current};
 if(body.action==='scan'){if(!articleCodes(line).includes(String(body.code||'').trim()))throw Error('Wrong barcode. Scan the article shown on screen.');next={quantity:current.quantity+1,inBay:false};}
 else if(body.action==='quantity'){if(typeof body.quantity!=='number'||!Number.isFinite(body.quantity)||body.quantity<0)throw Error('Enter a valid picked quantity.');next={quantity:body.quantity,inBay:false};}
 else if(body.action==='stage'){if(Math.abs(current.quantity-line.quantity)>.000001)throw Error('Finish this article quantity before putting it in the bay.');const ambiguous=!!line.barcode&&lines.some(l=>l.id!==line.id&&commonBarcode(l,line)&&l.mrp!==line.mrp);if(ambiguous&&body.mrpConfirmed!==true)throw Error('This barcode has two MRPs. Check the MRP on the pack first.');next={...current,inBay:true,mrpConfirmed:body.mrpConfirmed===true};}
 else if(body.action==='reopen')next={...current,inBay:false};else throw Error('Choose scan, quantity or bay confirmation.');
 if(next.quantity>line.quantity+.000001)throw Error('Required quantity is already reached. Extra pieces cannot be added.');progress.picks[line.id]=next;progress.activeLineId=body.action==='stage'?(lines.find(l=>!progress.picks[l.id]?.inBay)?.id||line.id):line.id;return progress;
}
export async function initializeWarehousePicking(db:Db){await db.query(`CREATE TABLE IF NOT EXISTS warehouse_pick_sessions(order_id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0,owner_id BIGINT NOT NULL,owner_name TEXT NOT NULL,progress JSONB NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());CREATE TABLE IF NOT EXISTS warehouse_pick_events(order_id TEXT NOT NULL,request_id TEXT NOT NULL,actor_id BIGINT NOT NULL,action TEXT NOT NULL,line_id TEXT,quantity NUMERIC,version INTEGER NOT NULL,reason TEXT,at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(order_id,request_id));CREATE INDEX IF NOT EXISTS warehouse_pick_sales_bill_idx ON sales_orders((COALESCE(cart_id,id)));CREATE INDEX IF NOT EXISTS warehouse_pick_actor_at_idx ON warehouse_pick_events(actor_id,at DESC);`);}
type Workspace={warehouse_id:string;state:StockV2};
async function facts(db:Db,id:string,user:AppUser,locked?:Workspace){
 const roles=[user.role,...user.roles||[]],admin=roles.includes('Admin');if(!admin&&!roles.includes('Warehouse Manager'))throw Error('Warehouse picking access required.');let orderId=id,warehouse='',editable=true,claimOwner:number|undefined;let lines:PickLine[]=[];
 if(/^SO2-/.test(id)){
  const row=locked??(await db.query("SELECT warehouse_id,state FROM stock_v2_workspaces WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(state->'orders') o WHERE o->>'id'=$1)",[id])).rows[0];const state=row?.state as StockV2|undefined,o=state?.orders.find(o=>o.id===id&&o.side==='Sales');if(!o||!state)throw Error('Bill not found.');if(state.pickIssues?.some(r=>r.orderId===o.id&&r.status==='Pending'))throw Error('Picking paused for warehouse review.');warehouse=row.warehouse_id;claimOwner=state.workClaims?.find(c=>c.orderId===id)?.actorId;editable=!state.dockets?.some(d=>d.salesOrderId===id||o.lines.some(l=>l.id===d.salesOrderId))&&o.lines.every(l=>!l.fulfilled);lines=o.lines.filter(l=>l.quantity>l.cancelled).map(l=>{const v=state.variants.find(v=>v.id===l.variantId);return {id:l.id,sku:l.variantId,name:v?.name||l.variantId,barcode:v?.barcode||'',additionalBarcodes:v?.additionalBarcodes,mrp:v?.mrp||0,quantity:l.quantity-l.cancelled};});
 }else{
  const rows=(await db.query(`SELECT so.*,p.name AS article_name,to_jsonb(p)->>'barcode' AS barcode,to_jsonb(p)->'additional_barcodes' AS additional_barcodes,to_jsonb(p)->>'mrp' AS mrp,u.username AS salesman_username,u.role AS salesman_role,u.roles_json AS salesman_roles,EXISTS(SELECT 1 FROM whatsapp_order_drafts w WHERE w.sales_cart_id=so.cart_id) AS whatsapp_origin,EXISTS(SELECT 1 FROM legacy_stock_history_orders h WHERE h.order_id=so.id) AS historical FROM sales_orders so LEFT JOIN products p ON p.sku=so.product_sku LEFT JOIN users u ON u.id=so.salesman_id WHERE COALESCE(so.cart_id,so.id)=(SELECT COALESCE(cart_id,id) FROM sales_orders WHERE id=$1 OR cart_id=$1 LIMIT 1) ORDER BY so.created_at,so.id`,[id])).rows;
  if(!rows.length)throw Error('Bill not found.');orderId=rows[0].cart_id||rows[0].id;warehouse=rows[0].warehouse_id;if(rows.some(r=>r.warehouse_id!==warehouse))throw Error('This bill spans warehouses. Ask Admin to separate the warehouse work.');
  if(!admin&&rows.some(r=>!isStockControlledSalesAccount({username:r.salesman_username,role:r.salesman_role,roles:r.salesman_roles?.length?r.salesman_roles:[r.salesman_role]})&&!r.whatsapp_origin&&!/^WhatsApp confirmed order WAD-\S+(?:\s|$)/.test(r.note||'')))throw Error('This bill is not in your warehouse queue.');
  editable=rows.every(r=>!r.historical&&['Booked','Ready for Dispatch','Pending Pickup','Self Pickup'].includes(r.status));const dockets=(await db.query('SELECT id FROM delivery_dockets WHERE sales_order_id=ANY($1::text[]) LIMIT 1',[rows.map(r=>r.id)])).rows;editable=editable&&!dockets.length;lines=rows.filter(r=>r.status!=='Cancelled').map(r=>{const barcode=String(r.barcode||'').trim()||String(r.product_sku).match(/^BC-(\d+)-MRP-/)?.[1]||'';return {id:r.id,sku:r.product_sku,name:r.article_name||r.product_sku,barcode,additionalBarcodes:r.additional_barcodes,mrp:Number(r.mrp||0),quantity:Number(r.quantity)};});
 }
 if(!admin&&user.warehouseIds?.length&&!user.warehouseIds.includes(warehouse))throw Error('This warehouse is not assigned to your ID.');if(!lines.length)editable=false;
 const fingerprint=createHash('sha256').update(JSON.stringify(lines.map(l=>[l.id,l.sku,l.quantity,l.barcode,l.mrp]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))).digest('hex');return {orderId,warehouse,lines,fingerprint,editable,claimOwner,modern:/^SO2-/.test(id),admin};
}
export async function warehousePicking(db:Db,user:AppUser,id:string,body?:any){
 if(!id||id.length>180)throw Error('Choose a valid bill.');let f=await facts(db,id,user);let locked:Workspace|undefined;
 if(body && f.modern){
  // Use the same lock order as warehouse issue review.
  locked=(await db.query('SELECT warehouse_id,state FROM stock_v2_workspaces WHERE warehouse_id=$1 FOR UPDATE',[f.warehouse])).rows[0];
  if(!locked)throw Error('Warehouse missing.');
 }
 if(body){await db.query("SELECT pg_advisory_xact_lock(hashtextextended('warehouse-picking:'||$1,0))",[f.orderId]);f=await facts(db,f.orderId,user,locked);}let session=(await db.query('SELECT * FROM warehouse_pick_sessions WHERE order_id=$1',[f.orderId])).rows[0];
 const view=()=>{const valid=session?.fingerprint===f.fingerprint,progress:PickProgress=valid?session.progress:{picks:{}};return {docketReady:!!locked?.state.dockets?.some(d=>d.status==='Ready'&&f.lines.some(l=>l.id===d.salesOrderId)),orderId:f.orderId,warehouseId:f.warehouse,lines:f.lines,fingerprint:f.fingerprint,version:session?.version||0,ownerId:session?.owner_id?Number(session.owner_id):null,ownerName:session?.owner_name||'',progress,complete:pickingComplete(f.lines,progress),editable:f.editable,updatedAt:session?.updated_at||null};};if(!body)return view();
 if(typeof body.requestId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.requestId)||!Number.isSafeInteger(body.version)||body.fingerprint!==f.fingerprint)throw Error('Bill changed. Refresh the picking page before continuing.');
 if((await db.query('SELECT request_id FROM warehouse_pick_events WHERE order_id=$1 AND request_id=$2',[f.orderId,body.requestId])).rows.length)return view();
 if(!f.editable)throw Error('Picking is closed for this bill. Continue with its current docket / handover step.');if(f.modern&&f.claimOwner!==user.id&&!f.admin)throw Error('Open this job in App to claim it before picking.');if(!f.modern){const channel=(await db.query("SELECT channel FROM workflow_channels WHERE kind='warehouse-so' AND entity_id=$1",[f.orderId])).rows[0];if(channel?.channel==='WhatsApp')throw Error('This bill is open in WhatsApp. Use the existing reset / takeover action first.');}
 if(body.version!==(session?.version||0))throw Error('Picking changed on another screen. Refresh before continuing.');let progress=view().progress;
 if(body.action==='takeover'){if(!f.admin||!String(body.reason||'').trim()||String(body.reason).length>300)throw Error('Only Admin can take over picking, with a reason.');}
 else{if(session&&Number(session.owner_id)!==user.id)throw Error(session.owner_name+' is picking this bill. Ask Admin to reassign it.');progress=applyPickingAction(f.lines,progress,body);}
 const version=(session?.version||0)+1;session=(await db.query(`INSERT INTO warehouse_pick_sessions(order_id,fingerprint,version,owner_id,owner_name,progress) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(order_id) DO UPDATE SET fingerprint=EXCLUDED.fingerprint,version=EXCLUDED.version,owner_id=EXCLUDED.owner_id,owner_name=EXCLUDED.owner_name,progress=EXCLUDED.progress,updated_at=NOW() RETURNING *`,[f.orderId,f.fingerprint,version,user.id,user.fullName,JSON.stringify(progress)])).rows[0];await db.query('INSERT INTO warehouse_pick_events(order_id,request_id,actor_id,action,line_id,quantity,version,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[f.orderId,body.requestId,user.id,body.action,body.lineId||null,progress.picks[body.lineId]?.quantity??null,version,String(body.reason||'').slice(0,300)]);
 if(locked && body.action==='stage' && view().complete){
  const next=finishDelivery(locked,user,f.orderId,false);
  if(next){
   await saveDockets(db,locked.warehouse_id,next);
   locked.state=next;
   f.editable=false;
  }
 }
 return view();
}
export async function assertWarehousePickingReady(db:Db,id:string,user:AppUser){const row=(await db.query("SELECT p.fingerprint,p.progress FROM warehouse_pick_sessions p WHERE p.order_id=$1 OR p.order_id=(SELECT COALESCE(cart_id,id) FROM sales_orders WHERE id=$1 LIMIT 1)",[id])).rows[0];if(typeof row?.fingerprint!=='string'||!row.progress)return;const f=await facts(db,id,user);if(row.fingerprint!==f.fingerprint||!pickingComplete(f.lines,row.progress))throw Error('Finish picking every article and confirm it is in the bay before creating the docket / handover.');}
export function createWarehousePickingRouter(deps:{getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(fn:(db:Db)=>Promise<T>)=>Promise<T>}){const router=express.Router();for(const method of ['get','put'] as const)router[method]('/:id',async(req,res)=>{try{const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!user?.active){res.status(401).json({message:'Sign in to pick this bill.'});return;}const result=await deps.transaction(db=>warehousePicking(db,user,String(req.params.id),method==='put'?req.body:undefined));res.setHeader('Cache-Control','no-store');res.json(result);}catch(e){res.status(409).json({message:e instanceof Error?e.message:'Picking could not save. Your last saved work is kept.'});}});return router;}

// Called only after verifying the session owner, current fingerprint and staged quantities.
function finishDelivery(workspace:Workspace,user:AppUser,id:string,recovery:boolean){
 const s=workspace.state;
 const order=s.orders.find(o=>o.id===id);
 if(!order || order.side!=='Sales' || order.details?.deliveryMode!=='Delivery')return;
 if(order.lines.some(l=>l.fulfilled>0)||s.pickIssues?.some(i=>i.orderId===id&&i.status==='Pending'))return;
 if(s.dockets?.some(d=>d.salesOrderId===id||order.lines.some(l=>l.id===d.salesOrderId)))return;
 const claim=s.workClaims?.find(c=>c.orderId===id);
 if(claim)assertStockWork(s,id,user,claim.id);
 const next=applyStockV2Page(s,'docket-create',{orderIds:[id],orderId:id,warehouseId:workspace.warehouse_id},user);
 if((next.dockets?.length||0)<=(s.dockets?.length||0))throw Error('No open quantities for this docket.');
 next.audit.push({at:new Date().toISOString(),actor:user.id,action:recovery?'auto-docket-backfill':'auto-docket-stage',id});
 return next;
}
async function saveDockets(db:Db,w:string,state:StockV2){
 await db.query('UPDATE stock_v2_workspaces SET state=$2::jsonb,revision=revision+1 WHERE warehouse_id=$1',[w,JSON.stringify(state)]);
}

// One-time reconciliation of saved C21 sales picks. The marker and dockets commit together.
export async function recoverStagedDeliveries(db:Db){
 const marker='c21-picked-deliveries-20261231';
 if(!(await db.query("SELECT 1 WHERE current_database()='aapoorti_b2b'")).rows.length)return;
 const workspace:Workspace=(await db.query("SELECT warehouse_id,state FROM stock_v2_workspaces WHERE warehouse_id='C21' FOR UPDATE")).rows[0];
 if(!workspace || workspace.state.audit.some(a=>a.action===marker))return;
 const sessions=await db.query(`SELECT p.*,u.id,u.role,u.roles_json AS roles,u.warehouse_ids_json AS "warehouseIds"
  FROM warehouse_pick_sessions p JOIN users u ON u.id=p.owner_id AND u.active
  WHERE p.order_id LIKE 'SO2-%' AND p.updated_at < '2026-12-31 18:30:00+00'
  ORDER BY p.order_id FOR UPDATE OF p`);
 const before=workspace.state.dockets?.length||0;
 let orders=0;
 for(const session of sessions.rows){
  const id=session.order_id;
  const user={id:Number(session.owner_id),role:session.role,roles:session.roles||[],warehouseIds:session.warehouseIds||[]} as AppUser;
  if(!workspace.state.orders.some(o=>o.id===id&&o.side==='Sales'))continue;
  if(workspace.state.pickIssues?.some(i=>i.orderId===id&&i.status==='Pending'))continue;
  if(workspace.state.workClaims?.some(c=>c.orderId===id&&c.actorId!==user.id))continue;
  const roles=[user.role,...user.roles];
  if(!roles.includes('Admin')&&(!roles.includes('Warehouse Manager')||(user.warehouseIds.length&&!user.warehouseIds.includes(workspace.warehouse_id))))continue;
  const f=await facts(db,id,user,workspace);
  if(!f.editable||session.fingerprint!==f.fingerprint||!pickingComplete(f.lines,session.progress))continue;
  const next=finishDelivery(workspace,user,id,true);
  if(next){workspace.state=next;orders++;}
 }
 workspace.state.audit.push({actor:0,action:marker,id:String(orders),at:new Date().toISOString()});
 await saveDockets(db,workspace.warehouse_id,workspace.state);
 return {orders,lines:(workspace.state.dockets?.length||0)-before};
}
