import type {PoolClient} from 'pg';
import type {AppUser} from '@aapoorti-b2b/domain';
import {isUatAdmin,uatEnabled} from './uat.js';
import {lockSalesStock} from './sales-controls.js';
type Db=Pick<PoolClient,'query'>;
const tables=['whatsapp_outbox_events','whatsapp_outbox','delivery_exception_photos','delivery_exception_events','delivery_exception_notifications','delivery_exceptions','whatsapp_packing_events','whatsapp_packing_notifications','whatsapp_packing_reviews','whatsapp_confirmation_events','whatsapp_confirmation_notifications','whatsapp_confirmation_followups','whatsapp_shortage_events','whatsapp_shortage_notifications','whatsapp_shortage_lines','whatsapp_shortage_portions','whatsapp_shortage_cases','whatsapp_order_events','whatsapp_order_draft_lines','whatsapp_order_drafts','sales_return_transfer_events','sales_return_transfer_notifications','sales_return_transfers','retailer_credit_allocations','retailer_credit_balances','retailer_refunds','retailer_collection_followups','retailer_finance_events','retailer_finance_failures','whatsapp_open_case_assignments','collection_visit_reports','sales_collection_assignment_events','sales_collection_assignments','workflow_channel_events','workflow_channels','workflow_whatsapp_actions','workflow_whatsapp_sessions','sales_control_events','sales_control_requests','sales_stock_watches','sales_cart_holds','sales_special_prices','payments','receipt_checks','inventory_lots','ledger_entries','purchase_returns','sales_returns','probationary_sales','note_records','delivery_dockets','delivery_tasks','delivery_consignments','sales_orders','purchase_orders','sales_order_change_history'];
const predicate=`EXISTS(SELECT 1 FROM unnest($1::text[]) ref WHERE strpos(to_jsonb(t)::text,to_json(ref)::text)>0 OR (to_jsonb(t)->>'case_key')=ANY(ARRAY['draft:'||ref,'shortage:'||ref,'packing:'||ref,'return:'||ref,'collection:'||ref,'refund:'||ref,'finance:'||ref,'closure:'||ref]))`;
export async function initializeUatReset(db:Db){await db.query(`CREATE TABLE IF NOT EXISTS uat_reset_history(request_id UUID PRIMARY KEY,run_id UUID NOT NULL REFERENCES uat_runs(id),actor TEXT NOT NULL,removed_counts JSONB NOT NULL,previous_events JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);}
async function plan(db:Db,id:string,user:AppUser){
 if(!isUatAdmin(user)||!uatEnabled())throw Error('Only local Admin can reset test data with WhatsApp sending disabled.');
 const run=(await db.query('SELECT * FROM uat_runs WHERE id=$1',[id])).rows[0];if(!run)throw Error('UAT run not found.');
 const tag='UAT-'+String(run.id).slice(0,8).toUpperCase();if(run.sku!==tag+'-PRODUCT'||run.supplier_id!==tag+'-SUPPLIER'||run.shop_id!==tag+'-CUSTOMER')throw Error('Test master identity does not match this run. Reset refused.');
 const refs=new Set<string>([run.sku,run.supplier_id,run.shop_id]);const rows:Record<string,any[]>={};
 const present=(await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_name=ANY($1::text[])",[tables])).rows.map(r=>r.table_name);
 for(let pass=0;pass<6;pass++){
  const before=refs.size;
  for(const table of tables.filter(t=>present.includes(t))){const found=(await db.query(`SELECT to_jsonb(t) AS data FROM ${table} t WHERE ${predicate}`,[[...refs]])).rows.map(r=>r.data);rows[table]=found;for(const row of found)for(const key of ['id','cart_id','grc_number','consignment_id','balance_draft_id'])if(typeof row[key]==='string'&&row[key])refs.add(row[key]);}
  if(refs.size===before)break;if(pass===5)throw Error('Test links exceeded the safe reset scope. Review this run before resetting.');
 }
 const orderRefs=new Set<string>();for(const table of ['sales_orders','purchase_orders'])for(const row of rows[table]||[]){if(row.product_sku!==run.sku||(table==='sales_orders'?row.shop_id!==run.shop_id:row.supplier_id!==run.supplier_id))throw Error('A test order/cart contains real products. Separate it before resetting.');orderRefs.add(row.id);if(row.cart_id)orderRefs.add(row.cart_id);}
 for(const row of rows.delivery_tasks||[]){const links=[row.linked_order_id,...(row.linked_order_ids_json||[]),...(row.route_json||[]).map((s:any)=>s.orderId)].filter(Boolean);if(links.some(r=>!orderRefs.has(r)))throw Error('A delivery route includes non-test orders. Separate the route before resetting.');}
 for(const row of rows.collection_visit_reports||[])if((row.order_ids||[]).some((r:string)=>!orderRefs.has(r)))throw Error('A visit report includes non-test orders. Reset refused.');
 for(const row of rows.retailer_credit_allocations||[])if(!orderRefs.has(row.source_order_id)||!orderRefs.has(row.target_order_id))throw Error('Test credit is linked to a non-test bill. Reset refused.');
 for(const row of rows.sales_cart_holds||[])if((row.lines||[]).some((l:any)=>l.productSku!==run.sku))throw Error('A cart mixes real and test products. Reset refused.');
 const productRefs=(value:any):string[]=>Array.isArray(value)?value.flatMap(productRefs):value&&typeof value==='object'?Object.entries(value).flatMap(([key,v])=>['productSku','product_sku'].includes(key)&&typeof v==='string'?[v]:productRefs(v)):[];
 for(const row of rows.sales_control_requests||[])if(productRefs(row.payload).some(sku=>sku!==run.sku))throw Error('An approval request mixes real and test products. Reset refused.');
 for(const table of ['workflow_whatsapp_sessions','workflow_whatsapp_actions'])for(const row of rows[table]||[])if((row.leases||[]).some((lease:any)=>lease.id&&!refs.has(lease.id)))throw Error('A WhatsApp session also contains real work. Reset refused.');
 const consignments=(rows.delivery_consignments||[]).map(r=>r.id);
 if(consignments.length&&(await db.query('SELECT 1 FROM delivery_dockets WHERE consignment_id=ANY($1::text[]) AND product_sku<>$2 LIMIT 1',[consignments,run.sku])).rowCount)throw Error('A consignment includes real goods. Separate it before resetting.');
 for(const row of rows.whatsapp_order_draft_lines||[])if(row.product_sku!==run.sku)throw Error('A linked draft mixes test and real products. Reset refused.');
 return {run,refs:[...refs],rows,present,counts:Object.fromEntries(Object.entries(rows).filter(([,r])=>r.length).map(([t,r])=>[t,r.length]))};
}
export async function previewUatReset(db:Db,id:string,user:AppUser){const p=await plan(db,id,user);return {runId:id,label:p.run.label,counts:p.counts,kept:['Test product, supplier and customer','Tester accounts and passwords','A reset audit entry','Uploaded proof files'],scope:'Only records linked to this UAT run will be removed.'};}
export async function resetUat(db:Db,id:string,user:AppUser,input:{confirmation:string;requestId:string}){
 if(!isUatAdmin(user)||!uatEnabled())throw Error('Only local Admin can reset UAT.');
 if(input.confirmation!=='RESET'||!/^[0-9a-f-]{36}$/i.test(input.requestId||''))throw Error('Type RESET and provide a valid reset request ID.');
 await db.query("SELECT pg_advisory_xact_lock(hashtextextended('uat-create',0))");await lockSalesStock(db);
 await db.query('SELECT id FROM uat_runs WHERE id=$1 FOR UPDATE',[id]);
 const replay=(await db.query('SELECT run_id FROM uat_reset_history WHERE request_id=$1',[input.requestId])).rows[0];if(replay){if(replay.run_id!==id)throw Error('Reset request belongs to another run.');return {ok:true,replayed:true};}
 if((await db.query("SELECT 1 FROM uat_runs WHERE status='Active' AND id<>$1",[id])).rowCount)throw Error('Another UAT run is active. Reset that run or archive it first.');
 await db.query("SET LOCAL lock_timeout='5s'");
 const present=(await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_name=ANY($1::text[]) ORDER BY table_name",[tables])).rows.map(r=>r.table_name);
 if(present.length)await db.query('LOCK TABLE '+present.join(',')+' IN SHARE ROW EXCLUSIVE MODE');
 const p=await plan(db,id,user);
 const events=(await db.query('SELECT actor,action,detail,created_at FROM uat_events WHERE run_id=$1 ORDER BY id',[id])).rows;
 // Child tables precede parents; FK failures roll back the complete reset.
 const fks=(await db.query(`SELECT child.relname AS child,parent.relname AS parent FROM pg_constraint fk JOIN pg_class child ON child.oid=fk.conrelid JOIN pg_class parent ON parent.oid=fk.confrelid JOIN pg_namespace n ON n.oid=child.relnamespace WHERE fk.contype='f' AND n.nspname=current_schema()`)).rows;
 const rank=(table:string,seen=new Set<string>()):number=>{if(seen.has(table))throw Error('Cyclic test-data dependency; reset refused.');const next=new Set([...seen,table]);return Math.max(0,...fks.filter(f=>f.child===table&&f.parent!==table&&p.present.includes(f.parent)&&(p.rows[f.parent]?.length||0)>0).map(f=>1+rank(f.parent,next)));};
 const ordered=p.present.filter(t=>p.rows[t]?.length).sort((a:string,b:string)=>rank(b)-rank(a)||tables.indexOf(a)-tables.indexOf(b));const removed:Record<string,number>={};
 for(const table of ordered){const result=await db.query(`DELETE FROM ${table} t WHERE ${predicate}`,[p.refs]);if(result.rowCount)removed[table]=result.rowCount;}
 if(p.present.includes('sales_order_change_history')){const result=await db.query(`DELETE FROM sales_order_change_history t WHERE ${predicate}`,[p.refs]);if(result.rowCount)removed.sales_order_change_history=(removed.sales_order_change_history||0)+result.rowCount;}
 await db.query("UPDATE products SET rsp=15,mrp=20,default_weight_kg=1,tolerance_kg=0,tolerance_percent=0 WHERE sku=$1",[p.run.sku]);
 await db.query('DELETE FROM uat_checks WHERE run_id=$1',[id]);await db.query('DELETE FROM uat_events WHERE run_id=$1',[id]);
 await db.query("UPDATE uat_runs SET status='Active',created_at=NOW() WHERE id=$1",[id]);
 await db.query('INSERT INTO uat_reset_history(request_id,run_id,actor,removed_counts,previous_events) VALUES($1,$2,$3,$4::jsonb,$5::jsonb)',[input.requestId,id,user.username,JSON.stringify(removed),JSON.stringify(events)]);
 await db.query("INSERT INTO uat_events(run_id,actor,action,detail) VALUES($1,$2,'Reset and restarted',$3)",[id,user.username,JSON.stringify({removed,kept:'Masters, accounts, proof files and reset audit. No real orders changed.'})]);
 return {ok:true,replayed:false,removed};
}
