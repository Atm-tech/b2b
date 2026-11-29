import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {enqueueWhatsApp} from './whatsapp-outbox.js';
type Db=Pick<PoolClient,'query'>;
type Actor={id:number;username:string;fullName:string;role:string;roles:string[]};
const isSM=(u:Actor)=>u.username.toLowerCase()==='sm'&&[u.role,...u.roles].includes('Sales');
const isField=(u:Actor)=>[u.role,...u.roles].some(r=>['Collection Agent','Delivery','Out Delivery'].includes(r));
const manager=(u:Actor)=>isSM(u)||(u.roles?.length?u.roles:[u.role]).includes('Admin');
export async function assertCollectionActor(db:Db,order:string,u:Actor){
 if(!isField(u)||[u.role,...u.roles].some(r=>['Admin','Accounts','Sales'].includes(r)))return;
 const assignment=(await db.query('SELECT collector_username FROM sales_collection_assignments WHERE order_id=$1 OR order_id=(SELECT COALESCE(cart_id,id) FROM sales_orders WHERE id=$1) FOR SHARE',[order])).rows[0];
 if(assignment&&assignment.collector_username.toLowerCase()!==u.username.toLowerCase())throw Error('Payment collection was transferred. Only the currently tagged collection person can collect this SO.');
}
export async function initializeCollectionOperations(db:Db){await db.query(`
 CREATE TABLE IF NOT EXISTS sales_collection_assignments(order_id TEXT PRIMARY KEY,collector_username TEXT NOT NULL,assigned_by BIGINT NOT NULL,version INTEGER NOT NULL DEFAULT 1,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS sales_collection_assignment_events(id UUID PRIMARY KEY,order_id TEXT NOT NULL,previous_collector TEXT NOT NULL,collector_username TEXT NOT NULL,actor_id BIGINT NOT NULL,note TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS collection_visit_reports(id UUID PRIMARY KEY,agent_id BIGINT NOT NULL,agent_username TEXT NOT NULL,order_ids JSONB NOT NULL,route_id TEXT NOT NULL DEFAULT '',kind TEXT NOT NULL,note TEXT NOT NULL,location TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Pending SM',decision_note TEXT NOT NULL DEFAULT '',decided_by BIGINT,retry_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),decided_at TIMESTAMPTZ);
 `);}
