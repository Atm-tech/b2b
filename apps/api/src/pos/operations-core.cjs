(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.POSOperations=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const round=n=>Math.round((n+Number.EPSILON)*100)/100;
 function error(message,status=400){throw Object.assign(new Error(message),{status})}
 function init(db){for(const key of ['drawers','shifts','holds','pettyCash','returns','settlements','audit'])db[key]??=[]}
 const manager=u=>['admin','head_cashier'].includes(u.role);
 const identity=u=>u.id||u.name;
 const owns=(record,u)=>record.cashierId===identity(u)||(!record.cashierId&&record.cashier===u.name);
 function amount(v){if(typeof v!=='number'||!Number.isFinite(v)||v<0||Math.abs(round(v)-v)>.000001)error('Enter a non-negative amount with at most two decimals');return round(v)}
 function requireAdmin(u){if(u.role!=='admin')error('Administrator access required',403)}
 function requireHead(u){if(!manager(u))error('Head Cashier or Administrator access required',403)}
 const activeDrawer=(db,terminal)=>db.drawers.find(d=>d.terminal===terminal&&d.status==='open');
 const activeShift=(db,u,terminal)=>db.shifts.find(s=>owns(s,u)&&s.terminal===terminal&&s.status==='open');
 function saleContext(db,u,terminal){init(db);const drawer=activeDrawer(db,terminal),shift=activeShift(db,u,terminal);if(!drawer)error('Administrator must open this terminal drawer first',409);if(!shift||shift.drawerId!==drawer.id)error('Open your cashier session before billing',409);return {drawer,shift}}
 function summary(db,filter={}){
  init(db);const bills=db.bills.filter(b=>(!filter.drawerId||b.drawerId===filter.drawerId)&&(!filter.shiftId||b.shiftId===filter.shiftId));
  const expenses=db.pettyCash.filter(e=>(!filter.drawerId||e.drawerId===filter.drawerId)&&(!filter.shiftId||e.shiftId===filter.shiftId));
  const returns=db.returns.filter(e=>(!filter.drawerId||e.drawerId===filter.drawerId)&&(!filter.shiftId||e.shiftId===filter.shiftId));
  const payments={};for(const b of bills)for(const p of b.payments)payments[p.method]=round((payments[p.method]||0)+p.amount);
  const refunds={};for(const r of returns)refunds[r.method]=round((refunds[r.method]||0)+r.total);
  const opening=filter.shiftId?db.shifts.find(s=>s.id===filter.shiftId)?.opening||0:filter.drawerId?db.drawers.find(d=>d.id===filter.drawerId)?.opening||0:0;
  const sales=round(bills.reduce((n,b)=>n+b.total,0)),refunded=round(returns.reduce((n,r)=>n+r.total,0)),pettyCash=round(expenses.reduce((n,e)=>n+e.amount,0));
  return {billCount:bills.length,sales,refunded,netSales:round(sales-refunded),payments,refunds,opening,pettyCash,expectedCash:round(opening+(payments.CASH||0)-(refunds.CASH||0)-pettyCash)};
 }
 function view(db,u,terminal){init(db);return {drawers:db.drawers,shifts:manager(u)?db.shifts:db.shifts.filter(s=>owns(s,u)),holds:db.holds.filter(h=>manager(u)||owns(h,u)),pettyCash:manager(u)?db.pettyCash:[],returns:manager(u)?db.returns:[],settlements:manager(u)?db.settlements:[],activeShift:activeShift(db,u,terminal)||null,drawerSummaries:manager(u)?db.drawers.map(d=>({...d,...summary(db,{drawerId:d.id})})):[],cashierSummaries:db.shifts.filter(s=>manager(u)||owns(s,u)).map(s=>({...s,...summary(db,{shiftId:s.id})}))}}
 function handle(db,u,terminal,route,body={},deps={}){
  init(db);const id=()=>deps.uuid(),now=()=>new Date().toISOString(),audit=action=>db.audit.push({at:now(),user:identity(u),action});
  if(route==='bills/search'){const q=String(body.q||'').trim().toLowerCase().replace(/^aapoorti:bill:/,'');return db.bills.filter(b=>(manager(u)||owns(b,u))&&(!q||[b.id,b.number,b.customer?.name,b.customer?.phone,b.cashier,b.terminal].some(v=>String(v||'').toLowerCase().includes(q)))).slice().reverse()}
  if(route==='customers/search'){const q=String(body.q||'').trim().toLowerCase();return db.customers.filter(c=>!q||[c.name,c.phone].some(v=>String(v).toLowerCase().includes(q)))}
  if(route==='drawer/open'){
   requireAdmin(u);if(!db.terminals.some(t=>t.id===body.terminal))error('Choose a terminal');if(activeDrawer(db,body.terminal))error('Terminal drawer is already open',409);
   const d={id:id(),terminal:body.terminal,opening:amount(body.opening),businessDate:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),status:'open',openedAt:now(),openedBy:u.name};db.drawers.push(d);audit('Opened drawer '+d.id);return d;
  }
  if(route==='session/open'){
   if(!terminal)error('Choose a terminal first');const drawer=activeDrawer(db,terminal);if(!drawer)error('Administrator must open this terminal first',409);
   if(db.shifts.some(s=>s.status==='open'&&(s.terminal===terminal||owns(s,u))))error('This cashier or terminal already has an open session',409);
   const s={id:id(),drawerId:drawer.id,terminal,cashier:u.name,cashierId:identity(u),opening:amount(body.opening),status:'open',openedAt:now()};db.shifts.push(s);audit('Opened cashier session '+s.id);return s;
  }
  if(route==='session/close'){
   const s=db.shifts.find(s=>s.id===body.id);if(!s||s.status!=='open')error('Open session not found',409);if(!owns(s,u)&&u.role!=='admin')error('Only the cashier or Administrator can close this session',403);
   if(db.holds.some(h=>h.shiftId===s.id))error('Recall or discard held bills before closing',409);
   const report=summary(db,{shiftId:s.id}),counted=amount(body.counted);Object.assign(s,{status:'closed',closedAt:now(),closedBy:u.name,counted,variance:round(counted-report.expectedCash),report,notes:String(body.notes||'')});audit('Closed cashier session '+s.id);return s;
  }
  if(route==='session/settle'){
   requireHead(u);const s=db.shifts.find(s=>s.id===body.id);if(!s||s.status!=='closed')error('Only a closed, unsettled session can be settled',409);
   const received=amount(body.received);if(received!==s.counted)error('Received amount must match declared cash. Record any variance in notes.');
   const settlement={id:id(),shiftId:s.id,terminal:s.terminal,cashier:s.cashier,expected:s.report.expectedCash,declared:s.counted,received,variance:s.variance,notes:String(body.notes||''),at:now(),by:u.name};db.settlements.push(settlement);s.status='settled';audit('Settled session '+s.id);return settlement;
  }
  if(route==='drawer/close'){
   requireAdmin(u);const d=db.drawers.find(d=>d.id===body.id);if(!d||d.status!=='open')error('Open drawer not found',409);if(db.shifts.some(s=>s.drawerId===d.id&&s.status!=='settled'))error('Close and settle every cashier session first',409);
   const report=summary(db,{drawerId:d.id}),counted=amount(body.counted);Object.assign(d,{status:'closed',closedAt:now(),closedBy:u.name,counted,variance:round(counted-report.expectedCash),report,notes:String(body.notes||'')});audit('Closed drawer '+d.id);return d;
  }
  if(route==='hold/save'){
   const {shift}=saleContext(db,u,terminal);if(!Array.isArray(body.items)||!body.items.length)error('Add products before holding a bill');
   const items=body.items.map(i=>{const p=deps.product(i.id);if(!p||!Number.isSafeInteger(i.qty)||i.qty<1)error('Invalid held item');return {id:p.id,name:p.name,barcode:p.barcode,price:p.price,qty:i.qty}});
   if(body.customer&&!db.customers.some(c=>c.id===body.customer))error('Customer not found');
   if(!body.requestId)error('Hold reference required');const prior=db.holds.find(h=>h.requestId===body.requestId);if(prior){if(!owns(prior,u))error('Reference already used',409);return prior}
   const hold={id:id(),requestId:body.requestId,number:'HOLD/'+String((db.holdSequence||0)+1).padStart(5,'0'),cashier:u.name,cashierId:identity(u),terminal,shiftId:shift.id,point:body.point||'MAIN',customer:body.customer||'',label:String(body.label||''),items,at:now()};db.holdSequence=(db.holdSequence||0)+1;db.holds.push(hold);audit('Held bill '+hold.number);return hold;
  }
  if(route==='hold/recall'||route==='hold/discard'){
   const h=db.holds.find(h=>h.id===body.id);if(!h)error('Held bill already recalled or removed',409);if(!owns(h,u)&&!manager(u))error('This hold belongs to another cashier',403);
   if(route==='hold/recall'){const {shift}=saleContext(db,u,terminal);if(h.shiftId!==shift.id)error('Recall this bill in its original cashier session',409)}
   db.holds=db.holds.filter(item=>item.id!==h.id);audit((route==='hold/recall'?'Recalled ':'Discarded ')+h.number);return h;
  }
  if(route==='petty-cash'){
   requireHead(u);if(body.requestId){const prior=db.pettyCash.find(e=>e.requestId===body.requestId);if(prior)return prior}const d=activeDrawer(db,body.terminal);if(!d)error('Choose an open terminal drawer');const value=amount(body.amount);if(value<=0||!String(body.reason||'').trim()||!String(body.payee||'').trim())error('Enter positive amount, payee and reason');if(value>summary(db,{drawerId:d.id}).expectedCash)error('Expense exceeds expected drawer cash',409);
   const s=db.shifts.find(s=>s.drawerId===d.id&&s.status==='open');const e={id:id(),requestId:body.requestId||null,number:'PC/'+String(db.pettyCash.length+1).padStart(5,'0'),drawerId:d.id,shiftId:s?.id||null,terminal:body.terminal,amount:value,reason:body.reason.trim(),payee:body.payee.trim(),at:now(),by:u.name};db.pettyCash.push(e);audit('Petty cash '+e.number);return e;
  }
  if(route==='returns'){
   requireHead(u);if(!body.requestId)error('Return reference required');const prior=db.returns.find(r=>r.requestId===body.requestId);if(prior)return prior;
   const bill=db.bills.find(b=>b.id===body.billId);if(!bill)error('Original bill not found');const d=activeDrawer(db,body.terminal);if(!d)error('Choose an open drawer for this refund');if(!['CASH','UPI','ICICI CARD'].includes(body.method))error('Choose a refund payment method');if(!String(body.reason||'').trim())error('Return reason required');if(!Array.isArray(body.items)||!body.items.length)error('Select returned quantities');
   const merged=new Map();for(const item of body.items){if(!Number.isSafeInteger(item.qty)||item.qty<=0)error('Return quantities must be positive whole numbers');merged.set(item.id,(merged.get(item.id)||0)+item.qty)}
   const lines=[...merged].map(([productId,qty])=>{const sold=bill.lines.filter(l=>l.id===productId);if(!sold.length)error('Item not on original bill');const soldQty=sold.reduce((n,l)=>n+l.qty,0),returned=db.returns.filter(r=>r.billId===bill.id).flatMap(r=>r.lines).filter(l=>l.id===productId).reduce((n,l)=>n+l.qty,0);if(qty>soldQty-returned)error('Return exceeds remaining sold quantity',409);const prices=new Set(sold.map(l=>l.unitPrice));if(prices.size!==1)error('Original bill has conflicting item prices; review manually');return {id:productId,name:sold[0].name,qty,unitPrice:sold[0].unitPrice,total:round(qty*sold[0].unitPrice)}});
   const total=round(lines.reduce((n,l)=>n+l.total,0));if(body.method==='CASH'&&total>summary(db,{drawerId:d.id}).expectedCash)error('Refund exceeds expected drawer cash',409);
   const s=db.shifts.find(s=>s.drawerId===d.id&&s.status==='open');const r={id:id(),requestId:body.requestId,number:'RET/'+String(db.returns.length+1).padStart(5,'0'),billId:bill.id,billNumber:bill.number,customer:bill.customer,drawerId:d.id,shiftId:s?.id||null,terminal:body.terminal,point:bill.point,lines,total,method:body.method,reason:body.reason.trim(),at:now(),by:u.name};db.returns.push(r);
   if(deps.restoreStock)for(const l of lines)deps.restoreStock(bill.point,l.id,l.qty);audit('Returned '+r.number+' against '+bill.number);return r;
  }
  return undefined;
 }
 return {init,view,handle,summary,saleContext,manager,owns};
});
