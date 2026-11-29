import type {PoolClient} from 'pg';
import type {AppUser} from '@aapoorti-b2b/domain';
import {validateWorkflowKey,type WorkflowKey} from './workflow-channel.js';
type Db=Pick<PoolClient,'query'>;
type Actor=Pick<AppUser,'id'|'username'|'fullName'|'role'|'roles'>&{warehouseIds?:string[]};
export async function resolveWorkflowKey(db:Db,input:WorkflowKey,u:Actor):Promise<WorkflowKey>{
 const key=validateWorkflowKey(input),roles=u.roles?.length?u.roles:[u.role],admin=roles.includes('Admin'),sm=u.username.toLowerCase()==='sm'&&roles.includes('Sales');
 let rows:any[]=[],task:any,owner:number|undefined;
 if(key.kind==='collection-visit'){
  const report=(await db.query('SELECT * FROM collection_visit_reports WHERE id=$1',[key.id])).rows[0];if(!report||!(admin||sm||Number(report.agent_id)===u.id))throw Error('Collection visit unavailable.');return key;
 }
 if(key.kind==='delivery-exception'){
  const report=(await db.query('SELECT * FROM delivery_exceptions WHERE id=$1',[key.id])).rows[0];if(!report)throw Error('Delivery report unavailable.');owner=Number(report.salesman_id);task=(await db.query('SELECT * FROM delivery_tasks WHERE id=$1',[report.task_id])).rows[0];rows=[{warehouse_id:report.warehouse_id,salesman_id:report.salesman_id}];
 }else if(key.kind.endsWith('-dco')){
  task=(await db.query('SELECT * FROM delivery_tasks WHERE id=$1 OR consignment_id=$1 ORDER BY id LIMIT 1',[key.id])).rows[0];
  if(!task)throw Error('DCO unavailable.');key.id=task.id;rows=[{warehouse_id:task.warehouse_id}];
  if(!rows[0].warehouse_id)rows=(task.route_json||[]).filter((s:any)=>s.warehouseId).map((s:any)=>({warehouse_id:s.warehouseId}));
  if(!rows.length||!rows[0].warehouse_id)rows=(await db.query('SELECT DISTINCT warehouse_id FROM delivery_dockets WHERE consignment_id=$1',[task.consignment_id||''])).rows;
 }else{
  if(key.kind==='warehouse-so'&&key.id.startsWith('review:')){const r=(await db.query('SELECT cart_id FROM whatsapp_packing_reviews WHERE id=$1',[key.id.slice(7)])).rows[0];if(!r)throw Error('Packing review unavailable.');key.id=r.cart_id;}
  if(key.kind==='return-so'&&key.id.startsWith('transfer:')){const r=(await db.query('SELECT order_id,owner_id FROM sales_return_transfers WHERE id=$1',[key.id.slice(9)])).rows[0];if(!r)throw Error('Return handover unavailable.');key.id=r.order_id;owner=Number(r.owner_id);}
  const purchase=key.kind==='warehouse-po',table=purchase?'purchase_orders':'sales_orders';
  rows=(await db.query(`SELECT * FROM ${table} WHERE COALESCE(cart_id,id)=$1 OR id=$1 ORDER BY id`,[key.id])).rows;
  if(!rows.length)throw Error('Order unavailable.');key.id=rows[0].cart_id||rows[0].id;
 }
 const warehouse=roles.includes('Warehouse Manager')&&rows.length>0&&rows.every(row=>row.warehouse_id&&(!u.warehouseIds?.length||u.warehouseIds.includes(row.warehouse_id)));
 const own=roles.includes('Sales')&&rows.length>0&&rows.every(row=>Number(row.salesman_id)===u.id);
 const purchaser=roles.includes('Purchaser')&&rows.every(row=>Number(row.purchaser_id)===u.id);
 const assigned=async(t:any)=>Boolean(t&&String(t.assigned_to||'').split(',').some((a:string)=>a.trim().toLowerCase()===u.username.toLowerCase()||(a.trim().toLowerCase()===u.fullName.toLowerCase()&&!otherNames)));
 const otherNames=(await db.query('SELECT 1 FROM users WHERE active AND id<>$1 AND lower(full_name)=lower($2) LIMIT 1',[u.id,u.fullName])).rowCount;
 let permitted=admin;
 if(key.kind==='warehouse-so')permitted ||= warehouse||own||sm;
 if(key.kind==='warehouse-po')permitted ||= warehouse||purchaser;
 if(key.kind==='warehouse-dco')permitted ||= warehouse||(roles.includes('Delivery Manager')&&rows.length>0&&rows.every(row=>row.warehouse_id&&(!u.warehouseIds?.length||u.warehouseIds.includes(row.warehouse_id))));
 if(key.kind==='delivery-dco')permitted ||= await assigned(task);
 if(key.kind==='delivery-exception')permitted ||= sm||warehouse||(own&&owner===u.id)||await assigned(task);
 if(key.kind==='collection-so'||key.kind==='return-so'){
  permitted ||= sm||own||(key.kind==='return-so'&&(warehouse||owner===u.id));
  if(!permitted){const f=await db.query(`SELECT 1 FROM sales_collection_assignments WHERE order_id=$1 AND collector_username=$2 UNION ALL SELECT 1 FROM retailer_collection_followups WHERE order_id=$1 AND collector_username=$2`,[key.id,u.username]);permitted=Boolean(f.rowCount);}
  const tagged=key.kind==='collection-so'?(await db.query("SELECT collector_username FROM sales_collection_assignments WHERE order_id=$1 UNION ALL SELECT collector_username FROM retailer_collection_followups WHERE order_id=$1 AND collector_username IS NOT NULL LIMIT 1",[key.id])).rows[0]?.collector_username:undefined;
  if(!permitted&&(key.kind==='return-so'||key.kind==='collection-so'&&(!tagged||tagged===u.username)))for(const t of (await db.query("SELECT * FROM delivery_tasks WHERE side='Sales' AND status NOT IN ('Cancelled','Canceled') AND (linked_order_id=$1 OR linked_order_ids_json @> to_jsonb(ARRAY[$1::text]) OR EXISTS(SELECT 1 FROM jsonb_array_elements(route_json) s WHERE s->>'orderId'=$1))",[key.id])).rows)if(await assigned(t)){permitted=true;break;}
 }
 if(!permitted)throw Error('This SO / DCO / case is not assigned to your role.');return key;
}

