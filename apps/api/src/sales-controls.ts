import {strictStockMode,assertStockPolicy} from "./stock-policy.js";
import { initializeSpecialPrices } from "./sales-special-prices.js";
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { isStockControlledSalesAccount, isSalesTeamManager, type AppUser } from "@aapoorti-b2b/domain";
type Client=Pick<PoolClient,"query">;
type Actor=Pick<AppUser,"id"|"username"|"role"|"roles">;
export type ReservationLine={warehouseId:string;productSku:string;quantity:number};
export async function initializeSalesControls(client:Client|Pool){await client.query(`
 CREATE TABLE IF NOT EXISTS legacy_stock_history_orders(order_id TEXT PRIMARY KEY,warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,source_hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS legacy_stock_baselines(warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,cutoff TIMESTAMPTZ NOT NULL,source_hash TEXT NOT NULL,PRIMARY KEY(warehouse_id,product_sku));
 CREATE TABLE IF NOT EXISTS sales_cart_holds(id UUID PRIMARY KEY,owner_id BIGINT NOT NULL,lines JSONB NOT NULL DEFAULT '[]',version INTEGER NOT NULL DEFAULT 1,state TEXT NOT NULL DEFAULT 'Draft',expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '30 minutes',order_id TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS sales_control_requests(id UUID PRIMARY KEY,owner_id BIGINT NOT NULL,kind TEXT NOT NULL,target TEXT NOT NULL,payload JSONB NOT NULL,signature TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Pending',reason TEXT NOT NULL,decided_by BIGINT,decision_note TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),decided_at TIMESTAMPTZ);
 UPDATE sales_control_requests r SET status='Cancelled',
   decision_note=concat_ws(' | ',nullif(decision_note,''),'Archived at warehouse closing. Request a new approval for this cart.')
 WHERE r.kind='Stock' AND r.status IN ('Pending','Approved')
 AND EXISTS (SELECT 1 FROM legacy_stock_baselines b JOIN jsonb_array_elements(r.payload) l
 ON b.warehouse_id=l->>'warehouseId' WHERE r.created_at<=b.cutoff);
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS booking_context JSONB;
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS demand_json JSONB NOT NULL DEFAULT '[]';
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS reminder_count INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS last_reminded_at TIMESTAMPTZ;
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS followup_at TIMESTAMPTZ;
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS followup_note TEXT;
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS followup_closed_at TIMESTAMPTZ;
 ALTER TABLE sales_control_requests ADD COLUMN IF NOT EXISTS followup_close_note TEXT;
 CREATE INDEX IF NOT EXISTS sales_control_stock_home_idx ON sales_control_requests(owner_id,status,created_at DESC) WHERE kind='Stock';
 CREATE INDEX IF NOT EXISTS sales_cart_booked_text_idx ON sales_cart_holds((id::text)) WHERE state='Booked';
 CREATE TABLE IF NOT EXISTS sales_stock_watches(id UUID PRIMARY KEY,owner_id BIGINT NOT NULL,warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,quantity DOUBLE PRECISION NOT NULL,notified BOOLEAN NOT NULL DEFAULT FALSE,UNIQUE(owner_id,warehouse_id,product_sku));
 CREATE TABLE IF NOT EXISTS sales_control_events(id UUID PRIMARY KEY,actor_id BIGINT NOT NULL,actor_username TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,payload JSONB NOT NULL,at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE INDEX IF NOT EXISTS sales_control_followup_events_idx ON sales_control_events(action,at DESC);
 `);await client.query("UPDATE sales_control_requests SET status='Cancelled',decision_note=CONCAT_WS(' | ',NULLIF(decision_note,''),'SO updates no longer require SM approval; edit the order directly.'),decided_at=NOW() WHERE kind='Amendment' AND status IN ('Pending','Approved')");await initializeSpecialPrices(client);}
