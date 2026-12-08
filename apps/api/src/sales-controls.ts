import {strictStockMode,assertStockPolicy} from "./stock-policy.js";
import { initializeSpecialPrices } from "./sales-special-prices.js";
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { isManagedSalesAccount, isSalesTeamManager, type AppUser } from "@aapoorti-b2b/domain";
type Client=Pick<PoolClient,"query">;
type Actor=Pick<AppUser,"id"|"username"|"role"|"roles">;
export type ReservationLine={warehouseId:string;productSku:string;quantity:number};
export async function initializeSalesControls(client:Client|Pool){await client.query(`
 CREATE TABLE IF NOT EXISTS legacy_stock_history_orders(order_id TEXT PRIMARY KEY,warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,source_hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS legacy_stock_baselines(warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,cutoff TIMESTAMPTZ NOT NULL,source_hash TEXT NOT NULL,PRIMARY KEY(warehouse_id,product_sku));
 CREATE TABLE IF NOT EXISTS sales_cart_holds(id UUID PRIMARY KEY,owner_id BIGINT NOT NULL,lines JSONB NOT NULL DEFAULT '[]',version INTEGER NOT NULL DEFAULT 1,state TEXT NOT NULL DEFAULT 'Draft',expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '30 minutes',order_id TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS sales_control_requests(id UUID PRIMARY KEY,owner_id BIGINT NOT NULL,kind TEXT NOT NULL,target TEXT NOT NULL,payload JSONB NOT NULL,signature TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Pending',reason TEXT NOT NULL,decided_by BIGINT,decision_note TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),decided_at TIMESTAMPTZ);
 CREATE TABLE IF NOT EXISTS sales_stock_watches(id UUID PRIMARY KEY,owner_id BIGINT NOT NULL,warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,quantity DOUBLE PRECISION NOT NULL,notified BOOLEAN NOT NULL DEFAULT FALSE,UNIQUE(owner_id,warehouse_id,product_sku));
 CREATE TABLE IF NOT EXISTS sales_control_events(id UUID PRIMARY KEY,actor_id BIGINT NOT NULL,actor_username TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,payload JSONB NOT NULL,at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 `);await initializeSpecialPrices(client);}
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
  const available=await salesAvailable(c,line.warehouseId,line.productSku,input.id);assertStockPolicy(line.quantity,available);if(line.quantity>available){const approved=(await c.query("SELECT id FROM sales_control_requests WHERE owner_id=$1 AND kind='Stock' AND target=$2 AND signature=$3 AND status='Approved'",[u.id,input.id,signature(lines)])).rows[0];if(!approved)throw Error(`${line.productSku}: requested ${line.quantity}, available ${available}. Ask SM for stock approval or watch availability.`);}}
 const row=(await c.query(`INSERT INTO sales_cart_holds(id,owner_id,lines) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET lines=$3,version=sales_cart_holds.version+1,expires_at=NOW()+INTERVAL '30 minutes',updated_at=NOW() RETURNING *`,[input.id,u.id,JSON.stringify(lines)])).rows[0];await event(c,u,'Cart reserved',input.id,{lines,version:row.version});return row;
}
export async function releaseCartHold(c:Client,u:Actor,id:string){await lockSalesStock(c);const row=(await c.query("UPDATE sales_cart_holds SET state='Released',updated_at=NOW() WHERE id=$1 AND owner_id=$2 AND state='Draft' RETURNING lines",[id,u.id])).rows[0];if(row)await event(c,u,'Cart released',id,{lines:row.lines});return {ok:true};}
export async function prepareHeldCheckout(c:Client,u:Actor,id:string|undefined,lines:ReservationLine[]){
 if(!isManagedSalesAccount(u))return false;
 await lockSalesStock(c);const row=id?(await c.query('SELECT * FROM sales_cart_holds WHERE id=$1 FOR UPDATE',[id])).rows[0]:null;
 if(!row||Number(row.owner_id)!==u.id||row.state!=='Draft'||new Date(row.expires_at).getTime()<=Date.now())throw Error('Your cart reservation expired. Reserve the products again before booking.');
 if(signature(validateReservationLines(row.lines))!==signature(validateReservationLines(lines)))throw Error('Cart quantities do not match the reserved stock. Update the reservation first.');
 if(strictStockMode()){for(const line of lines)assertStockPolicy(line.quantity,await salesAvailable(c,line.warehouseId,line.productSku,id));await c.query("UPDATE sales_cart_holds SET state='Converting',updated_at=NOW() WHERE id=$1",[id]);return false;}
 const approval=(await c.query("UPDATE sales_control_requests SET status='Used' WHERE id=(SELECT id FROM sales_control_requests WHERE owner_id=$1 AND kind='Stock' AND target=$2 AND signature=$3 AND status='Approved' ORDER BY decided_at DESC LIMIT 1) RETURNING id",[u.id,id,signature(validateReservationLines(lines))])).rows[0];
 await c.query("UPDATE sales_cart_holds SET state='Converting',updated_at=NOW() WHERE id=$1",[id]);return Boolean(approval);
}
export async function finishHeldCheckout(c:Client,u:Actor,id:string|undefined,order:string){if(!id)return;await c.query("UPDATE sales_cart_holds SET state='Booked',order_id=$3,updated_at=NOW() WHERE id=$1 AND owner_id=$2",[id,u.id,order]);await event(c,u,'Cart booked',id,{order});}
export async function assertSalesAmendmentApproval(c:Client,u:Actor,order:string){
 if(!isManagedSalesAccount(u)||isSalesTeamManager(u))return;
 const approval=(await c.query("UPDATE sales_control_requests SET status='Used' WHERE id=(SELECT id FROM sales_control_requests WHERE owner_id=$1 AND kind='Amendment' AND target=$2 AND status='Approved' ORDER BY decided_at DESC LIMIT 1) RETURNING id",[u.id,order])).rows[0];
 if(!approval)throw Error('SM approval is required before amending this sales order. Request approval from Sales controls.');await event(c,u,'Amendment approval used',order,{requestId:approval.id});
}
export async function createSalesRequest(c:Client,u:Actor,kind:string,target:string,payload:unknown,reason:string){
 if(kind==='Stock'&&strictStockMode())throw Error('Strict stock mode is active. Add received stock or watch availability; shortage approval is disabled.');
 if(!['Stock','Amendment'].includes(kind)||!target||!reason.trim())throw Error('Choose a request and enter a reason.');
 let details:unknown=payload;if(kind==='Stock'){details=validateReservationLines(payload);if(!(details as unknown[]).length)throw Error('Select the requested product and quantity.');}else{const orders=(await c.query('SELECT salesman_id FROM sales_orders WHERE id=$1 OR cart_id=$1',[target])).rows;if(!orders.length||orders.some(row=>Number(row.salesman_id)!==u.id))throw Error('Request an amendment only for your own order.');details={orderId:target};}
 const row=(await c.query('INSERT INTO sales_control_requests(id,owner_id,kind,target,payload,signature,reason) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[randomUUID(),u.id,kind,target,JSON.stringify(details),signature(details),reason.trim()])).rows[0];await event(c,u,'Approval requested',row.id,{kind,target,payload:details,reason});return row;
}
export async function decideSalesRequest(c:Client,u:Actor,id:string,decision:string,note:string){
 if(!isSalesTeamManager(u))throw Error('Only SM can decide this request.');
 if(decision==='Approved'&&strictStockMode()&&(await c.query('SELECT kind FROM sales_control_requests WHERE id=$1',[id])).rows[0]?.kind==='Stock')throw Error('Strict stock mode: stock-shortage approvals are disabled.');if(!['Approved','Rejected'].includes(decision))throw Error('Choose Approve or Reject.');
 const row=(await c.query("UPDATE sales_control_requests SET status=$2,decided_by=$3,decision_note=$4,decided_at=NOW() WHERE id=$1 AND status='Pending' RETURNING *",[id,decision,u.id,note])).rows[0];if(!row)throw Error('This request was already decided.');await event(c,u,'Approval '+decision,id,{owner:row.owner_id,note});return row;
}
