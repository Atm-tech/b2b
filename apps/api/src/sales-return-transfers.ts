import {assertReturnOrderAccess,canRequestSalesReturn} from "./return-order-access.js";
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {isSalesTeamManager,isFieldReturnUser,type AppUser} from '@aapoorti-b2b/domain';
import {lockSalesStock} from './sales-controls.js';
import {validateLinkedSalesReturn} from './sales-return-validation.js';
type C=Pick<PoolClient,'query'>;
type Actor=Pick<AppUser,'id'|'username'|'fullName'|'role'|'roles'|'warehouseIds'>;
export const returnCategories=['Normal','Expired','Damage'] as const;
const roles=(u:Actor)=>u.roles?.length?u.roles:[u.role];
export const returnWarehouseUser=(u:Actor)=>roles(u).includes('Warehouse Manager');
const warehouseAllowed=(u:Actor,id:string)=>returnWarehouseUser(u)&&(!u.warehouseIds?.length||u.warehouseIds.includes(id));
export async function initializeReturnTransfers(c:C){await c.query(`
 CREATE TABLE IF NOT EXISTS sales_return_transfers(id TEXT PRIMARY KEY,owner_id BIGINT NOT NULL,owner_name TEXT NOT NULL,order_id TEXT NOT NULL,shop_id TEXT NOT NULL,warehouse_id TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN ('Normal','Expired','Damage')),lines JSONB NOT NULL,note TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('Pending SM','Approved','Rejected','Discrepancy','Received')),decision_note TEXT NOT NULL DEFAULT '',warehouse_note TEXT NOT NULL DEFAULT '',decided_by BIGINT,received_by BIGINT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),decided_at TIMESTAMPTZ,received_at TIMESTAMPTZ,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE INDEX IF NOT EXISTS sales_return_transfers_owner ON sales_return_transfers(owner_id,status);
 CREATE INDEX IF NOT EXISTS sales_return_transfers_warehouse ON sales_return_transfers(warehouse_id,status);
 CREATE TABLE IF NOT EXISTS sales_return_transfer_events(id UUID PRIMARY KEY,transfer_id TEXT NOT NULL,actor_id BIGINT NOT NULL,action TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS sales_return_transfer_notifications(id UUID PRIMARY KEY,transfer_id TEXT NOT NULL,user_id BIGINT NOT NULL,message TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),read_at TIMESTAMPTZ);
 CREATE INDEX IF NOT EXISTS sales_return_transfer_notifications_user ON sales_return_transfer_notifications(user_id,read_at);
 ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS return_condition TEXT;
 ALTER TABLE sales_return_transfers ADD COLUMN IF NOT EXISTS owner_role TEXT NOT NULL DEFAULT 'Sales';
 `);}
