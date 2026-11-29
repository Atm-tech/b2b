import {randomUUID,createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {AppUser,AppSnapshot,UatRun,UatStep} from '@aapoorti-b2b/domain';
import {loadWorkflowTrack} from './workflow-tracker.js';
type Db=Pick<PoolClient,'query'>;
export const uatSales=['s1','s2','s3','s4'];
export function uatEnabled(){const target=process.env.DATABASE_URL;return Boolean(!process.env.WHATSAPP_ACCESS_TOKEN&&target&&['localhost','127.0.0.1','::1'].includes(new URL(target).hostname));}
export async function initializeUat(db:Db){await db.query(`
 CREATE TABLE IF NOT EXISTS uat_runs(id UUID PRIMARY KEY,label TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Active',warehouse_id TEXT NOT NULL,sku TEXT NOT NULL UNIQUE,supplier_id TEXT NOT NULL UNIQUE,shop_id TEXT NOT NULL UNIQUE,participants JSONB NOT NULL,assignments JSONB NOT NULL,created_by BIGINT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS uat_events(id BIGSERIAL PRIMARY KEY,run_id UUID NOT NULL REFERENCES uat_runs(id),actor TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS uat_checks(run_id UUID NOT NULL REFERENCES uat_runs(id),step_id TEXT NOT NULL,fingerprint TEXT NOT NULL,PRIMARY KEY(run_id,step_id));
 `);}
export const isUatAdmin=(u:Pick<AppUser,'role'|'roles'>)=>(u.roles?.length?u.roles:[u.role]).includes('Admin');
export async function createUatRun(db:Db,user:AppUser,input:{label?:string;warehouseId:string;assignments:Record<string,string>;requestId:string}){
 if(!uatEnabled())throw Error('UAT record creation is restricted to a local test database.');
 if(!isUatAdmin(user))throw Error('Only Admin can prepare a UAT run.');
 if(!/^[0-9a-f-]{36}$/i.test(input.requestId))throw Error('A valid creation request ID is required.');
 await db.query("SELECT pg_advisory_xact_lock(hashtextextended('uat-create',0))");
 const existing=(await db.query('SELECT id FROM uat_runs WHERE id=$1',[input.requestId])).rows[0];if(existing)return existing.id;
 if((await db.query("SELECT 1 FROM uat_runs WHERE status='Active'")).rowCount)throw Error('Close the active UAT run before creating another.');
 const warehouse=(await db.query('SELECT id FROM warehouses WHERE id=$1',[input.warehouseId])).rows[0];if(!warehouse)throw Error('Select a valid warehouse.');
 const needed:Record<string,string[]>={purchase:['Purchaser'],warehouse:['Warehouse Manager'],deliveryManager:['Delivery Manager'],delivery:['Out Delivery','Delivery'],accounts:['Accounts']};
 const assignments:Record<string,string>={};
 for(const [key,roles] of Object.entries(needed)){
  const name=String(input.assignments?.[key]||'').toLowerCase();
  const person=(await db.query('SELECT * FROM users WHERE lower(username)=$1 AND active=TRUE',[name])).rows[0];
  if(!person)throw Error('Select an active '+key+' tester.');
  const allowed=[person.role,...(person.roles_json||[])];
  if(!roles.some(r=>allowed.includes(r)))throw Error(name+' does not have the '+key+' role.');
  if(['warehouse','delivery','deliveryManager'].includes(key)&&person.warehouse_ids_json?.length&&!person.warehouse_ids_json.includes(input.warehouseId))throw Error(name+' cannot access this warehouse.');
  assignments[key]=name;
 }
 for(const name of [...uatSales,'sm']){const person=(await db.query("SELECT role,roles_json FROM users WHERE lower(username)=$1 AND active=TRUE",[name])).rows[0];if(!person||![person.role,...(person.roles_json||[])].includes('Sales'))throw Error('Active Sales account '+name+' is required.');}
 const id=input.requestId,tag='UAT-'+id.slice(0,8).toUpperCase(),sku=tag+'-PRODUCT',supplier=tag+'-SUPPLIER',shop=tag+'-CUSTOMER';
 const participants=[...new Set([...uatSales,'sm',...Object.values(assignments)])];
 await db.query(`INSERT INTO products(sku,name,category,unit,default_weight_kg,tolerance_kg,tolerance_percent,allowed_warehouse_ids_json,slabs_json,mrp,rsp,created_by) VALUES($1,$2,'UAT TEST ONLY','Piece',1,0,0,$3::jsonb,'[]',20,15,$4)`,[sku,'[TEST ONLY] '+tag+' Product',JSON.stringify([input.warehouseId]),user.username]);
 await db.query(`INSERT INTO counterparties(id,type,name,address,city,mobile_number,created_by) VALUES($1,'Supplier',$2,'UAT — no real delivery','Test','',$5),($3,'Shop',$4,'UAT — no real delivery','Test','',$5)`,[supplier,'[TEST ONLY] '+tag+' Supplier',shop,'[TEST ONLY] '+tag+' Customer',user.username]);
 await db.query("UPDATE counterparties SET allow_partial_collection=TRUE,allow_later_collection=TRUE,allow_cheque_collection=TRUE,collection_tolerance=0 WHERE id=$1",[shop]);
 await db.query(`INSERT INTO uat_runs(id,label,warehouse_id,sku,supplier_id,shop_id,participants,assignments,created_by) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9)`,[id,String(input.label||'Morning guided UAT').trim().slice(0,100),input.warehouseId,sku,supplier,shop,JSON.stringify(participants),JSON.stringify(assignments),user.id]);
 await db.query("INSERT INTO uat_events(run_id,actor,action,detail) VALUES($1,$2,'Prepared',$3)",[id,user.username,'Created test masters only. Purchaser must create the PO; no orders or stock were pre-filled.']);return id;
}
export async function assertUatOrder(db:Db,user:Pick<AppUser,'username'|'role'|'roles'>,side:'Sales'|'Purchase',sku:string,partyId:string,warehouseId:string){
 const runs=(await db.query('SELECT * FROM uat_runs WHERE sku=$1 OR supplier_id=$2 OR shop_id=$2',[sku,partyId])).rows;
 if(!runs.length)return;
 const run=runs[0];if(run.status!=='Active'||run.sku!==sku||(side==='Sales'?run.shop_id:run.supplier_id)!==partyId||run.warehouse_id!==warehouseId)throw Error('Use the active UAT product, party and warehouse together; do not mix test and real records.');
 const name=user.username.toLowerCase();if(side==='Sales'?!uatSales.includes(name):name!==run.assignments.purchase&&!isUatAdmin(user))throw Error('This test order is restricted to its assigned UAT tester.');
}
export async function uatResources(db:Db){return (await db.query('SELECT id,status,sku,supplier_id,shop_id,participants FROM uat_runs')).rows;}
export function scopeUatSnapshot(snapshot:AppSnapshot,user:Partial<AppUser>|undefined,runs:any[]):AppSnapshot{
 if(!user||isUatAdmin(user as AppUser))return snapshot;
 const hidden=runs.filter(r=>r.status!=='Active'||!r.participants.includes(user?.username?.toLowerCase()));if(!hidden.length)return snapshot;
 const skus=new Set(hidden.map(r=>r.sku)),parties=new Set(hidden.flatMap(r=>[r.supplier_id,r.shop_id]));
 const blockedOrders=new Set([...snapshot.purchaseOrders,...snapshot.salesOrders].filter(r=>skus.has(r.productSku)).flatMap(r=>[r.id,r.cartId].filter(Boolean)));
 const copy={...snapshot,products:snapshot.products.filter(r=>!skus.has(r.sku)),counterparties:snapshot.counterparties.filter(r=>!parties.has(r.id))};
 for(const key of ['purchaseOrders','salesOrders','purchaseReturns','salesReturns','probationarySales','inventoryLots','stockSummary','deliveryDockets'] as const)(copy as any)[key]=snapshot[key].filter((r:any)=>!skus.has(r.productSku)&&!blockedOrders.has(r.salesOrderId));
 for(const key of ['payments','ledgerEntries'] as const)(copy as any)[key]=snapshot[key].filter(r=>!blockedOrders.has(r.linkedOrderId));
 copy.receiptChecks=snapshot.receiptChecks.filter(r=>!blockedOrders.has(r.purchaseOrderId));
 copy.deliveryTasks=snapshot.deliveryTasks.filter(r=>!blockedOrders.has(r.linkedOrderId)&&!r.linkedOrderIds.some(id=>blockedOrders.has(id)));
 copy.notes=snapshot.notes.filter(r=>!blockedOrders.has(r.entityId));
 copy.metrics={...copy.metrics,productCount:copy.products.length,partyCount:copy.counterparties.length,availableInventoryUnits:copy.stockSummary.reduce((s,r)=>s+r.availableQuantity,0),pendingPurchasePayments:copy.ledgerEntries.filter(r=>r.side==='Purchase'&&r.pendingAmount>0).length,pendingSalesPayments:copy.ledgerEntries.filter(r=>r.side==='Sales'&&r.pendingAmount>0).length,openSalesOrders:copy.salesOrders.filter(r=>!['Delivered','Closed'].includes(r.status)).length,liveDeliveryTasks:copy.deliveryTasks.filter(r=>r.status!=='Delivered').length,partialReceipts:copy.receiptChecks.filter(r=>r.partialReceipt).length,flaggedReceipts:copy.receiptChecks.filter(r=>r.flagged).length};return copy;
}
export async function monitorUat(db:Db,id:string,user:AppUser):Promise<UatRun>{
 const r=(await db.query('SELECT * FROM uat_runs WHERE id=$1',[id])).rows[0];if(!r||(!isUatAdmin(user)&&!r.participants.includes(user.username.toLowerCase())))throw Error('UAT run unavailable for this account.');
 const po=(await db.query('SELECT * FROM purchase_orders WHERE product_sku=$1 ORDER BY created_at,id',[r.sku])).rows;
 const sales=(await db.query('SELECT s.*,u.username FROM sales_orders s JOIN users u ON u.id=s.salesman_id WHERE product_sku=$1 ORDER BY s.created_at,s.id',[r.sku])).rows;
 const lots=(await db.query('SELECT * FROM inventory_lots WHERE product_sku=$1',[r.sku])).rows;
 const received=po.reduce((s,p)=>s+Number(p.quantity_received),0),available=lots.reduce((s,p)=>s+Number(p.quantity_available),0),blocked=lots.reduce((s,p)=>s+Number(p.quantity_blocked),0);
 const steps:UatStep[]=[];let previous=true;
 function add(id:string,title:string,role:string,username:string,module:string,instructions:string[],expected:string,ok:boolean,evidence:string[],problem=''){
  const state=ok?'passed':!previous?'waiting':problem?'blocked':'action';steps.push({id,title,role,username,module,instructions,expected,state,evidence:[...evidence,...(problem?[problem]:[])]});previous=previous&&ok;
 }
 const correctPo=po.length===1&&Number(po[0].quantity_ordered)===40&&Number(po[0].rate)===10&&po[0].supplier_id===r.supplier_id&&po[0].warehouse_id===r.warehouse_id;
 add('po','Create the test PO','Purchaser',r.assignments.purchase,'Purchase',[`Sign in as ${r.assignments.purchase}. Open Purchase and create a new PO.`,`Select supplier ${r.supplier_id}, product ${r.sku}, warehouse ${r.warehouse_id}.`,'Enter 40 Piece, rate 10, MRP 20, GST 0, Dealer Delivery and Cash. Save the PO.'],'One PO line: 40 units, goods value 400.',correctPo,po.map(p=>`${p.cart_id||p.id} — ${p.quantity_ordered} ordered at ${p.rate}`),po.length&&!correctPo?'PO details differ from the test plan. Correct the PO before receiving.':'');
 const receipts=po.length?(await db.query('SELECT * FROM receipt_checks WHERE purchase_order_id=ANY($1::text[])',[po.map(p=>p.id)])).rows:[];
 add('receipt','Receive and inspect 40 units','Warehouse',r.assignments.warehouse,'Receipts',[`Open Receipts for ${po[0]?.cart_id||po[0]?.id||'the test PO'}.`,'Count 40 units, enter actual weight 40 kg and container weight 0. Attach proof if requested.','Confirm receipt. Check that this test SKU has 40 units before sales dispatch.'],'40 received, no unresolved quantity/weight flag.',correctPo&&received===40&&receipts.length>0&&receipts.every(p=>!p.flagged),receipts.map(p=>`${p.grc_number} — ${p.received_quantity} received${p.flagged?' / flagged':''}`));
 let verified=0,pending=0,dispatched=0;
 for(const name of uatSales){
  const rows=sales.filter(s=>s.username.toLowerCase()===name),order=rows[0],reference=order?.cart_id||order?.id;
  const valid=rows.length===1&&Number(order.quantity)===6&&Number(order.rate)===15&&order.shop_id===r.shop_id;
  add('so-'+name,'Book '+name.toUpperCase()+' test SO','Salesperson',name,'Sales',[`Sign in as ${name}. Open SO / new sales order.`,`Use test customer ${r.shop_id} and product ${r.sku}.`,'Choose B2C, 6 Piece, rate 15, GST 0 and Delivery.',`Tag collector ${r.assignments.delivery}. Review any configured delivery charge and save once.`],'One SO for this salesperson: 6 units at 15 plus configured delivery charge.',valid,rows.map(p=>`${p.cart_id||p.id} — ${p.quantity} units / ${p.status}`),rows.length&&!valid?'This salesperson has duplicate or mismatched test lines. Review before dispatch.':'');
 }
 const tracks:Record<string,Awaited<ReturnType<typeof loadWorkflowTrack>>>={};
 for(const name of uatSales){const rows=sales.filter(s=>s.username.toLowerCase()===name);if(rows.length===1)tracks[name]=await loadWorkflowTrack(db,rows[0].cart_id||rows[0].id,'Sales');}
 for(const [stage,title,role,who,module,instructions] of [
  ['collector','Check collection assignment','SM','sm','Payments',[`Confirm each SO is tagged to ${r.assignments.delivery}. Use SM transfer with a reason if needed.`]],
  ['packing','Count and finalise packing','Warehouse',r.assignments.warehouse,'WarehouseDispatch',['Open the four test SOs. Count 6 units and weigh 6 kg per SO. Resolve any difference through SM. Finalise packing once.']],
  ['dco','Assign delivery','Delivery Manager',r.assignments.deliveryManager,'Delivery',['Create a DCO for the ready test SOs. Assign the participating delivery person.']],
  ['agent-acceptance','Accept the delivery assignment','Delivery',r.assignments.delivery,'NewAssignment',['Open New Assignment. Check the test DCO, route and assigned SOs. Accept this assignment before collecting goods from the warehouse.']],
  ['handover','Accept and hand over goods','Warehouse / Delivery',r.assignments.warehouse,'WarehouseDispatch',['Delivery person accepts the assignment. Warehouse counts and hands over goods with proof. Stock must decrease once by 24 units overall.']],
  ['delivery','Record customer delivery','Delivery',r.assignments.delivery,'CurrentDelivery',['Accept the route. Open each test stop, record arrival, delivery proof and delivery of 6 units. Do not mark payment collected until the payment test.']],
  ['payment','Submit customer collections','Collection',r.assignments.delivery,'Payments',['For the first test SO, submit a partial cash receipt of 30 with a unique UAT reference.','Submit the remaining balance separately. For other SOs, collect the displayed full balance. Use dummy proof/reference only.']],
  ['verification','Verify the receipts','Accounts',r.assignments.accounts,'Payments',['Inspect all test SO receipts, amount, mode and reference. Mark them Verified. A submitted receipt alone must not close the test.']]
 ] as [string,string,string,string,string,string[]][]){
  if(stage==='payment'){
   const first=sales.find(s=>s.username.toLowerCase()==='s1');const firstIds=first?[first.id,first.cart_id].filter(Boolean):[];
   const partials=firstIds.length?(await db.query("SELECT id,amount,verification_status FROM payments WHERE side='Sales' AND linked_order_id=ANY($1::text[]) AND verification_status IN ('Submitted','Verified','Resolved') ORDER BY created_at,id",[firstIds])).rows:[];
   add('partial-payment','Record the partial-payment test','Collection',r.assignments.delivery,'Payments',["Open S1's delivered test SO. Submit a cash receipt of exactly 30 with a unique UAT reference.","Refresh. Confirm a balance remains, then submit the remaining amount in a separate receipt."],'A separate accepted receipt of 30 is recorded before the balance receipt.',partials.some(p=>Number(p.amount)===30),partials.map(p=>`${p.id}: ${p.amount} / ${p.verification_status}`));
  }
  const findings=uatSales.map(name=>({name,stop:tracks[name]?.lanes.flatMap(l=>l.stops).find(s=>s.id===stage)}));
  add(stage,title,role,who,module,instructions,'All four salespeople have this milestone complete.',findings.every(f=>f.stop?.state==='complete'),findings.map(f=>`${f.name}: ${f.stop?.state||'No SO yet'}${f.stop?' — '+f.stop.summary:''}`));
 }
 const poIds=po.flatMap(p=>[p.id,p.cart_id].filter(Boolean));
 const poLedger=poIds.length?(await db.query("SELECT * FROM ledger_entries WHERE side='Purchase' AND linked_order_id=ANY($1::text[])",[poIds])).rows:[];
 const supplierPayments=poIds.length?(await db.query("SELECT id,amount,verification_status FROM payments WHERE side='Purchase' AND linked_order_id=ANY($1::text[])",[poIds])).rows:[];
 const supplierVerified=supplierPayments.filter(p=>['Verified','Resolved'].includes(p.verification_status)).reduce((s,p)=>s+Number(p.amount),0);
 add('supplier','Settle the test supplier','Accounts',r.assignments.accounts,'Payments',[`Select the test PO ${po[0]?.cart_id||po[0]?.id||''}. Record a dummy supplier payment of 400.`,'Enter a unique UAT reference and verify the payment. No real transfer.'],'PO ledger goods 400; verified payment 400; pending 0.',correctPo&&supplierVerified===400&&supplierPayments.every(p=>['Verified','Resolved','Rejected'].includes(p.verification_status))&&poLedger.length===1&&Number(poLedger[0].goods_value)===400&&Number(poLedger[0].paid_amount)===400&&Number(poLedger[0].pending_amount)===0,poLedger.map(p=>`${p.linked_order_id}: paid ${p.paid_amount}, pending ${p.pending_amount}`));
 for(const track of Object.values(tracks)){verified+=track.amounts.verified;pending+=track.amounts.ledgerPending||0;}
 dispatched=sales.filter(p=>['Out for Delivery','Delivered','Closed'].includes(p.status)).reduce((s,p)=>s+Number(p.quantity),0);
 const refs=sales.flatMap(p=>[p.id,p.cart_id].filter(Boolean));
 const transfers=refs.length?(await db.query('SELECT * FROM sales_return_transfers WHERE order_id=ANY($1::text[])',[refs])).rows:[];
 const returned=transfers.filter(t=>t.status==='Received'&&t.category==='Normal').reduce((sum,t)=>sum+t.lines.reduce((s:number,l:any)=>s+Number(l.quantity),0),0);
 const reconciled=correctPo&&received===40&&sales.length===4&&dispatched===24&&available===16+returned&&Object.keys(tracks).length===4&&Object.values(tracks).every(t=>t.amounts.ledgerPending!==null&&Math.abs(t.amounts.ledgerPending)<.005&&t.amounts.unverifiedCount===0&&t.lanes.flatMap(l=>l.stops).find(s=>s.id==='delivery')?.state==='complete')&&supplierVerified===400&&poLedger.length===1&&Number(poLedger[0].pending_amount)===0;
 add('recon','Reconcile goods and money','Admin / SM', 'sm','Ledger',['Compare test PO, four SOs, receipt checks, dispatches and verified payments.','Before returns: 40 received − 24 dispatched = 16 available. Confirm every PO/SO balance is zero.','Review exceptions below before signing off. A finance gap must stay blocked.'],'Stock and all five order ledgers agree; no unverified receipts.',reconciled,[`Received ${received}; dispatched ${dispatched}; sellable ${available}; blocked ${blocked}; verified sales ${verified}; pending sales ${pending}.`]);
 for(const category of ['Normal','Expired','Damage']){
  const found=transfers.filter(t=>t.category===category);
  const conditionLots=lots.filter(l=>l.return_condition===category&&found.some(t=>t.id===l.source_order_id));const conditionQty=conditionLots.reduce((s,l)=>s+Number(category==='Normal'?l.quantity_available:l.quantity_blocked),0);
  add('return-'+category.toLowerCase(),category+' partial return','S1 → SM → Warehouse','s1','SalesReturns',[`Use S1's delivered test SO. Return exactly 1 unit as ${category}.`,'Submit Return to warehouse. SM approves. Warehouse counts exactly 1 unit, checks condition and accepts.',category==='Normal'?'Confirm sellable stock rises by 1 only once.':'Confirm 1 unit appears in the separate blocked condition section, not sellable stock.'],'One unit received with the selected condition and recorded SM/warehouse approvals.',found.length===1&&conditionQty===1&&found[0].status==='Received'&&found[0].lines.reduce((s:number,l:any)=>s+Number(l.quantity),0)===1,found.map(t=>`${t.id}: ${t.status}`));
 }
 add('return-finance','Resolve return financial effects','Accounts / SM',r.assignments.accounts,'Ledger',['Review the three returned units against the original test bill. Record the approved credit/refund treatment and link its evidence.','This software does not automatically adjust the bill for generic later returns. Record this as a release blocker until the finance workflow is implemented and tested.'],'A verified financial disposition for every return.',false,[],transfers.length?'Generic later-return financial adjustment is not implemented; this run cannot receive full sign-off.':'');
 if(isUatAdmin(user))for(const step of steps){const fingerprint=createHash('sha256').update(JSON.stringify([step.state,step.evidence])).digest('hex');const changed=(await db.query('INSERT INTO uat_checks(run_id,step_id,fingerprint) VALUES($1,$2,$3) ON CONFLICT(run_id,step_id) DO UPDATE SET fingerprint=EXCLUDED.fingerprint WHERE uat_checks.fingerprint<>EXCLUDED.fingerprint RETURNING step_id',[id,step.id,fingerprint])).rowCount;if(changed)await db.query("INSERT INTO uat_events(run_id,actor,action,detail) VALUES($1,$2,'Evidence check',$3)",[id,user.username,JSON.stringify({step:step.id,state:step.state,evidence:step.evidence})]);}
 const events=(await db.query('SELECT id,actor,action,detail,created_at FROM uat_events WHERE run_id=$1 ORDER BY id DESC LIMIT 200',[id])).rows.map(e=>({id:Number(e.id),at:new Date(e.created_at).toISOString(),actor:e.actor,action:e.action,detail:e.detail}));
 const ownSales=uatSales.includes(user.username.toLowerCase());
 return {id:r.id,label:r.label,status:r.status,createdAt:new Date(r.created_at).toISOString(),warehouseId:r.warehouse_id,sku:r.sku,supplierId:r.supplier_id,shopId:r.shop_id,participants:r.participants,assignments:r.assignments,steps:ownSales?steps.filter(s=>s.username===user.username.toLowerCase()):steps,events:ownSales?events.filter(e=>e.actor===user.username):events,totals:{received,dispatched,available,blocked,verified,pending}};
}