async function alert(db:Db,ref:string,ids:number[],message:string){for(const id of new Set(ids))await db.query('INSERT INTO sales_return_transfer_notifications(id,transfer_id,user_id,message) VALUES($1,$2,$3,$4)',[randomUUID(),ref,id,message]);}
export async function assignCollection(db:Db,u:Actor,orderId:string,collector:string,note='SO collection assignment',expectedVersion?:number){
 const orders=(await db.query('SELECT id,COALESCE(cart_id,id) AS order_id,salesman_id,status FROM sales_orders WHERE COALESCE(cart_id,id)=$1 OR id=$1 ORDER BY id FOR UPDATE',[orderId])).rows;
 if(!orders.length||orders.every(o=>o.status==='Cancelled'))throw Error('Choose an active SO.');
 const canonical=orders[0].order_id;
 if(!manager(u)&&(!(u.roles?.length?u.roles:[u.role]).includes('Sales')||orders.some(o=>Number(o.salesman_id)!==u.id)))throw Error('Only the SO owner or SM can assign collection.');
 const previous=(await db.query('SELECT * FROM sales_collection_assignments WHERE order_id=$1 FOR UPDATE',[canonical])).rows[0];
 if(previous&&!manager(u))throw Error('Ask SM to transfer or re-tag this collection.');
 if(expectedVersion!==undefined&&Number(expectedVersion)!==Number(previous?.version||0))throw Error('Collection assignment changed. Refresh before transferring.');
 const person=(await db.query("SELECT id,username,mobile_number FROM users WHERE username=$1 AND active AND (role=ANY($2::text[]) OR roles_json ?| $2::text[])",[collector,['Collection Agent','Delivery','Out Delivery']])).rows[0];
 if(!person||!note.trim())throw Error('Choose an active collection person and enter a reason.');
 const row=(await db.query('INSERT INTO sales_collection_assignments(order_id,collector_username,assigned_by) VALUES($1,$2,$3) ON CONFLICT(order_id) DO UPDATE SET collector_username=EXCLUDED.collector_username,assigned_by=EXCLUDED.assigned_by,version=sales_collection_assignments.version+1,updated_at=NOW() RETURNING *',[canonical,person.username,u.id])).rows[0];
 await db.query('INSERT INTO sales_collection_assignment_events(id,order_id,previous_collector,collector_username,actor_id,note) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),canonical,previous?.collector_username||'',person.username,u.id,note.trim()]);
 await db.query("INSERT INTO note_records(id,entity_type,entity_id,note,created_by,visibility,created_at) VALUES($1,'Sales Order',$2,$3,$4,'Operational',NOW())",['NOTE-'+randomUUID(),canonical,'Collection assignment: '+person.username,u.fullName]);
 await db.query('UPDATE retailer_collection_followups SET collector_username=$2,version=version+1,updated_at=NOW() WHERE order_id=$1',[canonical,person.username]);
 const old=previous?(await db.query('SELECT id FROM users WHERE username=$1',[previous.collector_username])).rows:[];
 await alert(db,canonical,[Number(person.id),...old.map(p=>Number(p.id))],`${canonical}: payment collection assigned to ${person.username} by ${u.fullName}. ${note.trim()}`);
 let phone=String(person.mobile_number||'').replace(/\D/g,'');if(phone.length===10)phone='91'+phone;
 if(phone.length>=11)await enqueueWhatsApp(db,phone,{type:'text',text:{body:`Collection assigned: ${canonical}\n${note.trim()}\nOpen My collections in BConnect. Collect only the outstanding delivered bill; Accounts verifies the receipt.`}},'CollectionAssignment',canonical,`collection-assignment:${canonical}:${row.version}`);
 return row;
}
export async function collectionDesk(db:Db,u:Actor){
 if(!manager(u)&&!isField(u)&&!(u.roles?.length?u.roles:[u.role]).includes('Sales'))throw Error('Collection access required.');
 const jobs=(await db.query(`SELECT a.*,c.name AS shop_name,MIN(s.created_at) AS order_created_at,MIN(s.salesman_id) AS salesman_id,MIN(s.status) AS order_status,SUM(CASE WHEN s.status='Cancelled' THEN 0 ELSE s.total_amount+s.delivery_charge END) AS bill_total,
 COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.side='Sales' AND (p.linked_order_id=a.order_id OR p.linked_order_id IN (SELECT id FROM sales_orders WHERE COALESCE(cart_id,id)=a.order_id)) AND p.verification_status IN ('Submitted','Verified','Resolved')),0) AS receipts,
 (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',t.id,'status',t.status)), '[]') FROM delivery_tasks t WHERE t.side='Sales' AND (t.linked_order_id=a.order_id OR t.linked_order_ids_json @> to_jsonb(ARRAY[a.order_id]) OR EXISTS(SELECT 1 FROM jsonb_array_elements(t.route_json) st WHERE st->>'orderId'=a.order_id))) AS routes
 FROM sales_collection_assignments a JOIN sales_orders s ON COALESCE(s.cart_id,s.id)=a.order_id JOIN counterparties c ON c.id=s.shop_id
 WHERE $1 OR a.collector_username=$2 OR ($3 AND s.salesman_id=$4) GROUP BY a.order_id,c.name ORDER BY MIN(s.created_at) ASC,a.order_id ASC`,[manager(u),u.username,(u.roles?.length?u.roles:[u.role]).includes('Sales'),u.id])).rows;
 const reports=(await db.query('SELECT * FROM collection_visit_reports WHERE $1 OR agent_id=$2 ORDER BY created_at DESC',[manager(u),u.id])).rows;
 const returns=(await db.query(`SELECT t.id,t.order_id,t.category,t.status,t.lines,t.created_at,t.owner_name FROM sales_return_transfers t WHERE $1 OR t.owner_id=$2 ORDER BY t.created_at DESC`,[manager(u),u.id])).rows;
 const staff=(await db.query("SELECT id,username,full_name FROM users WHERE active AND (role=ANY($1::text[]) OR roles_json ?| $1::text[]) ORDER BY full_name",[['Collection Agent','Delivery','Out Delivery']])).rows;
 const exceptions=(await db.query("SELECT id,task_id,order_id,agent_username,status,report_json,handover_at,warehouse_received_at FROM delivery_exceptions WHERE status<>'Withdrawn' AND ($1 OR agent_username=$2) ORDER BY created_at DESC",[manager(u),u.username])).rows;
 return {jobs,reports,returns,exceptions,staff,canTransfer:manager(u)};
}
export async function reportCollectionVisit(db:Db,u:Actor,input:any){
 if(!isField(u))throw Error('Use an assigned delivery or collection account.');
 const ids=input.orderIds;if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)throw Error('Select one or more assigned SOs.');
 await db.query('SELECT pg_advisory_xact_lock($1)',[u.id]);
 const jobs=(await db.query('SELECT order_id FROM sales_collection_assignments WHERE order_id=ANY($1::text[]) AND collector_username=$2 FOR SHARE',[ids,u.username])).rows;
 if(jobs.length!==ids.length)throw Error('Report only your currently assigned collection SOs.');
 if(!['Shop closed','Returned','Payment pending'].includes(input.kind)||!String(input.note||'').trim()||!String(input.location||'').trim())throw Error('Choose an outcome and record the reason and visit location.');
 const route=String(input.routeId||'').trim();if(route){const t=(await db.query("SELECT route_json FROM delivery_tasks WHERE id=$1 AND side='Sales' AND EXISTS(SELECT 1 FROM regexp_split_to_table(assigned_to,',') a WHERE lower(trim(a))=lower($2))",[route,u.username])).rows[0];if(!t||ids.some(id=>!t.route_json.some((s:any)=>s.orderId===id)))throw Error('Choose orders from your assigned route.');}
 const existing=(await db.query("SELECT id FROM collection_visit_reports WHERE agent_id=$1 AND status='Pending SM' AND order_ids ?| $2::text[] FOR UPDATE",[u.id,ids])).rows;if(existing.length)throw Error('An SO already has a report awaiting SM.');
 const id=randomUUID();await db.query('INSERT INTO collection_visit_reports(id,agent_id,agent_username,order_ids,route_id,kind,note,location) VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8)',[id,u.id,u.username,JSON.stringify(ids),route,input.kind,String(input.note).trim(),String(input.location).trim()]);
 const managers=(await db.query("SELECT id FROM users WHERE active AND lower(username)='sm' AND (role='Sales' OR roles_json ? 'Sales')")).rows;
 await alert(db,id,managers.map(m=>Number(m.id)),`${u.fullName}: ${input.kind}; SOs ${ids.join(', ')}; ${input.location}. SM approval required. ${input.note}`);
 return {id};
}
export async function decideCollectionVisit(db:Db,u:Actor,id:string,input:any){
 if(!manager(u))throw Error('Only SM can decide a collection visit.');
 const row=(await db.query('SELECT * FROM collection_visit_reports WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row||row.status!=='Pending SM')throw Error('This report is no longer pending SM.');
 const status=String(input.decision||'');if(!['Retry approved','Return approved','Rejected'].includes(status)||!String(input.note||'').trim())throw Error('Choose the decision and enter a reason.');
 if(status==='Return approved'&&row.kind!=='Returned')throw Error('Return approval requires a Returned report.');
 const due=status==='Retry approved'?new Date(input.retryAt):null;if(due&&(!Number.isFinite(due.getTime())||due.getTime()<=Date.now()))throw Error('Choose a future retry date.');
 await db.query('UPDATE collection_visit_reports SET status=$2,decision_note=$3,decided_by=$4,retry_at=$5,decided_at=NOW() WHERE id=$1',[id,status,input.note.trim(),u.id,due]);
 if(due)await db.query("UPDATE retailer_collection_followups SET due_at=$2,note=$3,version=version+1,updated_at=NOW() WHERE order_id IN (SELECT jsonb_array_elements_text($1::jsonb)) AND status='Open'",[JSON.stringify(row.order_ids),due,input.note.trim()]);
 await alert(db,id,[Number(row.agent_id)],`${status}: ${row.order_ids.join(', ')}. ${input.note}. ${status==='Return approved'?'Select returned items in Return to warehouse; stock updates only after warehouse receipt.':''}`);
 return {ok:true};
}