export async function requestWorkflowKeys(db:Db,path:string,body:any,u:Actor):Promise<WorkflowKey[]>{
 const roles=u.roles?.length?u.roles:[u.role],warehouse=roles.includes('Warehouse Manager');let keys:WorkflowKey[]=[];body=body||{};const parts=path.split('/').filter(Boolean).map(decodeURIComponent);
 const add=(kind:string,id:unknown)=>{if(typeof id==='string'&&id)keys.push({kind,id});};
 if(path==='/receipt-checks')add('warehouse-po',body.purchaseOrderId);
 if(parts[0]==='sales-orders'&&parts.length===2&&!['cart','reset-operational'].includes(parts[1]))add('warehouse-so',parts[1]);
 if(path==='/delivery-dockets')for(const id of body.linkedOrderIds||[])add('warehouse-so',id);
 if(path==='/delivery-consignments'){const ids=(await db.query('SELECT DISTINCT s.cart_id,s.id FROM delivery_dockets d JOIN sales_orders s ON s.id=d.sales_order_id WHERE d.id=ANY($1::text[])',[body.docketIds||[]])).rows;for(const r of ids)add('warehouse-so',r.cart_id||r.id);}
 if(parts[0]==='delivery-tasks'&&parts.length===2&&!['merge','upload-proof'].includes(parts[1]))add(warehouse?'warehouse-dco':'delivery-dco',parts[1]);
 if(path==='/delivery-tasks'&&body.side==='Sales')for(const id of body.linkedOrderIds||[body.linkedOrderId])add('warehouse-so',id);
 if(path==='/delivery-tasks/merge')for(const id of body.taskIds||[])add(warehouse?'warehouse-dco':'delivery-dco',id);
 if(parts[0]==='delivery-dcos'&&parts[1])add('delivery-dco',parts[1]);
 if(path==='/payments'&&body.side==='Sales')add('collection-so',body.linkedOrderId);
 if(parts[0]==='whatsapp'&&parts[1]==='finance'&&parts[2]==='collections')add('collection-so',parts[3]);
 if(parts[0]==='whatsapp'&&parts[1]==='packing-reviews'&&parts[2])add('warehouse-so',parts[3]==='open'?parts[2]:'review:'+parts[2]);
 if(parts[0]==='delivery-exceptions'&&parts[1])add(parts[2]==='open'?'delivery-dco':'delivery-exception',parts[1]);
 if(parts[0]==='sales-return-transfers'&&!['notifications'].includes(parts[1]))add('return-so',parts[1]?'transfer:'+parts[1]:body.linkedOrderId);
 if(path==='/collection-desk/assign')add('collection-so',body.orderId);
 if(path==='/collection-desk/reports')for(const id of body.orderIds||[])add('collection-so',id);
 if(parts[0]==='collection-desk'&&parts[1]==='reports'&&parts[2])add('collection-visit',parts[2]);
 if(path==='/notes'&&body.entityType==='Sales Order'&&String(body.note).startsWith('Collection assignment:'))add('collection-so',body.entityId);
 const result:WorkflowKey[]=[];for(const key of keys){const resolved=await resolveWorkflowKey(db,key,u);if(!result.some(r=>r.kind===resolved.kind&&r.id===resolved.id))result.push(resolved);}return result;
}
