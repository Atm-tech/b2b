import type {PoolClient} from 'pg';
import {isFieldReturnUser,isSalesTeamManager,type AppUser} from '@aapoorti-b2b/domain';
type Actor=Pick<AppUser,'id'|'username'|'fullName'|'role'|'roles'>;type C=Pick<PoolClient,'query'>;
export function canRequestSalesReturn(u:Actor){return !isSalesTeamManager(u)&&((u.roles?.length?u.roles:[u.role]).includes('Sales')||isFieldReturnUser(u));}
// Parameters are actor ID, exact login, display name, Sales-role flag, field-role flag.
// Display-name assignments are honored only when that name identifies one active user.
export const returnAccessPredicate=`(($4 AND s.salesman_id=$1) OR ($5 AND (
 EXISTS(SELECT 1 FROM delivery_tasks t WHERE t.side='Sales' AND t.status NOT IN ('Cancelled','Canceled') AND EXISTS(SELECT 1 FROM regexp_split_to_table(t.assigned_to,',') a WHERE lower(trim(a))=lower($2) OR (lower(trim(a))=lower($3) AND NOT EXISTS(SELECT 1 FROM users other WHERE other.active=TRUE AND other.id<>$1 AND lower(other.full_name)=lower($3)))) AND (t.linked_order_id IN (s.id,COALESCE(s.cart_id,s.id)) OR t.linked_order_ids_json @> to_jsonb(ARRAY[s.id]) OR t.linked_order_ids_json @> to_jsonb(ARRAY[COALESCE(s.cart_id,s.id)]) OR EXISTS(SELECT 1 FROM jsonb_array_elements(t.route_json) stop WHERE stop->>'orderId' IN (s.id,COALESCE(s.cart_id,s.id)))))
 OR EXISTS(SELECT 1 FROM sales_collection_assignments ca WHERE ca.order_id=COALESCE(s.cart_id,s.id) AND ca.collector_username=$2)
 OR EXISTS(SELECT 1 FROM retailer_collection_followups f WHERE f.order_id IN (s.id,COALESCE(s.cart_id,s.id)) AND lower(f.collector_username)=lower($2))
 OR lower(trim(COALESCE((SELECT substring(n.note from length('Collection assignment:')+1) FROM note_records n WHERE n.entity_type='Sales Order' AND n.entity_id IN (s.id,COALESCE(s.cart_id,s.id)) AND n.note LIKE 'Collection assignment:%' ORDER BY n.created_at DESC,n.id DESC LIMIT 1),'')))=lower($2)
 )))`;
export const returnAccessArgs=(u:Actor)=>[u.id,u.username,u.fullName,(u.roles?.length?u.roles:[u.role]).includes('Sales'),!(u.roles?.length?u.roles:[u.role]).includes('Sales')&&isFieldReturnUser(u)];
export async function assertReturnOrderAccess(c:C,u:Actor,ids:string[]){if(!canRequestSalesReturn(u))throw Error('Use a salesperson, assigned delivery or collection account.');const rows=(await c.query(`SELECT s.id FROM sales_orders s WHERE s.id=ANY($6::text[]) AND ${returnAccessPredicate}`,[...returnAccessArgs(u),ids])).rows;if(rows.length!==new Set(ids).size)throw Error('Return only your own or explicitly assigned sales orders.');}
export async function eligibleReturnOrders(c:C,u:Actor){if(isSalesTeamManager(u)){
 const rows=(await c.query("SELECT s.id,s.cart_id,s.created_at,s.status,p.name AS shop_name,u.full_name AS salesman_name FROM sales_orders s LEFT JOIN counterparties p ON p.id=s.shop_id LEFT JOIN users u ON u.id=s.salesman_id ORDER BY s.created_at DESC,s.id")).rows;
 return {orders:rows.map(r=>({id:r.id,cartId:r.cart_id,shopName:r.shop_name,salesmanName:r.salesman_name,status:r.status,createdAt:r.created_at})),parties:[]};
 }
 if(!canRequestSalesReturn(u))throw Error('Return access is not available for this account.');const rows=(await c.query(`SELECT s.*,p.name AS shop_name,users.full_name AS salesman_name FROM sales_orders s LEFT JOIN counterparties p ON p.id=s.shop_id LEFT JOIN users ON users.id=s.salesman_id WHERE s.status<>'Cancelled' AND ${returnAccessPredicate} ORDER BY s.created_at DESC,s.id`,returnAccessArgs(u))).rows;
 const ids=rows.map(r=>r.id),skus=[...new Set(rows.map(r=>r.product_sku))],warehouseIds=[...new Set(rows.map(r=>r.warehouse_id))];
 const products=(await c.query('SELECT sku,name,unit FROM products WHERE sku=ANY($1::text[]) ORDER BY name',[skus])).rows;
 const warehouses=(await c.query('SELECT id,name FROM warehouses WHERE id=ANY($1::text[]) ORDER BY name',[warehouseIds])).rows;
 const returned=(await c.query('SELECT r.*,p.name AS shop_name FROM sales_returns r LEFT JOIN counterparties p ON p.id=r.shop_id WHERE r.linked_order_line_id=ANY($1::text[]) ORDER BY r.created_at DESC',[ids])).rows;
 const pending=(await c.query("SELECT l->>'linkedOrderLineId' id,SUM((l->>'quantity')::double precision) quantity FROM sales_return_transfers t CROSS JOIN LATERAL jsonb_array_elements(t.lines) l WHERE t.status IN ('Pending SM','Approved','Discrepancy') AND l->>'linkedOrderLineId'=ANY($1::text[]) GROUP BY l->>'linkedOrderLineId'",[ids])).rows;
 const pendingQuantities:Record<string,number>=Object.fromEntries(ids.map(id=>[id,0]));for(const row of pending)pendingQuantities[row.id]=Number(row.quantity);
 const parties=returnAccessArgs(u)[3]?(await c.query("SELECT DISTINCT p.id,p.name FROM whatsapp_retailers wr JOIN counterparties p ON p.id=wr.counterparty_id WHERE wr.active=TRUE AND wr.salesman_id=$1 AND p.type='Shop'",[u.id])).rows:[];
 return {parties,orders:rows.map(r=>({id:r.id,cartId:r.cart_id||undefined,salesmanId:Number(r.salesman_id),salesmanName:r.salesman_name,shopId:r.shop_id,shopName:r.shop_name,warehouseId:r.warehouse_id,productSku:r.product_sku,quantity:Number(r.quantity),rate:Number(r.rate),status:r.status,createdAt:new Date(r.created_at).toISOString()})),products,warehouses,pendingQuantities,returns:returned.map(r=>({id:r.id,returnGroupId:r.return_group_id,linkedOrderId:r.linked_order_id,linkedOrderLineId:r.linked_order_line_id,productSku:r.product_sku,quantity:Number(r.quantity),rate:Number(r.rate),shopName:r.shop_name,reason:r.reason,note:r.note,createdAt:new Date(r.created_at).toISOString()}))};
}