async function event(c:C,u:Actor,id:string,action:string,note:string){await c.query('INSERT INTO sales_return_transfer_events(id,transfer_id,actor_id,action,note) VALUES($1,$2,$3,$4,$5)',[randomUUID(),id,u.id,action,note]);}
async function alert(c:C,id:string,ids:number[],message:string){for(const userId of new Set(ids))await c.query('INSERT INTO sales_return_transfer_notifications(id,transfer_id,user_id,message) VALUES($1,$2,$3,$4)',[randomUUID(),id,userId,message]);}
async function managers(c:C){return (await c.query("SELECT id FROM users WHERE active=TRUE AND lower(username)='sm' AND (role='Sales' OR roles_json @> '[\"Sales\"]'::jsonb)")).rows.map(r=>Number(r.id));}
async function warehousePeople(c:C,warehouse:string){return (await c.query("SELECT id FROM users WHERE active=TRUE AND (role='Warehouse Manager' OR roles_json @> '[\"Warehouse Manager\"]'::jsonb) AND (jsonb_array_length(warehouse_ids_json)=0 OR warehouse_ids_json @> $1::jsonb)",[JSON.stringify([warehouse])])).rows.map(r=>Number(r.id));}
export async function listReturnTransfers(c:C,u:Actor){
 if(!isSalesTeamManager(u)&&!returnWarehouseUser(u)&&!canRequestSalesReturn(u))throw Error('Sales or warehouse access is required.');
 const rows=(await c.query(`SELECT t.*,p.name AS shop_name,w.name AS warehouse_name FROM sales_return_transfers t LEFT JOIN counterparties p ON p.id=t.shop_id LEFT JOIN warehouses w ON w.id=t.warehouse_id
 WHERE $1 OR ($2 AND t.status IN ('Approved','Discrepancy','Received') AND ($3::jsonb='[]'::jsonb OR $3::jsonb @> to_jsonb(ARRAY[t.warehouse_id]))) OR (NOT $2 AND (t.owner_id=$4 OR ($5 AND EXISTS(SELECT 1 FROM sales_orders source WHERE source.salesman_id=$4 AND COALESCE(source.cart_id,source.id)=t.order_id)))) ORDER BY t.created_at DESC,t.id`,[isSalesTeamManager(u),returnWarehouseUser(u),JSON.stringify(u.warehouseIds||[]),u.id,roles(u).includes('Sales')])).rows;
 const stock=(isSalesTeamManager(u)||returnWarehouseUser(u))?(await c.query(`SELECT l.product_sku,p.name AS product_name,p.unit,l.warehouse_id,w.name AS warehouse_name,l.return_condition AS category,SUM(CASE WHEN l.return_condition='Normal' THEN l.quantity_available ELSE l.quantity_blocked END) AS quantity
 FROM inventory_lots l LEFT JOIN products p ON p.sku=l.product_sku LEFT JOIN warehouses w ON w.id=l.warehouse_id WHERE l.return_condition IN ('Normal','Expired','Damage') AND ($1 OR $2::jsonb='[]'::jsonb OR $2::jsonb @> to_jsonb(ARRAY[l.warehouse_id])) GROUP BY l.product_sku,p.name,p.unit,l.warehouse_id,w.name,l.return_condition HAVING SUM(CASE WHEN l.return_condition='Normal' THEN l.quantity_available ELSE l.quantity_blocked END)>0 ORDER BY p.name,l.product_sku`,[isSalesTeamManager(u),JSON.stringify(u.warehouseIds||[])])).rows:[];
 return {transfers:rows,stock};
}
export async function returnNotifications(c:C,u:Actor){return {notifications:(await c.query('SELECT id,transfer_id,message,created_at FROM sales_return_transfer_notifications WHERE user_id=$1 AND read_at IS NULL ORDER BY created_at,id',[u.id])).rows};}
export async function readReturnNotifications(c:C,u:Actor,ids:unknown){if(!Array.isArray(ids)||ids.length>100||ids.some(id=>typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id)))throw Error('Invalid notification references.');await c.query('UPDATE sales_return_transfer_notifications SET read_at=NOW() WHERE user_id=$1 AND id=ANY($2::uuid[])',[u.id,ids]);return {ok:true};}
export async function requestReturnTransfer(c:C,u:Actor,input:any){
 if(!canRequestSalesReturn(u))throw Error('Submit from your salesperson, assigned delivery or collection account.');
 if(!returnCategories.includes(input.category)||typeof input.linkedOrderId!=='string'||typeof input.shopId!=='string'||typeof input.warehouseId!=='string'||!Array.isArray(input.lines)||!input.lines.length||input.lines.length>300)throw Error('Choose an SO, return type and return quantities.');
 if(typeof input.note!=='undefined'&&(typeof input.note!=='string'||input.note.length>2000))throw Error('Return note must be at most 2000 characters.');
 const normalized={mode:'Adhoc',linkedOrderId:input.linkedOrderId,shopId:input.shopId,warehouseId:input.warehouseId,lines:input.lines.map((l:any)=>({linkedOrderLineId:l.linkedOrderLineId,productSku:l.productSku,quantity:l.quantity,rate:l.rate,reason:input.category==='Damage'?'Damage':input.category==='Expired'?'Expired':'Other'}))};
 await lockSalesStock(c);
 await assertReturnOrderAccess(c,u,normalized.lines.map((l:any)=>l.linkedOrderLineId));
 await validateLinkedSalesReturn(c,normalized,isFieldReturnUser(u)?{...u,role:'Out Delivery',roles:['Out Delivery']}:u,new Set<string>(normalized.lines.map((l:any)=>l.linkedOrderLineId)));
 if((await c.query("SELECT 1 FROM delivery_exceptions WHERE order_id=$1 AND bill_adjusted_at IS NOT NULL",[input.linkedOrderId])).rowCount)throw Error("Use the linked delivery exception receipt. This return bill has already been adjusted.");
 const ids=normalized.lines.map((l:any)=>l.linkedOrderLineId);
 const source=(await c.query('SELECT s.id,s.salesman_id,s.quantity,s.rate,p.name AS product_name,p.unit FROM sales_orders s LEFT JOIN products p ON p.sku=s.product_sku WHERE s.id=ANY($1::text[])',[ids])).rows;
 for(const line of normalized.lines){const order=source.find(r=>r.id===line.linkedOrderLineId);if(!order)throw Error('Sales order item not found.');if(Math.abs(line.rate-Number(order.rate))>0.00001)throw Error('Use the original sales rate for this return.');
 const pending=Number((await c.query("SELECT COALESCE(SUM((l->>'quantity')::double precision),0) quantity FROM sales_return_transfers t CROSS JOIN LATERAL jsonb_array_elements(t.lines) l WHERE t.status IN ('Pending SM','Approved','Discrepancy') AND l->>'linkedOrderLineId'=$1",[line.linkedOrderLineId])).rows[0].quantity);
 const received=Number((await c.query('SELECT COALESCE(SUM(quantity),0) quantity FROM sales_returns WHERE linked_order_line_id=$1',[line.linkedOrderLineId])).rows[0].quantity);
 if(line.quantity>Number(order.quantity)-received-pending+0.0000001)throw Error(`Return already pending or received. Remaining requestable quantity for ${line.productSku}: ${Math.max(0,Number(order.quantity)-received-pending)}.`);
 }
 const lines=normalized.lines.map((l:any)=>({...l,productName:source.find(r=>r.id===l.linkedOrderLineId)?.product_name||l.productSku,unit:source.find(r=>r.id===l.linkedOrderLineId)?.unit||''}));
 const id='SRT-'+randomUUID();const note=`Return type: ${input.category}. SO: ${input.linkedOrderId}. Submitted by: ${u.fullName} (${u.username}).\n`+lines.map((l:any)=>`${l.productName} [${l.productSku}]: ${l.quantity} ${l.unit}`).join('; ')+(input.note?.trim()?`\nSalesman note: ${input.note.trim()}`:'');
 await c.query("INSERT INTO sales_return_transfers(id,owner_id,owner_name,order_id,shop_id,warehouse_id,category,lines,note,status,owner_role) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,'Pending SM',$10)",[id,u.id,u.fullName,input.linkedOrderId,input.shopId,input.warehouseId,input.category,JSON.stringify(lines),note,isFieldReturnUser(u)?'Delivery / Collection':'Sales']);
 await event(c,u,id,'Return sent to SM',note);await alert(c,id,await managers(c),`${u.fullName}: ${input.category} return for ${input.linkedOrderId} needs your approval.`);return {id,status:'Pending SM'};
}
async function locked(c:C,id:string){const row=(await c.query('SELECT * FROM sales_return_transfers WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw Error('Return not found.');return row;}
export async function decideReturnTransfer(c:C,u:Actor,id:string,input:any){
 if(!isSalesTeamManager(u))throw Error('Only SM can approve a return.');
 if(!['Approved','Rejected'].includes(input.decision)||typeof input.note!=='string'||input.note.length>2000)throw Error('Choose approve or reject and a valid note.');
 const row=await locked(c,id);if(!['Pending SM','Discrepancy'].includes(row.status))throw Error('This return has already been decided.');
 if(row.status==='Discrepancy'&&input.decision==='Approved')throw Error('Reject the discrepancy first. The salesman must submit the corrected quantities for fresh approval.');
 if(input.decision==='Rejected'&&!input.note.trim())throw Error('Enter the reason for rejecting this return.');
 await c.query('UPDATE sales_return_transfers SET status=$2,decision_note=$3,decided_by=$4,decided_at=NOW(),updated_at=NOW() WHERE id=$1',[id,input.decision,input.note.trim(),u.id]);await event(c,u,id,input.decision,input.note.trim());
 await alert(c,id,[Number(row.owner_id)],`SM ${input.decision.toLowerCase()} your ${row.category} return for ${row.order_id}. ${input.note.trim()}`);
 if(input.decision==='Approved')await alert(c,id,await warehousePeople(c,row.warehouse_id),`Approved ${row.category} return from ${row.owner_name} for ${row.order_id}. Check quantities before receiving.`);
 return {id,status:input.decision};
}
export async function receiveReturnTransfer(c:C,u:Actor,id:string,input:any){
 await lockSalesStock(c);const row=await locked(c,id);
 if(!warehouseAllowed(u,row.warehouse_id))throw Error('Only the assigned warehouse can inspect this return.');
 if(row.status==='Received')return {id,status:'Received',alreadyReceived:true};
 if(row.status!=='Approved')throw Error('SM must approve this return before warehouse receipt.');
 if(input.inspected!==true||!Array.isArray(input.lines)||typeof input.note!=='string'||input.note.length>2000)throw Error('Check the goods and confirm inspection before receiving.');
 const expected=row.lines as any[];if(input.lines.length!==expected.length||new Set(input.lines.map((l:any)=>l.linkedOrderLineId)).size!==expected.length)throw Error('Enter checked quantities for every approved item.');
 for(const line of expected){const actual=input.lines.find((l:any)=>l.linkedOrderLineId===line.linkedOrderLineId);if(!actual||typeof actual.quantity!=='number'||!Number.isFinite(actual.quantity)||Math.abs(actual.quantity-line.quantity)>0.0000001)throw Error('Checked quantity does not match approved quantity. Flag a discrepancy instead of receiving.');}
 if((await c.query("SELECT 1 FROM delivery_exceptions WHERE order_id=$1 AND bill_adjusted_at IS NOT NULL",[row.order_id])).rowCount)throw Error('Use the delivery exception receipt. Stock cannot be added twice.');
 await validateLinkedSalesReturn(c,{mode:'Adhoc',linkedOrderId:row.order_id,shopId:row.shop_id,warehouseId:row.warehouse_id,lines:expected},{...u,role:'Warehouse Manager',roles:['Warehouse Manager']});
 const auditNote=`${row.note}\nSM: ${row.decision_note||'Approved'}.\nWarehouse inspection: ${input.note.trim()||'Quantity and condition verified'}. Received by ${u.fullName}.`;
 for(const line of expected){const blocked=row.category!=='Normal';await c.query(`INSERT INTO sales_returns(id,return_group_id,mode,linked_order_id,linked_order_line_id,shop_id,warehouse_id,product_sku,quantity,rate,reason,note,created_by) VALUES($1,$2,'Adhoc',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,['SRL-'+randomUUID(),id,row.order_id,line.linkedOrderLineId,row.shop_id,row.warehouse_id,line.productSku,line.quantity,line.rate,line.reason,auditNote,row.owner_name]);
 await c.query(`INSERT INTO inventory_lots(lot_id,source_order_id,source_type,warehouse_id,product_sku,quantity_available,quantity_reserved,quantity_blocked,status,return_condition) VALUES($1,$2,'Sales Return',$3,$4,$5,0,$6,$7,$8)`,['LOT-'+randomUUID(),id,row.warehouse_id,line.productSku,blocked?0:line.quantity,blocked?line.quantity:0,blocked?'Blocked':'Available',row.category]);}
 await c.query("UPDATE sales_return_transfers SET status='Received',warehouse_note=$2,received_by=$3,received_at=NOW(),updated_at=NOW() WHERE id=$1",[id,input.note.trim(),u.id]);await event(c,u,id,'Warehouse received',auditNote);await alert(c,id,[Number(row.owner_id),...await managers(c)],`Warehouse received ${row.category} return for ${row.order_id}. ${row.category==='Normal'?'Available stock updated.':'Moved to '+row.category+' stock; unavailable for billing.'}`);return {id,status:'Received'};
}
export async function flagReturnDiscrepancy(c:C,u:Actor,id:string,input:any){const row=await locked(c,id);if(!warehouseAllowed(u,row.warehouse_id))throw Error('Only the assigned warehouse can inspect this return.');if(row.status!=='Approved')throw Error('Only approved returns can be inspected.');if(typeof input.note!=='string'||!input.note.trim()||input.note.length>2000)throw Error('Describe the quantity or condition mismatch.');await c.query("UPDATE sales_return_transfers SET status='Discrepancy',warehouse_note=$2,updated_at=NOW() WHERE id=$1",[id,input.note.trim()]);await event(c,u,id,'Warehouse discrepancy',input.note.trim());await alert(c,id,[Number(row.owner_id),...await managers(c)],`Warehouse found a mismatch for ${row.order_id}: ${input.note.trim()}. Stock unchanged. SM must reject for a corrected submission.`);return {id,status:'Discrepancy'};}