export async function lockSalesStock(c:Client){await c.query("SELECT pg_advisory_xact_lock(48291018)");}
const signature=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function validateReservationLines(value:unknown):ReservationLine[]{
 if(!Array.isArray(value)||value.length>300)throw Error('Cart must contain at most 300 products.');
 const keys=new Set<string>();return value.map(line=>{if(!line||typeof line.warehouseId!=='string'||!line.warehouseId||typeof line.productSku!=='string'||!line.productSku||typeof line.quantity!=='number'||!Number.isFinite(line.quantity)||line.quantity<=0||line.quantity>1e9)throw Error('Enter a positive quantity, warehouse and product.');const key=JSON.stringify([line.warehouseId,line.productSku]);if(keys.has(key))throw Error('Combine repeated products in the cart.');keys.add(key);return {warehouseId:line.warehouseId,productSku:line.productSku,quantity:line.quantity};}).sort((a,b)=>a.warehouseId.localeCompare(b.warehouseId)||a.productSku.localeCompare(b.productSku));
}
export async function salesAvailable(c:Client,warehouse:string,sku:string,excludeHold?:string){
 const result=await c.query(`SELECT
 COALESCE((SELECT SUM(quantity_available) FROM inventory_lots WHERE warehouse_id=$1 AND product_sku=$2),0)
 -COALESCE((SELECT SUM(quantity) FROM sales_orders o WHERE warehouse_id=$1 AND product_sku=$2 AND status NOT IN ('Out for Delivery','Delivered','Closed','Cancelled') AND NOT EXISTS(SELECT 1 FROM legacy_stock_history_orders h WHERE h.order_id=o.id)),0)
 -COALESCE((SELECT SUM((line->>'quantity')::double precision) FROM sales_cart_holds h CROSS JOIN LATERAL jsonb_array_elements(h.lines) line WHERE h.state='Draft' AND h.expires_at>NOW() AND ($3::uuid IS NULL OR h.id<>$3) AND line->>'warehouseId'=$1 AND line->>'productSku'=$2),0) AS available`,[warehouse,sku,excludeHold||null]);
 return Math.max(0,Number(result.rows[0].available));
}
export async function salesHeldByProduct(c:Client){
 const result=await c.query(`SELECT warehouse_id,product_sku,SUM(quantity) quantity FROM (
 SELECT warehouse_id,product_sku,quantity FROM sales_orders o WHERE status NOT IN ('Out for Delivery','Delivered','Closed','Cancelled') AND NOT EXISTS(SELECT 1 FROM legacy_stock_history_orders h WHERE h.order_id=o.id)
 UNION ALL SELECT line->>'warehouseId',line->>'productSku',(line->>'quantity')::double precision FROM sales_cart_holds h CROSS JOIN LATERAL jsonb_array_elements(h.lines) line WHERE h.state='Draft' AND expires_at>NOW()) entries GROUP BY warehouse_id,product_sku`);return result.rows;
}
async function event(c:Client,u:Actor,action:string,target:string,payload:unknown){await c.query('INSERT INTO sales_control_events(id,actor_id,actor_username,action,target,payload) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),u.id,u.username,action,target,payload]);}
export async function saveCartHold(c:Client,u:Actor,input:{id:string;version?:number;lines:unknown}){
 if(!/^[0-9a-f-]{36}$/i.test(input.id||''))throw Error('Invalid cart reference.');const lines=validateReservationLines(input.lines);await lockSalesStock(c);
 const current=(await c.query('SELECT * FROM sales_cart_holds WHERE id=$1 FOR UPDATE',[input.id])).rows[0];
 if(current&&Number(current.owner_id)!==u.id)throw Error('This cart belongs to another salesperson.');
 if(current&&current.state!=='Draft')throw Error('This cart is already finalized.');
 if(current&&current.version!==input.version)throw Error('Cart changed in another tab. Reload before editing.');
 for(const line of lines){
  const product=(await c.query('SELECT allowed_warehouse_ids_json FROM products WHERE sku=$1',[line.productSku])).rows[0];
  if(!product||!Array.isArray(product.allowed_warehouse_ids_json)||!product.allowed_warehouse_ids_json.includes(line.warehouseId))throw Error('Select a valid product and one of its allowed warehouses.');
  const available=await salesAvailable(c,line.warehouseId,line.productSku,input.id);if(line.quantity>available){const approved=(await c.query("SELECT id FROM sales_control_requests WHERE owner_id=$1 AND kind='Stock' AND target=$2 AND signature=$3 AND status='Approved' AND decided_by IS NOT NULL",[u.id,input.id,signature(lines)])).rows[0];if(!approved)throw Error(`${line.productSku}: requested ${line.quantity}, available ${available}. Ask SM for stock approval or watch availability.`);}}
 const row=(await c.query(`INSERT INTO sales_cart_holds(id,owner_id,lines) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET lines=$3,version=sales_cart_holds.version+1,expires_at=NOW()+INTERVAL '30 minutes',updated_at=NOW() RETURNING *`,[input.id,u.id,JSON.stringify(lines)])).rows[0];await event(c,u,'Cart reserved',input.id,{lines,version:row.version});return row;
}
export async function releaseCartHold(c:Client,u:Actor,id:string){await lockSalesStock(c);const row=(await c.query("UPDATE sales_cart_holds SET state='Released',updated_at=NOW() WHERE id=$1 AND owner_id=$2 AND state='Draft' RETURNING lines",[id,u.id])).rows[0];if(row)await event(c,u,'Cart released',id,{lines:row.lines});return {ok:true};}
export async function prepareHeldCheckout(c:Client,u:Actor,id:string|undefined,lines:ReservationLine[]){
 if(!isStockControlledSalesAccount(u))return false;
 await lockSalesStock(c);const row=id?(await c.query('SELECT * FROM sales_cart_holds WHERE id=$1 FOR UPDATE',[id])).rows[0]:null;
 if(!row||Number(row.owner_id)!==u.id||row.state!=='Draft'||new Date(row.expires_at).getTime()<=Date.now())throw Error('Your cart reservation expired. Reserve the products again before booking.');
 if(signature(validateReservationLines(row.lines))!==signature(validateReservationLines(lines)))throw Error('Cart quantities do not match the reserved stock. Update the reservation first.');

 const approval=(await c.query("UPDATE sales_control_requests SET status='Used' WHERE id=(SELECT id FROM sales_control_requests WHERE owner_id=$1 AND kind='Stock' AND target=$2 AND signature=$3 AND status='Approved' AND decided_by IS NOT NULL ORDER BY decided_at DESC LIMIT 1) AND status='Approved' RETURNING id",[u.id,id,signature(validateReservationLines(lines))])).rows[0];
 if(!approval&&strictStockMode()){
  for(const line of lines)assertStockPolicy(line.quantity,await salesAvailable(c,line.warehouseId,line.productSku,id));
 }
 await c.query("UPDATE sales_cart_holds SET state='Converting',updated_at=NOW() WHERE id=$1",[id]);return Boolean(approval);
}
export async function finishHeldCheckout(c:Client,u:Actor,id:string|undefined,order:string){if(!id)return;await c.query("UPDATE sales_cart_holds SET state='Booked',order_id=$3,updated_at=NOW() WHERE id=$1 AND owner_id=$2",[id,u.id,order]);await event(c,u,'Cart booked',id,{order});}
export async function createSalesRequest(c:Client,u:Actor,kind:string,target:string,payload:unknown,reason:string,bookingContext?:unknown){
 if(kind==='Amendment')throw Error('SO updates no longer require SM approval. Open the sales order to edit it directly.');

 if(kind!=='Stock'||!target||!reason.trim())throw Error('Choose a request and enter a reason.');
 const details=validateReservationLines(payload);if(!details.length)throw Error('Select the requested product and quantity.');
 if(!/^[0-9a-f-]{36}$/i.test(target))throw Error('Choose a valid cart reference.');
 const context=validateStockBookingContext(bookingContext,details);await lockSalesStock(c);
 const hold=(await c.query('SELECT owner_id,state FROM sales_cart_holds WHERE id=$1 FOR UPDATE',[target])).rows[0];if(hold&&(Number(hold.owner_id)!==u.id||hold.state!=='Draft'))throw Error('Use your own unfinished sales cart for this request.');
 const existing=(await c.query("SELECT * FROM sales_control_requests WHERE owner_id=$1 AND kind='Stock' AND target=$2 AND signature=$3 AND status IN ('Pending','Approved') ORDER BY created_at DESC LIMIT 1 FOR UPDATE",[u.id,target,signature(details)])).rows[0];
 if(existing){if(context)await c.query('UPDATE sales_control_requests SET booking_context=$2 WHERE id=$1',[existing.id,JSON.stringify(context)]);return {...existing,reused:true};}
 const demand=[];for(const line of details){const available=await salesAvailable(c,line.warehouseId,line.productSku,target);demand.push({...line,available,shortage:Math.max(0,line.quantity-available)});}
 await c.query("UPDATE sales_control_requests SET status='Cancelled',decision_note=CONCAT_WS(' | ',NULLIF(decision_note,''),'Replaced by an updated cart quantity request.'),decided_at=NOW() WHERE owner_id=$1 AND target=$2 AND kind='Stock' AND status IN ('Pending','Approved')",[u.id,target]);
 const row=(await c.query('INSERT INTO sales_control_requests(id,owner_id,kind,target,payload,signature,reason,booking_context,demand_json) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[randomUUID(),u.id,kind,target,JSON.stringify(details),signature(details),reason.trim(),context?JSON.stringify(context):null,JSON.stringify(demand)])).rows[0];await event(c,u,'Approval requested',row.id,{kind,target,payload:details,reason});return row;
}
export async function decideSalesRequest(c:Client,u:Actor,id:string,decision:string,note:string){
 if(!isSalesTeamManager(u))throw Error('Only SM can decide this request.');
 if(!['Approved','Rejected'].includes(decision))throw Error('Choose Approve or Reject.');
 const row=(await c.query("UPDATE sales_control_requests SET status=$2,decided_by=$3,decision_note=$4,decided_at=NOW() WHERE id=$1 AND status='Pending' RETURNING *",[id,decision,u.id,note])).rows[0];if(!row)throw Error('This request was already decided.');await event(c,u,'Approval '+decision,id,{owner:row.owner_id,note});return row;
}

export function validateStockBookingContext(value:unknown,lines:ReservationLine[]){
 if(value===undefined||value===null)return null;
 const context=value as {orderForm?:Record<string,unknown>;cartLines?:Array<Record<string,unknown>>};
 if(!context||typeof context!=='object'||!context.orderForm||!Array.isArray(context.cartLines)||context.cartLines.length!==lines.length||JSON.stringify(context).length>384000)throw Error('Invalid saved booking cart.');
 const form=context.orderForm;if(typeof form.shopId!=='string'||!form.shopId||lines.some(l=>l.warehouseId!==form.warehouseId))throw Error('Choose the cart customer and warehouse.');
 const actual=validateReservationLines(context.cartLines.map(l=>({warehouseId:form.warehouseId,productSku:l.productSku,quantity:Number(l.quantity)})));if(signature(actual)!==signature(validateReservationLines(lines)))throw Error('Saved cart quantities do not match the stock request.');
 const formKeys=['shopId','warehouseId','billingType','paymentMode','cashTiming','deliveryMode','note','locationAddress','locationCity','location'];const lineKeys=['productSku','quantity','rate','mrp','cdTodRate','cdAmount','todAmount','previousRate','taxableAmount','gstRate','gstAmount','taxMode','specialPriceId','note'];
 return {orderForm:Object.fromEntries(formKeys.filter(k=>form[k]!==undefined).map(k=>[k,form[k]])),cartLines:context.cartLines.map(l=>Object.fromEntries(lineKeys.filter(k=>l[k]!==undefined).map(k=>[k,l[k]])))};
}
// One live purchase requirement per warehouse and SKU. A reservation becomes an
// order at checkout, so only count the approved cart before that transition.
export async function purchaseDemand(c:Client){
 const result=await c.query(`
 WITH approved AS (
   SELECT r.target,r.owner_id,r.status,h.order_id,
          d->>'warehouseId' AS wh,d->>'productSku' AS sku,(d->>'quantity')::float AS units
   FROM sales_control_requests r
   CROSS JOIN LATERAL jsonb_array_elements(r.demand_json) d
   LEFT JOIN sales_cart_holds h ON h.id::text=r.target AND h.owner_id=r.owner_id
   WHERE r.kind='Stock' AND r.status IN ('Approved','Used') AND r.followup_closed_at IS NULL
     AND r.decided_by IS NOT NULL AND (d->>'shortage')::float>0
     AND NOT EXISTS (SELECT 1 FROM legacy_stock_baselines b
                     WHERE b.warehouse_id=d->>'warehouseId' AND r.created_at<=b.cutoff)
 ), booked AS (
   SELECT o.warehouse_id wh,o.product_sku sku,o.cart_id,o.salesman_id,o.quantity
   FROM sales_orders o
   WHERE o.status NOT IN ('Out for Delivery','Delivered','Closed','Cancelled')
     AND NOT EXISTS (SELECT 1 FROM legacy_stock_history_orders h WHERE h.order_id=o.id)
 ), needs AS (
   SELECT a.wh,a.sku,
     sum(CASE WHEN a.status='Approved' AND a.order_id IS NULL THEN a.units ELSE 0 END) AS waiting,
     sum(CASE WHEN a.status='Used' THEN coalesce(b.quantity,0) ELSE 0 END) AS committed
   FROM approved a LEFT JOIN booked b ON b.cart_id=a.order_id AND b.salesman_id=a.owner_id AND b.wh=a.wh AND b.sku=a.sku
   GROUP BY a.wh,a.sku
 ), reserved AS (
   SELECT wh,sku,sum(quantity) AS units FROM (
     SELECT wh,sku,quantity FROM booked
     UNION ALL
     SELECT d->>'warehouseId',d->>'productSku',(d->>'quantity')::float
     FROM sales_cart_holds h CROSS JOIN LATERAL jsonb_array_elements(h.lines) d
     WHERE h.state='Draft' AND h.expires_at>now()
       AND NOT EXISTS (SELECT 1 FROM approved a WHERE a.target=h.id::text AND a.owner_id=h.owner_id
                       AND a.wh=d->>'warehouseId' AND a.sku=d->>'productSku')
   ) entries GROUP BY wh,sku
 ), stock AS (
   SELECT warehouse_id wh,product_sku sku,sum(quantity_available) AS units
   FROM inventory_lots GROUP BY warehouse_id,product_sku
 ), demand AS (
   SELECT n.wh AS "warehouseId",n.sku AS "productSku",n.waiting+n.committed AS quantity,
          least(n.waiting+n.committed,n.waiting+coalesce(r.units,0)-coalesce(s.units,0)) AS shortage
   FROM needs n LEFT JOIN reserved r USING(wh,sku) LEFT JOIN stock s USING(wh,sku)
 )
 SELECT * FROM demand WHERE shortage>0 ORDER BY shortage DESC,"warehouseId","productSku"`);
 return result.rows;
}

export async function stockRequestHome(c:Client,u:Actor,page=1,history=false,demandOnly=false){
 if(!Number.isSafeInteger(page)||page<1||page>100000)throw Error('Choose a valid request page.');if(demandOnly&&!(u.roles?.length?u.roles:[u.role]).includes('Purchaser'))throw Error('Use a purchaser login for demand.');const manager=isSalesTeamManager(u)||demandOnly,scope="r.kind='Stock' AND ($1 OR r.owner_id=$2)",purchase="r.status IN ('Approved','Used') AND r.followup_closed_at IS NULL AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.demand_json) d WHERE COALESCE((d->>'shortage')::numeric,0)>0)",active="((r.status IN ('Pending','Approved') AND NOT EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=r.target AND h.state='Booked')) OR ("+purchase+"))";
 const counts=(await c.query(`SELECT COUNT(*) FILTER(WHERE ${active})::int AS active,COUNT(*) FILTER(WHERE r.status='Pending' AND ${active})::int AS pending,COUNT(*) FILTER(WHERE r.status='Approved' AND NOT EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=r.target AND h.state='Booked'))::int AS approved,COUNT(*) FILTER(WHERE ${purchase})::int AS buying,COUNT(*) FILTER(WHERE NOT (${active}))::int AS history FROM sales_control_requests r WHERE ${scope}${demandOnly?" AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.demand_json) d WHERE COALESCE((d->>'shortage')::numeric,0)>0)":''}`,[manager,u.id])).rows[0];
 const rows=(await c.query(`SELECT r.id,r.owner_id,r.target,r.payload,r.demand_json,r.reason,CASE WHEN EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=r.target AND h.state='Booked') THEN 'Used' ELSE r.status END AS status,r.created_at,r.decided_at,r.decision_note,r.reminder_count,r.last_reminded_at,r.followup_at,r.followup_note,r.followup_closed_at,r.followup_close_note,(${purchase}) AS purchase_followup,(r.booking_context IS NOT NULL) AS has_booking_context,u.username AS requester,u.full_name AS requester_name,c.name AS customer FROM sales_control_requests r JOIN users u ON u.id=r.owner_id LEFT JOIN counterparties c ON c.id=(r.booking_context->'orderForm'->>'shopId') WHERE ${scope}${demandOnly?" AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.demand_json) d WHERE COALESCE((d->>'shortage')::numeric,0)>0)":''} AND ${history?'NOT (':''}${active}${history?')':''} ORDER BY CASE WHEN r.status='${manager?'Pending':'Approved'}' THEN 0 ELSE 1 END,r.created_at DESC,r.id LIMIT 10 OFFSET $3`,[manager,u.id,(page-1)*10])).rows;
 const decisions=manager?[]:(await c.query("SELECT r.id,r.status,r.decided_at FROM sales_control_requests r WHERE r.owner_id=$1 AND r.kind='Stock' AND (r.status='Rejected' OR (r.status='Approved' AND NOT EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=r.target AND h.state='Booked'))) ORDER BY r.decided_at DESC LIMIT 30",[u.id])).rows;
 const pings=manager&&!demandOnly?(await c.query("SELECT e.id,e.at FROM sales_control_events e JOIN sales_control_requests r ON r.id::text=e.target WHERE e.action='Stock reminder sent' AND r.kind='Stock' AND ((r.status='Pending' AND NOT EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=r.target AND h.state='Booked')) OR "+purchase+") ORDER BY e.at DESC LIMIT 30",[])).rows:[];
 const purchaseLines=demandOnly&&!history?await purchaseDemand(c):undefined;
 return {rows,pings,purchaseLines,strictStock:strictStockMode(),counts:counts||{active:0,pending:0,approved:0,buying:0,history:0},decisions,page,pageSize:10};
}
export async function remindStockRequest(c:Client,u:Actor,id:string){
 await lockSalesStock(c);
 const row=(await c.query("SELECT * FROM sales_control_requests WHERE id=$1 AND owner_id=$2 AND kind='Stock' AND (status<>'Pending' OR NOT EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=sales_control_requests.target AND h.state='Booked')) FOR UPDATE",[id,u.id])).rows[0];const buying=row&&['Approved','Used'].includes(row.status)&&!row.followup_closed_at&&row.demand_json?.some((l:any)=>Number(l.shortage)>0);if(!row||(row.status!=='Pending'&&!buying))throw Error('Reminders are available only for your pending approval or open purchase follow-up.');
 const next=Math.max(new Date(row.last_reminded_at||row.created_at).getTime()+300000,row.followup_at?new Date(row.followup_at).getTime():0);if(next>Date.now())throw Error('SM was already notified or paused follow-up. Retry after '+new Date(next).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST.');
 const result=(await c.query('UPDATE sales_control_requests SET reminder_count=reminder_count+1,last_reminded_at=NOW() WHERE id=$1 RETURNING *',[id])).rows[0];await event(c,u,'Stock reminder sent',id,{target:row.target});return result;
}
export async function pauseStockReminder(c:Client,u:Actor,id:string,note:string){
 await lockSalesStock(c);if(!isSalesTeamManager(u))throw Error('Only SM can pause stock follow-up.');if(!note.trim())throw Error('Enter the purchase / follow-up note.');
 const row=(await c.query("UPDATE sales_control_requests SET followup_at=NOW()+INTERVAL '1 hour',followup_note=$2 WHERE id=$1 AND kind='Stock' AND status IN ('Pending','Approved','Used') AND followup_closed_at IS NULL RETURNING *",[id,note.trim().slice(0,1000)])).rows[0];if(!row)throw Error('This stock request is no longer pending.');await event(c,u,'Stock follow-up paused',id,{note});return row;
}
export async function cancelStockRequest(c:Client,u:Actor,id:string){await lockSalesStock(c);const row=(await c.query("UPDATE sales_control_requests SET status='Cancelled',decided_at=NOW(),decision_note='Cancelled by requester' WHERE id=$1 AND owner_id=$2 AND kind='Stock' AND status IN ('Pending','Approved') AND NOT EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=sales_control_requests.target AND h.state='Booked') RETURNING *",[id,u.id])).rows[0];if(!row)throw Error('This request is no longer active or belongs to another account.');await c.query("UPDATE sales_cart_holds SET expires_at=NOW() WHERE id::text=$1 AND owner_id=$2 AND state='Draft'",[row.target,u.id]);await event(c,u,'Stock request cancelled',id,{});return row;}
export async function resumeStockRequest(c:Client,u:Actor,id:string){await lockSalesStock(c);const row=(await c.query("SELECT r.id,r.target,r.payload,r.booking_context,r.status FROM sales_control_requests r WHERE r.id=$1 AND r.owner_id=$2 AND r.kind='Stock' AND r.status='Approved' AND NOT EXISTS(SELECT 1 FROM sales_cart_holds h WHERE h.id::text=r.target AND h.state='Booked')",[id,u.id])).rows[0];if(!row)throw Error('Only your approved, unbooked stock request can be resumed.');await c.query("UPDATE sales_cart_holds SET state='Draft',lines='[]',version=version+1,expires_at=NOW()+INTERVAL '30 minutes',updated_at=NOW() WHERE id::text=$1 AND owner_id=$2 AND state='Released'",[row.target,u.id]);return row;}

export async function closeStockFollowup(c:Client,u:Actor,id:string,note:string,reopen=false){
 await lockSalesStock(c);if(!isSalesTeamManager(u))throw Error('Only SM can close or reopen a purchase follow-up.');if(!note.trim())throw Error('Enter the purchase follow-up note.');
 const row=(await c.query("UPDATE sales_control_requests SET followup_closed_at="+(reopen?'NULL':'NOW()')+",followup_close_note=$2 WHERE id=$1 AND kind='Stock' AND status IN ('Approved','Used') RETURNING *",[id,note.trim().slice(0,1000)])).rows[0];if(!row)throw Error('Approve this request before closing its purchase follow-up.');await event(c,u,reopen?'Stock purchase follow-up reopened':'Stock purchase follow-up closed',id,{note});return row;
}
