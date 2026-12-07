import type {PoolClient} from 'pg';
import {isSalesTeamManager,type AppUser} from '@aapoorti-b2b/domain';
type C=Pick<PoolClient,'query'>;
export async function salesStatusReport(c:C,u:AppUser,person?:number,options:{page?:number;filter?:string;search?:string}={}){
 const manager=isSalesTeamManager(u);
 if(person!==undefined&&(!Number.isSafeInteger(person)||(!manager&&person!==u.id)))throw Error('You can view only your own sales status.');
 const requested=options.page??1,filter=options.filter||'all',search=(options.search||'').trim();
 if(!Number.isSafeInteger(requested)||requested<1||requested>100000||!['pending','delivery','collection','delivered','cancelled','all'].includes(filter)||search.length>160)throw Error('Choose a valid status filter, search and page.');
 const args=[manager,['s1','s2','s3','s4','amar','ashish','gaurav','sachin','sm'],u.id,person??null];
 const scope="(($1 AND u.username=ANY($2)) OR (NOT $1 AND u.id=$3)) AND ($4::bigint IS NULL OR u.id=$4)";
 const people=(await c.query(`SELECT u.id,u.username,u.full_name FROM users u WHERE u.active=TRUE AND ${scope} ORDER BY u.username`,args)).rows;
 const base=`WITH scoped AS (
  SELECT so.*,COALESCE(so.cart_id,so.id) AS reference,c.name AS customer
  FROM sales_orders so JOIN users u ON u.id=so.salesman_id LEFT JOIN counterparties c ON c.id=so.shop_id WHERE ${scope}
 ), grouped AS (
  SELECT reference,salesman_id,customer,ARRAY_AGG(id) AS line_ids,MIN(created_at) AS created_at,
   COALESCE(SUM(quantity) FILTER(WHERE status<>'Cancelled'),0) AS quantity,
   COALESCE(SUM(total_amount) FILTER(WHERE status<>'Cancelled'),0) AS value,
   BOOL_AND(status='Cancelled') AS cancelled,ARRAY_AGG(DISTINCT status ORDER BY status) AS statuses,
   BOOL_OR(status NOT IN ('Cancelled','Delivered','Closed')) AS delivery_pending
  FROM scoped GROUP BY reference,salesman_id,customer
 ), orders AS (
  SELECT g.*,COALESCE(a.paid,0) AS paid_amount,CASE WHEN g.cancelled THEN 0 ELSE GREATEST(0,COALESCE(a.pending,g.value)) END AS pending_amount
  FROM grouped g LEFT JOIN LATERAL (
   SELECT SUM(l.paid_amount) AS paid,SUM(l.pending_amount) AS pending FROM ledger_entries l
   WHERE l.side='Sales' AND CASE WHEN EXISTS(SELECT 1 FROM ledger_entries cart WHERE cart.side='Sales' AND cart.linked_order_id=g.reference)
    THEN l.linked_order_id=g.reference ELSE l.linked_order_id=ANY(g.line_ids) END
  ) a ON TRUE
 )`;
 const aggregates=(await c.query(base+` SELECT salesman_id,
  COUNT(*) FILTER(WHERE NOT cancelled) AS orders,SUM(value) AS booked_value,
  COUNT(*) FILTER(WHERE delivery_pending) AS delivery_pending,COUNT(*) FILTER(WHERE pending_amount>0) AS collection_pending,
  SUM(pending_amount) AS pending_amount,COUNT(*) FILTER(WHERE NOT cancelled AND NOT delivery_pending) AS delivered,
  COUNT(*) FILTER(WHERE cancelled) AS cancelled FROM orders GROUP BY salesman_id`,args)).rows;
 const approvals=(await c.query(`SELECT r.owner_id,COUNT(*) AS count FROM sales_control_requests r JOIN users u ON u.id=r.owner_id WHERE r.status='Pending' AND ${scope} GROUP BY r.owner_id`,args)).rows;
 const holds=(await c.query(`SELECT h.owner_id,COUNT(*) AS count FROM sales_cart_holds h JOIN users u ON u.id=h.owner_id WHERE h.state='Draft' AND h.expires_at>NOW() AND jsonb_array_length(h.lines)>0 AND ${scope} GROUP BY h.owner_id`,args)).rows;
 const where=` WHERE ($5='' OR reference ILIKE $5 ESCAPE '\\' OR COALESCE(customer,'') ILIKE $5 ESCAPE '\\') AND (
  $6='all' OR ($6='pending' AND (delivery_pending OR pending_amount>0)) OR ($6='delivery' AND delivery_pending)
  OR ($6='collection' AND pending_amount>0) OR ($6='delivered' AND NOT cancelled AND NOT delivery_pending) OR ($6='cancelled' AND cancelled))`;
 const searchArg=search?'%'+search.replace(/[\\%_]/g,'\\$&')+'%':'';
 const params=[...args,searchArg,filter];
 const total=Number((await c.query(base+' SELECT COUNT(*) AS total FROM orders'+where,params)).rows[0].total);
 const page=Math.min(requested,Math.max(1,Math.ceil(total/10)));
 const rows=(await c.query(base+` SELECT reference,salesman_id,customer,created_at,quantity,value,cancelled,statuses,delivery_pending,pending_amount,paid_amount FROM orders${where}
  ORDER BY (NOT cancelled AND (delivery_pending OR pending_amount>0)) DESC,created_at ASC,reference ASC LIMIT 10 OFFSET $7`,[...params,(page-1)*10])).rows;
 const orders=rows.map(row=>({reference:row.reference,salesmanId:Number(row.salesman_id),customer:row.customer||'',createdAt:new Date(row.created_at).toISOString(),quantity:Number(row.quantity),value:Number(row.value),cancelled:row.cancelled,statuses:row.statuses,deliveryPending:row.delivery_pending,pendingAmount:Number(row.pending_amount),paidAmount:Number(row.paid_amount)}));
 const summary=people.map(person=>{const member=aggregates.find(a=>Number(a.salesman_id)===Number(person.id));return {id:Number(person.id),username:person.username,fullName:person.full_name,orders:Number(member?.orders||0),bookedValue:Number(member?.booked_value||0),deliveryPending:Number(member?.delivery_pending||0),collectionPending:Number(member?.collection_pending||0),pendingAmount:Number(member?.pending_amount||0),delivered:Number(member?.delivered||0),cancelled:Number(member?.cancelled||0),approvals:Number(approvals.find(r=>Number(r.owner_id)===Number(person.id))?.count||0),carts:Number(holds.find(r=>Number(r.owner_id)===Number(person.id))?.count||0)};});
 return {summary,orders,total,page,pageSize:10,filter,search,asOf:new Date().toISOString()};
}
