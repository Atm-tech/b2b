import type {PoolClient} from 'pg';
import type {WorkflowStop,WorkflowTrack,WorkflowSearchResult} from '@aapoorti-b2b/domain';
type Row=Record<string,any>;
type Db=Pick<PoolClient,'query'>;
export type TrackingFacts={side:'Sales'|'Purchase';orders:Row[];payments:Row[];tasks:Row[];receipts:Row[];dockets:Row[];packing:Row[];assignment:Row[];ledger:Row[];returns:Row[];exceptions:Row[];refunds:Row[];credits:Row[];channels:Row[];visits:Row[];creditBalances?:Row[];otherReturns?:Row[];approvals?:Row[]};
const amount=(n:unknown)=>Number.isFinite(Number(n))?Number(n):0;
const sum=(rows:Row[],key:string)=>rows.reduce((n,r)=>n+amount(r[key]),0);
const refs=(rows:Row[])=>rows.map(r=>({reference:String(r.id||r.grc_number||r.order_id||'Record'),status:String(r.status||r.verification_status||'Recorded'),at:r.created_at?new Date(r.created_at).toISOString():undefined}));
const verified=(p:Row)=>['Verified','Resolved'].includes(p.verification_status);
export class TrackerLookupError extends Error { constructor(message:string,public status:number){super(message);} }

export async function searchWorkflowOrders(db:Db,query:string,side:'Sales'|'Purchase'|'Auto',page=1):Promise<WorkflowSearchResult>{
 const q=query.trim().toLowerCase(),words=q.split(/\s+/).filter(Boolean),numeric=/^\d{4,}$/.test(q),pageSize=10;
 const result=await db.query(`WITH grouped AS (
  SELECT 'Sales'::text AS side,COALESCE(o.cart_id,o.id) AS reference,COALESCE(p.name,'Unknown customer') AS party,MIN(o.created_at) AS created_at,ARRAY_AGG(DISTINCT o.status) AS statuses,STRING_AGG(o.id,' ') AS aliases
  FROM sales_orders o LEFT JOIN counterparties p ON p.id=o.shop_id WHERE $3 IN ('Auto','Sales') GROUP BY COALESCE(o.cart_id,o.id),p.name
  UNION ALL
  SELECT 'Purchase'::text AS side,COALESCE(o.cart_id,o.id) AS reference,COALESCE(p.name,'Unknown supplier') AS party,MIN(o.created_at) AS created_at,ARRAY_AGG(DISTINCT o.status) AS statuses,STRING_AGG(o.id,' ') AS aliases
  FROM purchase_orders o LEFT JOIN counterparties p ON p.id=o.supplier_id WHERE $3 IN ('Auto','Purchase') GROUP BY COALESCE(o.cart_id,o.id),p.name
 ), matches AS (
  SELECT *,CASE WHEN lower(reference)=$1 THEN 0 WHEN $4 AND right(regexp_replace(reference,'[^0-9]','','g'),length($1))=$1 THEN 1 WHEN left(lower(reference),length($1))=$1 THEN 2 WHEN left(lower(party),length($1))=$1 THEN 3 ELSE 4 END AS rank
  FROM grouped WHERE NOT EXISTS(SELECT 1 FROM unnest($2::text[]) word WHERE strpos(lower(reference||' '||party||' '||aliases),word)=0)
  OR ($4 AND right(regexp_replace(reference,'[^0-9]','','g'),length($1))=$1)
 ) SELECT reference,side,party,created_at,statuses,COUNT(*) OVER() AS total FROM matches ORDER BY rank,created_at DESC,reference,side LIMIT 10 OFFSET $5`,[q,words,side,numeric,(page-1)*pageSize]);
 return {items:result.rows.map(r=>({reference:r.reference,side:r.side,party:r.party,createdAt:new Date(r.created_at).toISOString(),statuses:r.statuses})),total:Number(result.rows[0]?.total||0),page,pageSize};
}

