import type { PoolClient } from 'pg';
import { isSalesTeamManager,type AppUser } from '@aapoorti-b2b/domain';
type C=Pick<PoolClient,'query'>;
export async function salesStatusReport(c:C,u:AppUser,person?:number){
 const manager=isSalesTeamManager(u);
 if(person!==undefined&&(!Number.isSafeInteger(person)||(!manager&&person!==u.id)))throw Error('You can view only your own sales status.');
 const args=[manager,['s1','s2','s3','s4','sm'],u.id,person??null];
 const scope="(($1 AND u.username=ANY($2)) OR (NOT $1 AND u.id=$3)) AND ($4::bigint IS NULL OR u.id=$4)";
 const people=(await c.query(`SELECT u.id,u.username,u.full_name FROM users u WHERE ${scope} ORDER BY u.username`,args)).rows.map(row=>({id:Number(row.id),username:row.username,fullName:row.full_name}));
 const rows=(await c.query(`SELECT COALESCE(so.cart_id,so.id) AS reference,so.id,so.salesman_id,so.quantity,so.total_amount,so.status,so.created_at,c.name AS customer FROM sales_orders so JOIN users u ON u.id=so.salesman_id LEFT JOIN counterparties c ON c.id=so.shop_id WHERE ${scope} ORDER BY so.created_at DESC,so.id`,args)).rows;
 const ledger=(await c.query(`SELECT l.linked_order_id,l.paid_amount,l.pending_amount FROM ledger_entries l WHERE l.side='Sales' AND l.linked_order_id IN (SELECT so.id FROM sales_orders so JOIN users u ON u.id=so.salesman_id WHERE ${scope} UNION SELECT so.cart_id FROM sales_orders so JOIN users u ON u.id=so.salesman_id WHERE ${scope})`,args)).rows;
 const ledgerMap=new Map<string,any[]>();for(const row of ledger)ledgerMap.set(row.linked_order_id,[...(ledgerMap.get(row.linked_order_id)||[]),row]);
 const groups=new Map<string,any[]>();for(const row of rows)groups.set(row.reference,[...(groups.get(row.reference)||[]),row]);
 const orders=[...groups].map(([reference,lines])=>{
  const active=lines.filter(line=>line.status!=='Cancelled');const cancelled=active.length===0;
  const cartAccounts=ledgerMap.get(reference)||[];
  const accounts=cartAccounts.length?cartAccounts:lines.flatMap(line=>ledgerMap.get(line.id)||[]);
  const value=active.reduce((n,line)=>n+Number(line.total_amount),0);
  return {reference,salesmanId:Number(lines[0].salesman_id),customer:lines[0].customer||'',createdAt:new Date(lines[0].created_at).toISOString(),quantity:active.reduce((n,line)=>n+Number(line.quantity),0),value,cancelled,statuses:[...new Set(lines.map(line=>line.status))],deliveryPending:active.some(line=>!['Delivered','Closed'].includes(line.status)),pendingAmount:cancelled?0:accounts.length?Math.max(0,accounts.reduce((n,item)=>n+Number(item.pending_amount),0)):value,paidAmount:accounts.reduce((n,item)=>n+Number(item.paid_amount),0)};
 });
 const approvals=(await c.query(`SELECT r.owner_id,COUNT(*) AS count FROM sales_control_requests r JOIN users u ON u.id=r.owner_id WHERE r.status='Pending' AND ${scope} GROUP BY r.owner_id`,args)).rows;
 const holds=(await c.query(`SELECT h.owner_id,COUNT(*) AS count FROM sales_cart_holds h JOIN users u ON u.id=h.owner_id WHERE h.state='Draft' AND h.expires_at>NOW() AND jsonb_array_length(h.lines)>0 AND ${scope} GROUP BY h.owner_id`,args)).rows;
 const summary=people.map(member=>{const own=orders.filter(order=>order.salesmanId===member.id),active=own.filter(order=>!order.cancelled);return {...member,orders:active.length,bookedValue:active.reduce((n,order)=>n+order.value,0),deliveryPending:own.filter(order=>order.deliveryPending).length,collectionPending:own.filter(order=>order.pendingAmount>0).length,pendingAmount:own.reduce((n,order)=>n+order.pendingAmount,0),delivered:active.filter(order=>!order.deliveryPending).length,cancelled:own.filter(order=>order.cancelled).length,approvals:Number(approvals.find(row=>Number(row.owner_id)===member.id)?.count||0),carts:Number(holds.find(row=>Number(row.owner_id)===member.id)?.count||0)};});
 return {summary,orders,asOf:new Date().toISOString()};
}
