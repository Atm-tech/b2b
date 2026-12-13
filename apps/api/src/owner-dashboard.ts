import {productionOwnerRows} from './production-owner.js';
import express from 'express';
import {isOwnerAccount,ownerWorkingMinutes,type AppUser,type OwnerDelay,type OwnerOrder,type OwnerPerformance,type OwnerReport,type OwnerTab,type OwnerCompletion} from '@aapoorti-b2b/domain';
import type {PoolClient} from 'pg';
type Db=Pick<PoolClient,'query'>;
type Deps={getUser:(token:string)=>Promise<AppUser|null>;read:<T>(run:(db:Db)=>Promise<T>)=>Promise<T>};
export function ownerBoundary(getUser:Deps['getUser']):express.RequestHandler{return async(req,res,next)=>{
 const token=req.headers.authorization?.replace(/^Bearer /,'');if(!token){next();return;}
 try{const user=await getUser(token);if(!isOwnerAccount(user)){next();return;}
  if((req.method==='GET'&&['/owner/dashboard','/auth/session'].includes(req.path))||(req.method==='POST'&&req.path==='/auth/logout')){next();return;}
  res.status(403).json({message:'MASTER has read-only owner dashboard access.'});
 }catch{res.status(503).json({message:'Unable to verify owner access.'});}
};}
const dateKey=(time:number)=>new Date(time+330*60000).toISOString().slice(0,10);
function day(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Choose valid dates.');const t=Date.parse(value+'T00:00:00+05:30');if(!Number.isFinite(t)||dateKey(t)!==value)throw Error('Choose valid dates.');return t;}
const round=(n:number)=>Math.round(n*100)/100;
const sum=(rows:any[],key:string)=>round(rows.reduce((s,r)=>s+Number(r[key]||0),0));
export function ownerCompletion(facts:any[],now:number):OwnerCompletion[]{
 const stages=[{stage:'Sales fulfilment',side:'Sales',payment:false},{stage:'Purchase receipt',side:'Purchase',payment:false},{stage:'Customer payment',side:'Sales',payment:true},{stage:'Supplier payment',side:'Purchase',payment:true}];
 return stages.map(({stage,side,payment})=>{
  const rows=facts.filter(f=>f.side===side);
  const done=(f:any)=>payment?Number(f.verified)+.005>=Number(f.bill):!f.goods_pending;
  const completed=rows.filter(done).length,pending=rows.length-completed;
  const overdue=rows.filter(f=>!done(f)&&(ownerWorkingMinutes(new Date(f.created_at).toISOString(),now)||0)>480).length;
  return {stage,total:rows.length,completed,pending,overdue,percent:rows.length?round(completed/rows.length*100):null};
 });
}
export async function ownerReport(db:Db,input:{tab?:string;from?:string;to?:string;page?:number;search?:string;role?:string;pending?:string},now=Date.now()):Promise<OwnerReport>{
 const tab=(input.tab||'home') as OwnerTab;if(!['home','purchase','sales','delays','team'].includes(tab))throw Error('Choose an owner dashboard tab.');
 const today=dateKey(now),from=input.from||today.slice(0,8)+'01',to=input.to||today;
 const start=day(from),end=day(to)+86400000;if(start>=end||end-start>3660*86400000)throw Error('Choose a date range of up to ten years.');
 const requested=input.page??1,search=(input.search||'').trim().toLowerCase();if(!Number.isSafeInteger(requested)||requested<1||requested>100000||search.length>160)throw Error('Choose a valid page and search.');
 const range=[new Date(start).toISOString(),new Date(end).toISOString()];
 // Older date ranges stay accessible without carrying legacy balances into production.
 const hasWorkspace=(await db.query("SELECT to_regclass('stock_v2_workspaces') AS found")).rows[0]?.found;
 const states=hasWorkspace?(await db.query("SELECT state FROM stock_v2_workspaces WHERE state->'opening'->>'sourceSha256' IS NOT NULL")).rows.map(r=>r.state):[];
 const productionStart=Math.min(...states.map(s=>Date.parse(s.opening.cutoff)));
 const production=end>productionStart;
 const people=production?(await db.query('SELECT id,username,full_name,role,active FROM users')).rows:[];
 const live=productionOwnerRows(production?states:[],people,start,end);
 const facts=production?live.facts:(await db.query(`WITH lines AS (
  SELECT 'Sales'::text AS side,s.id,COALESCE(s.cart_id,s.id) AS reference,s.shop_id AS party_id,s.salesman_id AS owner_id,s.created_at,s.quantity AS quantity,0::double precision AS received,s.total_amount AS goods_value,s.total_amount+s.delivery_charge AS bill,s.status,
   s.status NOT IN ('Delivered','Closed','Cancelled') AS goods_pending
  FROM sales_orders s WHERE NOT EXISTS(SELECT 1 FROM uat_runs u WHERE u.sku=s.product_sku)
  UNION ALL
  SELECT 'Purchase',p.id,COALESCE(p.cart_id,p.id),p.supplier_id,p.purchaser_id,p.created_at,p.quantity_ordered,p.quantity_received,p.total_amount,p.total_amount,p.status,
   p.status NOT IN ('Closed','Cancelled') AND p.quantity_received<p.quantity_ordered
  FROM purchase_orders p WHERE NOT EXISTS(SELECT 1 FROM uat_runs u WHERE u.sku=p.product_sku)
 ), grouped AS (
  SELECT side,reference,party_id,owner_id,MIN(created_at) AS created_at,ARRAY_AGG(id) AS ids,ARRAY_AGG(DISTINCT status) AS statuses,
   SUM(quantity) AS quantity,SUM(received) AS received,SUM(goods_value) AS goods_value,SUM(bill) AS bill,BOOL_OR(goods_pending) AS goods_pending
  FROM lines WHERE status<>'Cancelled' GROUP BY side,reference,party_id,owner_id
 ), order_links AS (
  SELECT DISTINCT side,reference,UNNEST(ARRAY_APPEND(ids,reference)) AS id FROM grouped
 ), ledger_totals AS (
  SELECT side,linked_order_id,SUM(pending_amount) AS pending FROM ledger_entries GROUP BY side,linked_order_id
 ), line_ledger AS (
  SELECT k.side,k.reference,SUM(l.pending) AS pending FROM order_links k
  JOIN ledger_totals l ON l.side=k.side AND l.linked_order_id=k.id
  WHERE k.id<>k.reference GROUP BY k.side,k.reference
 ), paid AS (
  SELECT k.side,k.reference,
   SUM(p.amount) FILTER(WHERE p.verification_status IN ('Verified','Resolved')) AS verified,
   SUM(p.amount) FILTER(WHERE p.verification_status IN ('Submitted','Verified','Resolved')) AS accepted,
   COUNT(*) FILTER(WHERE p.verification_status NOT IN ('Verified','Resolved','Rejected')) AS unverified,
   MIN(p.created_at) FILTER(WHERE p.verification_status NOT IN ('Verified','Resolved','Rejected')) AS oldest_unverified
  FROM order_links k JOIN payments p ON p.side=k.side AND p.linked_order_id=k.id GROUP BY k.side,k.reference
 ), task_refs AS (
  SELECT id,side,assigned_to,status,created_at,linked_order_id AS reference FROM delivery_tasks
  UNION
  SELECT id,side,assigned_to,status,created_at,JSONB_ARRAY_ELEMENTS_TEXT(CASE WHEN JSONB_TYPEOF(linked_order_ids_json)='array' THEN linked_order_ids_json ELSE '[]'::jsonb END) FROM delivery_tasks
 ), latest_tasks AS (
  SELECT DISTINCT ON(k.side,k.reference) k.side,k.reference,t.assigned_to,t.status
  FROM order_links k JOIN task_refs t ON t.side=k.side AND t.reference=k.id
  ORDER BY k.side,k.reference,t.created_at DESC,t.id DESC
 ) SELECT g.*,u.username,u.full_name,c.name AS party,
  COALESCE(canonical.pending,line_ledger.pending,GREATEST(0,g.bill-COALESCE(paid.accepted,0))) AS ledger_pending,
  COALESCE(paid.verified,0) AS verified,COALESCE(paid.unverified,0) AS unverified,paid.oldest_unverified,
  assigned.collector_username,task.assigned_to,task.status AS task_status
 FROM grouped g LEFT JOIN users u ON u.id=g.owner_id LEFT JOIN counterparties c ON c.id=g.party_id
 LEFT JOIN ledger_totals canonical ON canonical.side=g.side AND canonical.linked_order_id=g.reference
 LEFT JOIN line_ledger ON line_ledger.side=g.side AND line_ledger.reference=g.reference
 LEFT JOIN paid ON paid.side=g.side AND paid.reference=g.reference
 LEFT JOIN sales_collection_assignments assigned ON g.side='Sales' AND assigned.order_id=g.reference
 LEFT JOIN latest_tasks task ON task.side=g.side AND task.reference=g.reference
 ORDER BY g.created_at,g.reference`)).rows;
 const selected=facts.filter(f=>new Date(f.created_at).getTime()>=start&&new Date(f.created_at).getTime()<end);
 const purchases=selected.filter(f=>f.side==='Purchase'),sales=selected.filter(f=>f.side==='Sales');
 const delays:OwnerDelay[]=[];
 const addDelay=(f:any,reason:string,role:string,owner:string,since:any,amount=0)=>{const stamp=new Date(since).toISOString(),minutes=ownerWorkingMinutes(stamp,now);if(minutes===null)return;const band=minutes<=480?0:Math.floor((minutes-480)/120)+1;delays.push({id:f.side+':'+f.reference+':'+reason,reference:f.reference,side:f.side,party:f.party||f.party_id,role,owner:owner||'Not assigned',reason,since:stamp,minutes:Math.floor(minutes),band:Math.min(band,8),amount:round(amount)});};
 for(const f of facts){
  if(f.goods_pending)addDelay(f,f.side==='Purchase'?'PO receipt pending':'SO fulfilment pending',f.side==='Purchase'?'Purchaser / Warehouse':f.task_status&&['Picked','Handed Over','Delivered'].includes(f.task_status)?'Delivery':'Warehouse',f.side==='Purchase'?'Purchaser / Warehouse team':f.task_status&&['Picked','Handed Over','Delivered'].includes(f.task_status)?f.assigned_to||'Delivery team':'Warehouse team',f.created_at);
  if(Number(f.ledger_pending)>.005)addDelay(f,f.side==='Purchase'?'Supplier payment pending':'Customer collection pending',f.side==='Purchase'?'Accounts':'Collection',f.side==='Purchase'?'Accounts team':f.collector_username||'Collection team',f.created_at,Number(f.ledger_pending));
  if(Number(f.unverified)>0)addDelay(f,'Receipt verification pending','Accounts','Accounts team',f.oldest_unverified||f.created_at);
 }
 delays.sort((a,b)=>Date.parse(a.since)-Date.parse(b.since)||a.id.localeCompare(b.id));
 const referenceIds=new Set(facts.flatMap(f=>[f.reference,...f.ids].map(id=>f.side+':'+id)));
 const hasReference=(side:string,id:string)=>referenceIds.has(side+':'+id);
 const users=production?people.filter(p=>p.active):tab==='team'?(await db.query('SELECT id,username,full_name,role FROM users WHERE active=TRUE')).rows:[];
 const byId=new Map(users.map(u=>[Number(u.id),u]));
 const actor=(value:string)=>{const name=String(value||'').trim();return users.find(u=>u.username.toLowerCase()===name.toLowerCase())||users.filter(u=>u.full_name===name).length===1&&users.find(u=>u.full_name===name)||{username:'',full_name:name?name+' (identity not confirmed)':'Not recorded'};};
 const performance:OwnerPerformance[]=[];
 const add=(role:string,person:any,metric:string,completed:number,quantity=0,value=0)=>{if(!completed)return;performance.push({role,username:person?.username||'',name:person?.full_name||'Not recorded',metric,completed,quantity:round(quantity),value:round(value)});};
 for(const side of ['Sales','Purchase'])for(const user of users){const own=selected.filter(f=>f.side===side&&Number(f.owner_id)===Number(user.id));add(side==='Purchase'?'Purchaser':'Sales',user,'Orders booked',own.length,sum(own,'quantity'),sum(own,'goods_value'));}
 const work=(sql:string,args:string[])=>tab==='team'?db.query(sql,args):Promise.resolve({rows:[] as any[]});
 const [receiptRows,returnRows,taskRows,paymentRows,dcoRows]=production?[
  {rows:live.receipts},{rows:live.returns},{rows:live.tasks},{rows:live.payments},{rows:[] as any[]}
 ]:await Promise.all([
  work(`SELECT r.receiver_id,COUNT(*) AS count,SUM(r.received_quantity) AS quantity FROM receipt_checks r JOIN purchase_orders p ON p.id=r.purchase_order_id WHERE r.created_at>=$1 AND r.created_at<$2 AND NOT EXISTS(SELECT 1 FROM uat_runs u WHERE u.sku=p.product_sku) GROUP BY r.receiver_id`,range),
  work(`SELECT received_by,COUNT(*) AS count,SUM((SELECT SUM((l->>'quantity')::numeric) FROM jsonb_array_elements(lines) l)) AS quantity FROM sales_return_transfers WHERE status='Received' AND received_at>=$1 AND received_at<$2 AND NOT EXISTS(SELECT 1 FROM uat_runs u WHERE u.shop_id=sales_return_transfers.shop_id) GROUP BY received_by`,range),
  work('SELECT id,assigned_to,side,status,linked_order_id,linked_order_ids_json FROM delivery_tasks WHERE created_at>=$1 AND created_at<$2',range),
  db.query('SELECT p.* FROM payments p WHERE p.created_at>=$1 AND p.created_at<$2',range),
  work(`SELECT COUNT(*) AS count FROM delivery_consignments d WHERE d.created_at>=$1 AND d.created_at<$2 AND EXISTS(SELECT 1 FROM delivery_dockets k JOIN sales_orders s ON s.id=k.sales_order_id WHERE k.consignment_id=d.id AND NOT EXISTS(SELECT 1 FROM uat_runs u WHERE u.sku=s.product_sku))`,range)
 ]);
 for(const row of receiptRows.rows)add('Warehouse',byId.get(Number(row.receiver_id)),'Receipt checks',Number(row.count),Number(row.quantity));
 // Validate packing references separately so UAT work never enters owner totals.
 const packingRefs=!production&&tab==='team'?(await db.query("SELECT cart_id,reported_by FROM whatsapp_packing_reviews WHERE status='Finalized' AND updated_at>=$1 AND updated_at<$2",range)).rows:[];
 for(const row of packingRefs)if(hasReference('Sales',row.cart_id))add('Warehouse',byId.get(Number(row.reported_by)),'Packing finalisations',1);
 for(const row of returnRows.rows)add('Warehouse',byId.get(Number(row.received_by)),'Returns inspected',Number(row.count),Number(row.quantity));
 for(const row of taskRows.rows)if([row.linked_order_id,...(row.linked_order_ids_json||[])].some(id=>hasReference(row.side,id))&&row.status==='Delivered')add(row.side==='Purchase'?'In Delivery':'Delivery',actor(row.assigned_to),'Completed assignments',1);
 const filteredPayments=paymentRows.rows.filter(p=>hasReference(p.side,p.linked_order_id));
 for(const row of filteredPayments){if(row.side==='Sales'&&['Submitted','Verified','Resolved'].includes(row.verification_status))add('Collection',actor(row.created_by),'Receipts recorded',1,0,Number(row.amount));if(['Verified','Resolved'].includes(row.verification_status))add('Accounts',actor(row.verified_by),'Receipts verified',1,0,Number(row.amount));}
 for(const name of live.consignments)add('Delivery Manager',actor(name),'DCOs prepared',1);
 add('Delivery Manager',{full_name:'Team - creator not recorded'},'DCOs prepared',Number(dcoRows.rows[0]?.count||0));
 const merged=new Map<string,OwnerPerformance>();for(const p of performance){const key=p.role+'|'+p.username+'|'+p.name+'|'+p.metric;const previous=merged.get(key);merged.set(key,previous?{...previous,completed:previous.completed+p.completed,quantity:round(previous.quantity+p.quantity),value:round(previous.value+p.value)}:p);}
 const team=[...merged.values()].sort((a,b)=>a.role.localeCompare(b.role)||b.completed-a.completed||a.name.localeCompare(b.name));
 const roleTotals=[...new Set(team.map(r=>r.role))].map(role=>{const rows=team.filter(r=>r.role===role);return {role,completed:sum(rows,'completed'),people:new Set(rows.map(r=>r.username||r.name)).size};});
 const matches=(r:any)=>!search||JSON.stringify(r).toLowerCase().includes(search);
 const orders=(rows:any[]):OwnerOrder[]=>rows.map(f=>({side:f.side,reference:f.reference,party:f.party||f.party_id,owner:f.username||'Not recorded',createdAt:new Date(f.created_at).toISOString(),quantity:Number(f.quantity),received:Number(f.received),goodsValue:Number(f.goods_value),bill:Number(f.bill),verified:Number(f.verified),pending:Math.max(0,Number(f.ledger_pending)),status:f.statuses.join(' / ')}));
 let items:(OwnerOrder|OwnerDelay|OwnerPerformance)[]=tab==='purchase'?orders(purchases):tab==='sales'?orders(sales):tab==='delays'?delays.filter(d=>(input.pending==='all'||d.minutes>480)&&(!input.role||d.role===input.role)):tab==='team'?team.filter(t=>!input.role||t.role===input.role):[];
 items=items.filter(matches);const total=items.length,page=Math.min(requested,Math.max(1,Math.ceil(total/10)));
 return {asOf:new Date(now).toISOString(),from:production&&start<productionStart?dateKey(productionStart):from,to,tab,completion:ownerCompletion(selected,now),summary:{purchases:purchases.length,purchaseValue:sum(purchases,'goods_value'),sales:sales.length,salesValue:sum(sales,'bill'),verifiedCollections:sum(filteredPayments.filter(p=>p.side==='Sales'&&['Verified','Resolved'].includes(p.verification_status)),'amount'),verifiedSupplierPayments:sum(filteredPayments.filter(p=>p.side==='Purchase'&&['Verified','Resolved'].includes(p.verification_status)),'amount'),unverifiedReceipts:facts.reduce((s,f)=>s+Number(f.unverified),0),pendingCollection:sum(facts.filter(f=>f.side==='Sales').map(f=>({pending:Math.max(0,Number(f.ledger_pending))})),'pending'),pendingSupplier:sum(facts.filter(f=>f.side==='Purchase').map(f=>({pending:Math.max(0,Number(f.ledger_pending))})),'pending'),pendingDeliveries:facts.filter(f=>f.side==='Sales'&&f.goods_pending).length,pendingReceipts:facts.filter(f=>f.side==='Purchase'&&f.goods_pending).length,delayedCases:delays.filter(d=>d.minutes>480).length},items:items.slice((page-1)*10,page*10),total,page,pageSize:10,roleTotals};
}
export function createOwnerRouter(deps:Deps){const router=express.Router();router.get('/dashboard',async(req,res)=>{try{
 const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!user){res.status(401).json({message:'Sign in to view the owner dashboard.'});return;}if(!isOwnerAccount(user)){res.status(403).json({message:'Owner login required.'});return;}
 res.setHeader('Cache-Control','no-store');res.json(await deps.read(db=>ownerReport(db,{tab:String(req.query.tab||'home'),from:req.query.from?String(req.query.from):undefined,to:req.query.to?String(req.query.to):undefined,page:req.query.page?Number(req.query.page):1,search:String(req.query.search||''),role:String(req.query.role||''),pending:String(req.query.pending||'late')})));
 }catch(error){res.status(400).json({message:error instanceof Error?error.message:'Unable to load owner dashboard.'});}});return router;}