/** Pure projection: status evidence is read, never advanced or repaired by this tracker. */
export function buildWorkflowTrack(f:TrackingFacts,now=new Date().toISOString()):WorkflowTrack{
 const sales=f.side==='Sales',first=f.orders[0],reference=first.cart_id||first.id;
 const active=f.orders.filter(o=>o.status!=='Cancelled'),cancelled=!active.length;
 const createdAt=f.orders.map(o=>new Date(o.created_at).toISOString()).sort()[0];
 const bill=active.reduce((n,o)=>n+amount(o.total_amount)+(sales?amount(o.delivery_charge):0),0);
 const accepted=f.payments.filter(p=>['Submitted','Verified','Resolved'].includes(p.verification_status));
 const submitted=sum(accepted,'amount'),verifiedAmount=sum(f.payments.filter(verified),'amount');
 const unverified=f.payments.filter(p=>!['Verified','Resolved','Rejected'].includes(p.verification_status));
 const creditApplied=sum(f.credits.filter(r=>r.target_order_id===reference),'amount');
 const ledgerPending=f.ledger.length?sum(f.ledger,'pending_amount'):null;
 const owner=[...new Set(f.orders.map(o=>o.owner_name).filter(Boolean))].join(', ')||'Not recorded';
 const collector=f.assignment[0]?.collector_username||'Not assigned';
 const agent=[...new Set(f.tasks.map(t=>t.assigned_to).filter(Boolean))].join(', ')||'Not assigned';
 const stops:WorkflowStop[]=[];
 const add=(list:WorkflowStop[],id:string,title:string,role:string,assigned:string,state:WorkflowStop['state'],summary:string,actions:string[],rows:Row[]=[])=>list.push({id,title,role,owner:assigned,state,summary,actions:state==='complete'||state==='not-required'?[]:actions,evidence:refs(rows)});
 const delivered=sales&&active.length>0&&active.every(o=>['Delivered','Closed'].includes(o.status));
 const received=!sales&&active.length>0&&active.every(o=>amount(o.quantity_received)>=amount(o.quantity_ordered));
 const terminal=sales?delivered:received;
 const isDraft=active.some(o=>o.status==='Draft');
 add(stops,'order','Order confirmed',sales?'Salesperson':'Purchaser',owner,cancelled?'not-required':isDraft?'current':'complete',cancelled?'All order lines cancelled.':f.orders.map(o=>o.status).filter((v,i,a)=>a.indexOf(v)===i).join(' / '),['Review party, items, quantities, warehouse, price and terms; confirm the order.'],f.orders);
 if(sales){
  const self=active.length>0&&active.every(o=>o.delivery_mode==='Self Collection');
  const readyDockets=active.every(o=>f.dockets.some(d=>d.sales_order_id===o.id&&d.status!=='Pending Packing'));
  const reviewsOpen=f.packing.filter(p=>!['Finalized','Financial Review'].includes(p.status));
  const packed=active.length>0&&readyDockets&&!reviewsOpen.length;
  const packingRole=reviewsOpen.some(p=>['Sales Review Required','Override Approval Required'].includes(p.status))?'SM':reviewsOpen.some(p=>p.status==='Awaiting Retailer')?'Customer / Salesperson':'Warehouse';
  add(stops,'packing','Count and pack',packingRole,packingRole==='SM'?'SM':packingRole==='Warehouse'?'Warehouse team':owner,cancelled?'not-required':reviewsOpen.length?'blocked':packed?'complete':terminal?'unknown':isDraft?'waiting':'current',reviewsOpen.length?reviewsOpen.map(p=>p.status).join(' / '):packed?'Checked dockets recorded.':terminal?'Order completed, but packing evidence is missing.':'Physical item/weight checks and approved final bill required.',['Count goods and weight against the SO.','Resolve packing review, shortage and customer acceptance requirements.','Finalise the approved bill and prepare checked dockets.'],[...f.packing,...f.dockets]);
  add(stops,'dco','DCO / agent',self?'Warehouse':'Delivery Manager',self?'Customer self-collection':agent,cancelled||self?'not-required':f.tasks.length&&agent!=='Not assigned'?'complete':terminal?'unknown':packed?'current':'waiting',self?'Customer collects directly at warehouse.':f.tasks.length?f.tasks.map(t=>t.id+' / '+t.status).join('; '):'No linked delivery task recorded.',['Bundle ready dockets into a DCO.','Assign the authorised agent and confirm acceptance.'],f.tasks);
  const agentAccepted=f.tasks.length>0&&f.tasks.every(t=>['Picked','Handed Over','Delivered'].includes(t.status));
  add(stops,'agent-acceptance','Agent acceptance','Out Delivery',agent,cancelled||self?'not-required':agentAccepted?'complete':terminal?'unknown':f.tasks.length?'current':'waiting',agentAccepted?'Assigned agent acceptance recorded.':'Agent acceptance is pending.',['Accept the assigned trip and confirm the correct warehouse and SO list.'],f.tasks);
  const handover=active.length>0&&active.every(o=>f.dockets.some(d=>d.sales_order_id===o.id&&['Out for Delivery','Delivered'].includes(d.status))||f.tasks.some(t=>(t.route_json||[]).some((s:Row)=>s.orderId===reference&&s.warehouseReached&&['Handed Over','Delivered'].includes(t.status))));
  add(stops,'handover','Goods handed over','Warehouse',self?'Warehouse / customer':agent,cancelled?'not-required':handover?'complete':terminal?'unknown':packed&&(self||agentAccepted)?'current':'waiting',handover?'Physical dispatch/handover status recorded.':terminal?'Completed status exists; handover proof needs review.':'Goods remain at the warehouse until physical handover.',['Count actual goods with the receiver.','Record handover and required proof; confirm one stock deduction.'],f.dockets.filter(d=>['Out for Delivery','Delivered'].includes(d.status)));
  const openException=f.exceptions.some(e=>!['Retry Scheduled','Withdrawn'].includes(e.status)&&!e.warehouse_received_at);
  const stopEvidence=f.tasks.flatMap(t=>(t.route_json||[]).filter((s:Row)=>s.orderId===reference));
  const deliveredByStop=stopEvidence.length>0&&stopEvidence.every(s=>s.delivered===true);
  add(stops,'delivery',self?'Customer collected':'Customer delivery',self?'Warehouse':'Out Delivery',self?'Customer / warehouse':agent,cancelled?'not-required':openException?'blocked':delivered||deliveredByStop?'complete':active.some(o=>['Delivered','Closed'].includes(o.status))?'partial':handover?'current':'waiting',openException?'A delivery exception or return remains unresolved.':delivered||deliveredByStop?'Delivery/collection acceptance recorded.':'Customer acceptance is pending.',['Record accepted items and delivery proof.','For shop closed/refusal: submit an exception and obtain the SM retry/return decision.'],[...f.tasks.filter(t=>(t.route_json||[]).some((s:Row)=>s.orderId===reference&&s.delivered)),...f.exceptions]);
 }else{
  const direct=active.length>0&&active.every(o=>o.delivery_mode==='Dealer Delivery');
  const picked=f.tasks.some(t=>['Picked','Handed Over','Delivered'].includes(t.status));
  add(stops,'pickup','Supplier pickup',direct?'Supplier':'In Delivery',direct?'Supplier drop':agent,cancelled||direct?'not-required':picked?'complete':f.tasks.length?'current':received?'unknown':isDraft?'waiting':'current',direct?'Supplier delivers directly to warehouse.':picked?'Pickup movement recorded.':'Pickup assignment or supplier collection is pending.',['Confirm supplier readiness and required payment clearance.','Assign/accept pickup, count goods and record pickup proof.'],f.tasks);
  const qty=sum(active,'quantity_ordered'),qtyReceived=sum(active,'quantity_received');
  add(stops,'receipt','Warehouse receipt','Warehouse','Warehouse team',cancelled?'not-required':received?'complete':qtyReceived>0?'partial':picked||direct?'current':'waiting',`${qtyReceived} of ${qty} ordered units recorded received.`,['Count SKU, unit, actual quantity, condition and weight.','Record exact partial/full receipt with receiver and proof.','Keep the remainder open with an owner.'],f.receipts);
  const flagged=f.receipts.filter(r=>r.flagged);
  add(stops,'inspection','Receipt / difference review',flagged.length?'Purchaser / Warehouse':'Warehouse',flagged.length?owner:'Warehouse team',cancelled?'not-required':flagged.length?'blocked':received&&f.receipts.length?'complete':received?'unknown':'waiting',flagged.length?'Flagged receipts require documented resolution; this tracker will not assume they are cleared.':received&&f.receipts.length?'Receipt evidence exists; verify any condition-specific records.':received?'Received quantity exists without matching receipt-check evidence.':'Waiting for physical receipt evidence.',['Resolve any short/excess, weight or condition discrepancy.','Retain accepted stock and blocked-condition evidence; obtain supervisor review for unresolved flags.'],f.receipts);
 }
 const money:WorkflowStop[]=[];
 if(sales)add(money,'collector','Collector assigned','Salesperson / SM',collector,cancelled?'not-required':collector!=='Not assigned'?'complete':'current',collector==='Not assigned'?'No current SO collection assignment.':'Current authorised collector: '+collector,['Tag the collector on SO confirmation.','SM must record a reasoned/versioned transfer when changing ownership.'],f.assignment);
 const paidEnough=submitted+creditApplied>=bill-.009;
 add(money,'payment',sales?'Customer receipts':'Supplier payment',sales?'Collection person':'Accounts',sales?collector:'Accounts team',cancelled&&bill===0?'not-required':paidEnough?'complete':submitted>0?'partial':'current',`Bill ${bill.toFixed(2)}; submitted/verified receipts ${submitted.toFixed(2)}; linked credit ${creditApplied.toFixed(2)}.`,[sales?'Collect only the live outstanding amount on the assigned SO.':'Check supplier/PO, beneficiary, approvals and advance adjustment before actual payout.','Record amount, mode, reference and evidence; do not duplicate a submitted payment.'],f.payments);
 const cash=f.payments.filter(p=>p.mode==='Cash'&&p.verification_status!=='Rejected');
 const cashVerified=cash.length>0&&cash.every(verified);
 add(money,'cash','Cash acceptance','Accounts',sales?collector:'Accounts team',!cash.length?'not-required':cashVerified?'complete':f.tasks.some(t=>t.cash_handover_marked)?'partial':'unknown',!cash.length?'No cash receipt/payout recorded.':cashVerified?'Cash payments have Accounts verification recorded.':'A cash record alone does not prove physical office/supplier acceptance.',['Match physical cash, receiver acknowledgement, amount and reference.','Complete Accounts verification; a trip handover marker alone is not settlement.'],cash);
 const settled=verifiedAmount+creditApplied>=bill-.009&&unverified.length===0;
 add(money,'verification','Accounts verification','Accounts','Accounts team',settled?'complete':unverified.length?'current':paidEnough?'current':'waiting',`${verifiedAmount.toFixed(2)} verified; ${unverified.length} records awaiting verification.`,['Match bank/cash evidence and original bill.','Verify or resolve submitted receipts and differences before financial closure.'],f.payments.filter(verified));
 const excess=Math.max(0,verifiedAmount-bill);
 const excessDocumented=excess<.009||(f.creditBalances||[]).length>0||sum(f.credits.filter(r=>r.source_order_id===reference),'amount')+sum(f.refunds.filter(r=>r.status==='Verified'),'amount')>=excess-.009;
 if(excess>.009)add(money,'excess-credit','Verified excess / credit','Accounts','Accounts team',excessDocumented?'complete':'unknown',`${excess.toFixed(2)} verified excess; ${excessDocumented?'linked credit/refund records exist.':'no linked credit or refund resolution recorded.'}`,['Reconcile verified excess to available credit, an allocated balance or an authorised refund.','Retain the original reference and avoid double use.'],[...(f.creditBalances||[]),...f.credits.filter(r=>r.source_order_id===reference)]);
 const unresolvedRefund=f.refunds.some(r=>!['Verified','Cancelled','Rejected'].includes(r.status));
 const receivedLaterReturns=f.returns.some(r=>r.status==='Received');
 const openReturns=f.returns.some(r=>!['Received','Rejected'].includes(r.status));
 const refund:WorkflowStop[]=[];
 for(const a of f.approvals||[])add(refund,'approval-'+a.id,a.kind+' approval',a.status==='Pending'?'SM':'Salesperson',a.status==='Pending'?'SM':owner,['Used','Rejected'].includes(a.status)?'complete':'current',`${a.status}: ${a.reason||''}`,[a.status==='Pending'?'Review the request, source SO and reason; record the SM decision.':'Apply the authorised amendment through the order workflow, or resolve the unused approval.','Respect current stock controls; an old approval cannot bypass strict stock mode.'],[a]);
 for(const r of f.otherReturns||[])add(refund,'recorded-return-'+r.id,sales?'Historical sales return':'Supplier return','Accounts / Warehouse / '+(sales?'SM':'Purchaser'),r.created_by||owner,'unknown',`${amount(r.quantity)} units recorded returned. Receipt, acknowledgement and financial resolution must be checked.`,['Check the original reference, physical return evidence and counterparty acknowledgement.','Link the approved financial adjustment; a return entry alone does not prove settlement.'],[r]);
 for(const r of f.returns){
  const state:WorkflowStop['state']=r.status==='Received'?'complete':r.status==='Rejected'?'not-required':r.status==='Discrepancy'?'blocked':'current';
  add(refund,'return-'+r.id,'Return '+r.category,r.status==='Pending SM'?'SM':r.status==='Discrepancy'?'SM / Requester':'Warehouse',r.status==='Pending SM'?'SM':r.owner_name||owner,state,r.status,['SM: review eligible quantity and condition.','Warehouse: count actual goods and record receipt/category.','Do not increase usable stock on approval alone.'],[r]);
 }
 for(const e of f.exceptions)add(refund,'exception-'+e.id,'Delivery exception',e.status==='Pending Seller'?'SM':'Delivery / Warehouse',e.agent_username||agent,e.warehouse_received_at||['Retry Scheduled','Withdrawn'].includes(e.status)?'complete':'blocked',e.status,['Review report and current goods custody.','Record authorised retry/return decision and required warehouse acceptance.'],[e]);
 for(const v of f.visits)add(refund,'visit-'+v.id,'Visit approval',v.status==='Pending SM'?'SM':'Delivery / Collection',v.agent_username||collector,v.status==='Pending SM'?'current':'complete',`${v.kind}: ${v.status}`,['Review visit evidence and decide retry/return with reason and next deadline.'],[v]);
 for(const r of f.refunds)add(refund,'refund-'+r.id,'Refund',r.status==='Requested'?'SM / Authorised approver':'Accounts','Accounts / approver',['Verified','Cancelled','Rejected'].includes(r.status)?'complete':'current',`${r.status}: ${amount(r.amount).toFixed(2)}`,['Check eligible verified credit and prior allocations.','Record approval, actual payout/proof and final Accounts verification.'],[r]);
 if(receivedLaterReturns)add(refund,'return-finance','Later-return financial resolution','Accounts','Accounts team','unknown','Stock-only return receipt does not prove invoice/credit/refund adjustment.',['Link the approved Accounts adjustment or completed return-finance case.','Verify the original bill and avoid a duplicate credit/refund.'],f.returns.filter(r=>r.status==='Received'));
 const allGoodsComplete=stops.every(s=>['complete','not-required'].includes(s.state));
 const ledgerMatches=ledgerPending!==null&&ledgerPending<=.009;
 const noSettlement=cancelled&&!f.payments.length&&!f.refunds.length&&!f.returns.length&&!(f.otherReturns||[]).length;
 const reconciled=allGoodsComplete&&settled&&ledgerMatches&&excessDocumented&&!openReturns&&!unresolvedRefund&&!receivedLaterReturns&&!(f.otherReturns||[]).length&&!(f.approvals||[]).some(a=>['Pending','Approved'].includes(a.status))&&!f.visits.some(v=>v.status==='Pending SM')&&!f.exceptions.some(e=>!e.warehouse_received_at&&!['Retry Scheduled','Withdrawn'].includes(e.status));
 add(money,'closure','Reconciliation check','Accounts / Supervisor','Accounts / supervisor',noSettlement?'not-required':reconciled?'complete':allGoodsComplete&&settled&&(!ledgerMatches||!excessDocumented)?'unknown':'waiting',noSettlement?'Cancelled order with no linked settlement/return records.':!ledgerMatches&&settled?'Payments appear covered, but the ledger is missing or still pending; Accounts review required.':'Recorded milestones only; supervisor closing approval remains a separate operational step.',['Reconcile ledger, payments, custody and any linked return/refund effects.','Resolve missing evidence and record supervisor closing approval through the operational process.'],f.ledger);
 const lanes=[{id:'goods',title:'Goods route',stops},{id:'money',title:'Money route',stops:money},...(refund.length?[{id:'exceptions',title:'Returns / exceptions',stops:refund}]:[])];
 for(const lane of lanes)for(let i=0;i<lane.stops.length;i++){const next=lane.stops.slice(i+1).find(s=>s.state!=='not-required');lane.stops[i].nextMilestone=next?{id:next.id,title:next.title,role:next.role}:null;}
 const nextActions=lanes.flatMap(lane=>lane.stops.filter(s=>['current','partial','blocked','unknown'].includes(s.state)).map(s=>({stopId:s.id,laneId:lane.id,title:s.title,role:s.role,owner:s.owner,action:s.actions[0]})));
 return {reference,side:f.side,party:first.party_name||'Party not recorded',createdAt,asOf:now,statuses:[...new Set(f.orders.map(o=>String(o.status)))],warehouses:[...new Set(f.orders.map(o=>String(o.warehouse_id)))],cohort:'Unclassified',cancelled,amounts:{bill,submitted,verified:verifiedAmount,creditApplied,ledgerPending,unverifiedCount:unverified.length},lanes,nextActions,channels:f.channels.filter(r=>r.channel).map(r=>({kind:r.kind,reference:r.entity_id,channel:r.channel,version:r.version}))};
}

export async function loadWorkflowTrack(db:Db,reference:string,side:'Sales'|'Purchase'|'Auto'){
 const matches:{side:'Sales'|'Purchase';reference:string}[]=[];
 for(const kind of ['Sales','Purchase'] as const){if(side!=='Auto'&&side!==kind)continue;const table=kind==='Sales'?'sales_orders':'purchase_orders';
  const result=await db.query(`SELECT DISTINCT COALESCE(cart_id,id) AS reference FROM ${table} WHERE lower(id)=lower($1) OR lower(COALESCE(cart_id,id))=lower($1)`,[reference]);for(const row of result.rows)matches.push({side:kind,reference:row.reference});
 }
 if(!matches.length)throw new TrackerLookupError('No SO or PO matches this exact reference.',404);
 if(matches.length>1)throw new TrackerLookupError('Reference is ambiguous. Select SO or PO and enter the full reference.',409);
 const match=matches[0],sales=match.side==='Sales',table=sales?'sales_orders':'purchase_orders',owner=sales?'salesman_id':'purchaser_id',party=sales?'shop_id':'supplier_id';
 const orders=(await db.query(`SELECT o.*,u.full_name AS owner_name,p.name AS party_name FROM ${table} o LEFT JOIN users u ON u.id=o.${owner} LEFT JOIN counterparties p ON p.id=o.${party} WHERE COALESCE(o.cart_id,o.id)=$1 ORDER BY o.created_at,o.id`,[match.reference])).rows;
 const ids=[match.reference,...orders.map(o=>o.id)];const get=async(sql:string,args:unknown[]=[ids])=>(await db.query(sql,args)).rows;
 const payments=await get('SELECT * FROM payments WHERE side=$2 AND linked_order_id=ANY($1::text[]) ORDER BY created_at,id',[ids,match.side]);
 const tasks=await get(`SELECT * FROM delivery_tasks WHERE side=$2 AND (linked_order_id=ANY($1::text[]) OR linked_order_ids_json ?| $1::text[] OR EXISTS(SELECT 1 FROM jsonb_array_elements(route_json) st WHERE st->>'orderId'=ANY($1::text[]))) ORDER BY created_at,id`,[ids,match.side]);
 const ledger=await get('SELECT * FROM ledger_entries WHERE side=$2 AND linked_order_id=ANY($1::text[])',[ids,match.side]);
 const f:TrackingFacts={side:match.side,orders,payments,tasks,ledger,receipts:[],dockets:[],packing:[],assignment:[],returns:[],exceptions:[],refunds:[],credits:[],channels:[],visits:[]};
 if(sales){
  f.dockets=await get('SELECT * FROM delivery_dockets WHERE sales_order_id=ANY($1::text[]) ORDER BY created_at,id');
  f.packing=await get('SELECT * FROM whatsapp_packing_reviews WHERE cart_id=ANY($1::text[]) ORDER BY created_at,id');
  f.assignment=await get('SELECT * FROM sales_collection_assignments WHERE order_id=ANY($1::text[])');
  f.approvals=await get('SELECT * FROM sales_control_requests WHERE target=ANY($1::text[]) ORDER BY created_at,id');
  f.returns=await get('SELECT * FROM sales_return_transfers WHERE order_id=ANY($1::text[]) ORDER BY created_at,id');
  f.otherReturns=await get('SELECT r.* FROM sales_returns r WHERE (r.linked_order_id=ANY($1::text[]) OR r.linked_order_line_id=ANY($1::text[])) AND NOT EXISTS(SELECT 1 FROM sales_return_transfers t WHERE t.id=r.return_group_id) ORDER BY r.created_at,r.id');
  f.exceptions=await get("SELECT * FROM delivery_exceptions WHERE order_id=ANY($1::text[]) AND status<>'Withdrawn' ORDER BY created_at,id");
  f.refunds=await get('SELECT * FROM retailer_refunds WHERE source_order_id=ANY($1::text[]) ORDER BY created_at,id');
  f.credits=await get('SELECT * FROM retailer_credit_allocations WHERE target_order_id=ANY($1::text[]) OR source_order_id=ANY($1::text[])');
  f.creditBalances=await get('SELECT * FROM retailer_credit_balances WHERE source_order_id=ANY($1::text[])');
  f.visits=await get('SELECT * FROM collection_visit_reports WHERE order_ids ?| $1::text[] ORDER BY created_at,id');
 }else{
  f.receipts=await get('SELECT * FROM receipt_checks WHERE purchase_order_id=ANY($1::text[]) ORDER BY created_at,grc_number');
  f.otherReturns=await get('SELECT * FROM purchase_returns WHERE linked_order_id=ANY($1::text[]) OR linked_order_line_id=ANY($1::text[]) ORDER BY created_at,id');
 }
 f.channels=await get('SELECT * FROM workflow_channels WHERE entity_id=ANY($1::text[])',[ [...ids,...tasks.map(t=>t.id),...f.returns.map(r=>r.id),...f.exceptions.map(e=>e.id),...f.visits.map(v=>v.id)] ]);
 return buildWorkflowTrack(f);
}
