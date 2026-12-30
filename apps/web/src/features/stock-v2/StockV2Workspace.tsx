import {PickRegister} from './PickRegister';
import {BarcodeFields} from '../../components/BarcodeFields';
import {articleCodes} from '@aapoorti-b2b/domain';
import {ReturnConditionButtons} from '../sales/ReturnConditionButtons';
import {trackAction} from '../../app/pending';
import {StockApprovals} from './StockApprovals';
import {productionAttention,productionDemand} from './production';
import {DataTable,PendingBadge} from '../../components/ui';
import {BillWorkProgress} from '../../components/BillWorkProgress';
import {HeaderBillScanner} from '../../components/HeaderBillScanner';
import {LegacyStockPages,sharedStockPages} from './LegacyStockPages';
import {SidebarVectorIcon} from '../../components/navigation';
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {isManagedSalesAccount,isSalesTeamManager,stockRateReference,stockRateSpread,type AppUser,type AppSnapshot} from '@aapoorti-b2b/domain';
import {stockFirstCatalog,cartStockRequest,reconcileStockRequests} from './stockCatalog';
import {api,displayLabel,getVisibleViewsForMode,preferredSimpleMode,type ViewKey} from '../../app/shared';
import {FeatureCatalogue} from '../../components/FeatureCatalogue';
import {stockNavigation} from './navigation';
import {freshEditor,type Editor,type State} from './types';
import './stock-v2.css';

const permitted:Record<string,string[]>={Catalog:['Admin','Accounts','Purchaser'],Stock:['Admin','Accounts'],Sales:['Admin','Sales'],Purchases:['Admin','Purchaser'],Dispatch:['Admin','Warehouse Manager','Out Delivery','Delivery Manager'],Receipts:['Admin','Warehouse Manager','In Delivery','Delivery Manager'],Billing:['Admin','Accounts'],Payments:['Admin','Accounts','Collection Agent','Sales','Purchaser'],Returns:['Admin','Accounts','Warehouse Manager'],Shortages:['Admin','Accounts','Warehouse Manager','Sales']};
const table=(headers:string[],rows:(string|number)[][])=><div className="v2-table"><DataTable headers={headers} rows={rows}/></div>;
const amountFormat=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const amount=(n:number)=>amountFormat.format(n);
export function StockV2Workspace({cartActions,cartResumes,backControl,accountControl,billFocus,onClearBillFocus,user,token,editor,setEditor,warehouse,setWarehouse,busyChanged,sharedSnapshot,onSharedOpen,onParties}:{onParties?:(rows:AppSnapshot['counterparties'])=>void;cartActions?:import('./cartStore').CartActions;cartResumes?:import('./cartStore').CartResume[];backControl?:ReactNode;accountControl?:ReactNode;billFocus?:import('@aapoorti-b2b/domain').BillQrResult;onClearBillFocus?:()=>void;onSharedOpen?:(view:ViewKey)=>void;sharedSnapshot?:AppSnapshot;user:AppUser;token:string;editor:Editor;setEditor:(e:Editor)=>void;warehouse:string;setWarehouse:(w:string)=>void;busyChanged:(b:boolean)=>void}){
 const [warehouses,setWarehouses]=useState<{id:string;name:string}[]>([]),[data,setData]=useState<{state:State;revision:number}|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const dataRef=useRef(data);dataRef.current=data;
 const [workToken,setWorkToken]=useState('');
 const [catalogPage,setCatalogPage]=useState(1),[catalogSearch,setCatalogSearch]=useState('');
 const editorRef=useRef(editor);editorRef.current=editor;
 // Preserve the current position on polling, edits and returning from an open job.
 const previousDesk=useRef('');
 useLayoutEffect(()=>{
   const key=JSON.stringify([warehouse,editor.module]);
   if(previousDesk.current===key)return;
   previousDesk.current=key;
   if(billFocus||document.querySelector('.job-work-page-root'))return;
   const viewport=document.scrollingElement||document.documentElement;
   if(viewport.scrollTop)viewport.scrollTop=0;
 },[warehouse,editor.module,billFocus]);
 const requestId=useRef(0),scope=useRef(warehouse);scope.current=warehouse;
 const config={headers:{authorization:`Bearer ${token}`}};
 const message=(e:any)=>String(e.response?.data?.message||e.message||'Unable to complete this action.');
 useEffect(()=>{let live=true;api.get('/stock-v2/warehouses',config).then(r=>{if(live){setWarehouses(r.data);if(!warehouse&&r.data[0])setWarehouse(r.data[0].id);}}).catch(e=>{if(live)setError(message(e));});return()=>{live=false;};},[token,user.id]);
 async function refresh(strict=false){const w=warehouse,n=++requestId.current;if(!w)return;setError('');try{const r=await api.get(`/stock-v2/${encodeURIComponent(w)}`,config);if(scope.current===w&&n===requestId.current)setData(current=>current&&current.revision>r.data.revision?current:r.data);}catch(e){if(scope.current===w)setError(message(e));if(strict)throw e;}}
 useEffect(()=>{setData(null);void refresh();return()=>{requestId.current++;};},[warehouse,token]);
 useEffect(()=>{const t=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh();},30000);return()=>window.clearInterval(t);},[warehouse,token]);
 const fullState=data?.state;
 const s=fullState&&billFocus&&(editor.module==='Billing'||editor.module==='Dispatch'&&billFocus.action?.step==='physical')?{...fullState,orders:fullState.orders.filter(o=>o.id===billFocus.target.orderId),movements:fullState.movements.filter(m=>m.orderId===billFocus.target.orderId),bills:fullState.bills.filter(b=>b.orderId===billFocus.target.orderId)}:fullState,v=editor.values,rows=editor.lines;
 useEffect(()=>{const current=editorRef.current;if(current.module!=='Sales'||!s)return;const next=reconcileStockRequests(current,s.stockRequests||[]);if(next!==current)setEditor(next);},[s?.stockRequests,editor.module]);
 const physicalClaim=useRef('');
 useEffect(()=>{if(billFocus?.action?.step!=='physical'||editor.module!=='Dispatch'||!data)return;const order=data.state.orders.find(o=>o.id===billFocus.target.orderId);if(!order)return;const claim=data.state.workClaims?.find(c=>c.orderId===order.id&&c.actorId===user.id);setWorkToken(claim?.id||'');if(!editor.lines.length)setEditor({...editor,action:'stock-tools',values:{...editor.values,orderId:order.id,reference:editor.values.reference||'DSP-'+Date.now()},lines:order.lines.filter(l=>l.quantity>l.fulfilled+l.cancelled).map(l=>({lineId:l.id,variantId:l.variantId,quantity:String(l.quantity-l.fulfilled-l.cancelled),rate:String(l.rate)}))});const key=order.id+':'+data.revision;if(!claim&&!busy&&physicalClaim.current!==key){physicalClaim.current=key;void post('work-claim',{orderId:order.id},true);}},[billFocus?.target.orderId,billFocus?.action?.step,data?.state.orders,data?.state.workClaims,editor.action,busy]);
 const catalog=stockFirstCatalog(s?.variants||[],s?.stock||[],catalogSearch),pageCount=Math.max(1,Math.ceil(catalog.length/10)),page=Math.min(catalogPage,pageCount);
 const manager=isSalesTeamManager(user);
 const approvalModule=['Purchase requests','Stock Approvals'].includes(editor.module);
 const approvalRows=[...(s?.stockRequests||[])].sort((a,b)=>{
  const priority=(r:typeof a)=>r.status!=='Pending'?0:r.urgentAt?2:1;
  return priority(b)-priority(a)||(b.urgentAt||b.createdAt||'').localeCompare(a.urgentAt||a.createdAt||'');
 });
 const pendingShortages=manager?(s?.shortages||[]).filter(c=>c.status==='Reported'):[];
 const approvalCount=approvalRows.filter(r=>r.status==='Pending').length+pendingShortages.length;
 const roles=[user.role,...user.roles||[]];const can=(m:string)=>(permitted[m]||[]).some(r=>roles.includes(r as any));
 const navigation=stockNavigation(user,getVisibleViewsForMode(user,preferredSimpleMode(user)));
 const modules=navigation.entries.map(entry=>entry.module),dock=navigation.dock;
 const commonViews=navigation.entries.filter(entry=>!sharedStockPages.includes(entry.module)&&!['Overview','Billing','Shortages','Purchase requests','Stock Approvals','Demand'].includes(entry.module)).map(entry=>entry.module);
 const allowedModule=modules.includes(editor.module);
 useEffect(()=>{if(!allowedModule)setEditor({...editor,module:'Overview',action:''});},[allowedModule,editor.module]);
 const set=(key:string,value:string)=>setEditor({...editor,values:{...v,[key]:value}});
 const line=(i:number,key:string,value:string)=>setEditor({...editor,lines:rows.map((r,j)=>j===i?{...r,[key]:value,...(key==='variantId'&&editor.module!=='Stock'?{rate:String(editor.module==='Purchases'?s?.variants.find(p=>p.id===value)?.purchaseRate||0:s?.variants.find(p=>p.id===value)?.sellingRate||0)}:{}),...(editor.module==='Sales'&&['quantity','variantId'].includes(key)?{cartLineId:crypto.randomUUID(),requestedQuantity:'',stockRequestId:''}:{})}:r)});
 const variantLabel=(id:string)=>{const p=s?.variants.find(p=>p.id===id);return p?`${p.name} | MRP ${amount(p.mrp)}`:id;};
 const o=s?.orders.find(o=>o.id===v.orderId);
 const warehouseJob=['Dispatch','Receipts','Returns'].includes(editor.module);
 const jobId=editor.module==='Returns'?s?.movements.find(m=>m.id===v.movementId)?.orderId:v.orderId;
 const jobClaim=s?.workClaims?.find(c=>c.orderId===jobId);
 const canPostJob=Boolean(jobClaim&&jobClaim.actorId===user.id&&jobClaim.id===workToken);
 useEffect(()=>{setWorkToken('');},[warehouse,jobId,editor.module]);

 const extraCodes:string[]=v.extraCodes?JSON.parse(v.extraCodes):[];
 const field=(key:string,label:string,type='text',required=true)=><label>{label}<input type={type} step={type==='number'?'any':undefined} value={v[key]||''} required={required} onChange={e=>set(key,e.target.value)}/></label>;
 function chooseOrder(orderId:string){const order=s?.orders.find(o=>o.id===orderId);setEditor({...editor,values:{...v,orderId,lineId:''},lines:order?.lines.filter(l=>l.quantity>l.fulfilled+l.cancelled).map(l=>({lineId:l.id,variantId:l.variantId,quantity:'',rate:String(l.rate),mrp:String(s?.variants.find(p=>p.id===l.variantId)?.mrp||'')}))||[],selected:[]});}
 const orderSelect=(side?:string)=><label>Order<select required value={v.orderId||''} onChange={e=>chooseOrder(e.target.value)}><option value="">Select order</option>{s?.orders.filter(o=>!side||o.side===side).map(o=><option key={o.id} value={o.id}>{o.id} | {o.party}</option>)}</select></label>;
 const variantSelect=(value:string,change:(v:string)=>void)=><select required value={value||''} onChange={e=>change(e.target.value)}><option value="">Select article, barcode and MRP</option>{stockFirstCatalog(s?.variants||[],s?.stock||[]).map(p=><option key={p.id} value={p.id}>{variantLabel(p.id)} ? Available {s?.stock.find(t=>t.variantId===p.id)?.available||0}</option>)}</select>;
 async function post(action:string,payload:unknown,preserveEditor=false){if(!data||busy)return;const w=warehouse;setBusy(true);busyChanged(true);setError('');setNotice('');try{const r=await api.post(`/stock-v2/${encodeURIComponent(w)}/${action}`,{revision:data.revision,payload:['dispatch','receipt','return'].includes(action)?{...(payload as object),workClaimId:workToken}:payload},config);if(scope.current===w){setData(current=>current&&current.revision>r.data.revision?current:r.data);if(action==='work-claim'||action==='work-takeover')setWorkToken(r.data.state.workClaims?.find((c:{orderId:string;id:string})=>c.orderId===(payload as {orderId:string}).orderId)?.id||'');if(action==='work-release')setWorkToken('');if(!preserveEditor)setEditor({...freshEditor(),module:editor.module,...(billFocus&&(billFocus.action?.step==='physical'||editor.module==='Billing')?{action:billFocus.action?.step==='physical'?'stock-tools':'',values:{orderId:billFocus.target.orderId}}:{})});setNotice(action==='work-claim'||action==='work-takeover'?'This job is assigned to you.':action==='work-release'?'Job released. Another staff member can start it.':action==='stock-request'?'Purchase request sent to SM. Stocked quantity remains in your cart.':action==='stock-request-decision'?'SM decision saved. The salesman cart will update on refresh.':'Posted in New version. Old records were not changed.');}}catch(e){setError(message(e));await refresh();}finally{setBusy(false);busyChanged(false);}}
 async function mutate(action:string,payload:unknown){const current=dataRef.current;if(!current)throw Error('Wait for the warehouse to load.');const w=warehouse;setBusy(true);busyChanged(true);setError('');try{const {data:next}=await api.post(`/stock-v2/${encodeURIComponent(w)}/${action}`,{revision:current.revision,payload},config);if(scope.current!==w)throw Error('Warehouse changed. Reopen the current job.');dataRef.current=next;setData(next);setNotice('Saved successfully.');return next as {state:State;revision:number};}catch(e){setError(message(e));await refresh();throw e;}finally{setBusy(false);busyChanged(false);}}
 async function requestStock(i:number){const row=rows[i],requestedTotal=Number(row.requestedQuantity||row.quantity),available=s?.stock.find(t=>t.variantId===row.variantId)?.available||0;if(!row.variantId||!Number.isFinite(requestedTotal)||requestedTotal<=available){setError('Choose an article and enter a wanted quantity above available stock.');return;}
  const cartId=v.cartId||crypto.randomUUID(),cartLineId=row.cartLineId||crypto.randomUUID();setEditor({...editor,values:{...v,cartId},lines:rows.map((r,j)=>i===j?{...r,cartLineId,requestedQuantity:String(requestedTotal),quantity:String(available),stockRequestId:''}:r)});await post('stock-request',{cartId,cartLineId,variantId:row.variantId,requestedTotal},true);
 }
 function submit(){
  const m=editor.module;
  if(m==='Catalog')return editor.action==='catalog-import'?post('catalog-import',{reference:v.reference,lines:rows}):post('variant',{...v,additionalBarcodes:extraCodes.filter(x=>x.trim())});
  if(m==='Stock')return post('opening',{...v,lines:rows});
  if(m==='Sales'||m==='Purchases')return post('order',{side:m==='Sales'?'Sales':'Purchase',party:v.party,collectorUsername:v.collectorUsername,cartId:v.cartId,procurementRequestId:v.procurementRequestId,lines:rows.filter(r=>Number(r.quantity)>0)});
  if(m==='Dispatch'||m==='Receipts')return post(m==='Dispatch'?'dispatch':'receipt',{...v,lines:rows.filter(r=>Number(r.quantity)>0),supplierInvoice:v.supplierInvoice==='yes'});
  if(m==='Billing')return post('bill',{...v,movementIds:editor.selected});
  if(m==='Payments')return post('payment',{...v,kind:v.kind||'Payment'});
  if(m==='Returns')return post('return',v);
  if(m==='Shortages'){const {decision,claimId,note,...report}=v;return post('shortage',report);}
 }
 async function importFile(file:File){
  return trackAction(async()=>{try{const XLSX=await import('xlsx');const book=XLSX.read(await file.arrayBuffer(),{type:'array',raw:true});const raw=XLSX.utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]],{defval:''});if(!raw.length||raw.length>500)throw Error('Import must contain 1–500 lines.');
  const lines=raw.map((r,i)=>{const lineId=String(r.lineId||'').trim();const barcode=String(r.barcode||'').trim();const mrp=String(r.mrp??'').trim();const matches=o?.lines.filter(l=>articleCodes(s?.variants.find(p=>p.id===l.variantId)).includes(barcode))||[];const source=lineId?o?.lines.find(l=>l.id===lineId):matches.length===1?matches[0]:undefined;
   if(!source)throw Error(`Row ${i+2}: supply a valid lineId (required for multiple MRPs of one barcode).`);
   if(r.quantity===''||r.rate===''||!Number.isFinite(Number(r.quantity))||!Number.isFinite(Number(r.rate))||Number(r.quantity)<0||Number(r.rate)<0||!mrp||!Number.isFinite(Number(mrp))||Number(mrp)<=0)throw Error(`Row ${i+2}: quantity, rate and MRP are required numbers.`);
   return {lineId:source.id,variantId:source.variantId,quantity:String(r.quantity),rate:String(r.rate),mrp};});
  if(new Set(lines.map(l=>l.lineId)).size!==lines.length)throw Error('Duplicate PO line in import.');
  setEditor({...editor,lines,importName:file.name});setNotice('ERP file loaded for review. Confirm physical receipt to post stock.');
 }catch(e){setError(message(e));}  });
}
 async function importStockFile(file:File){
  return trackAction(async()=>{try{
  const XLSX=await import('xlsx');const book=XLSX.read(await file.arrayBuffer(),{type:'array',raw:true});const raw=XLSX.utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]],{defval:''});if(!raw.length||raw.length>5000)throw Error('Import must contain 1–5,000 rows.');
  const mapped=raw.map((row,i):Record<string,string>=>{const r=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.trim().toLowerCase().replace(/[^a-z0-9]/g,''),v]));const barcode=String(r.barcode??'').trim(),mrp=String(r.mrp??'').trim();if(!barcode||!mrp||Number(mrp)<=0||!Number.isFinite(Number(mrp)))throw Error(`Row ${i+2}: barcode and positive MRP are required.`);
   if(editor.module==='Catalog'){const name=String(r.articlename||r.name||'').trim(),purchaseRate=String(r.purrate??r.purchaserate??''),sellingRate=String(r.sellingrate??r.saleprice??stockRateReference(Number(purchaseRate)));if(!name||purchaseRate===''||!Number.isFinite(Number(purchaseRate)))throw Error(`Row ${i+2}: article name and purchase rate required.`);return {name,barcode,mrp,purchaseRate,sellingRate};}
   const p=s?.variants.find(p=>articleCodes(p).includes(barcode)&&p.mrp===Number(mrp));if(!p)throw Error(`Row ${i+2}: ${barcode}, MRP ${mrp} is missing from New catalog. Import the catalog first.`);const quantity=String(r.closqty??r.closingquantity??r.quantity??''),unbilledQuantity=String(r.unbilledquantity??0);if(quantity===''||!Number.isFinite(Number(quantity))||Number(quantity)<0)throw Error(`Row ${i+2}: invalid closing quantity.`);return {variantId:p.id,quantity,unbilledQuantity};
  });
  setEditor({...editor,action:editor.module==='Catalog'?'catalog-import':editor.action,lines:mapped,importName:file.name,values:{...v,reference:v.reference||file.name}});setNotice(`${mapped.length} rows loaded. Review before confirming; nothing has been posted.`);
 }catch(e){setError(message(e));}  });
}
 async function downloadTemplate(){
  return trackAction(async()=>{if(!o)return;const XLSX=await import('xlsx');const rows=o.lines.filter(l=>l.quantity>l.fulfilled+l.cancelled).map(l=>({lineId:l.id,barcode:s?.variants.find(p=>p.id===l.variantId)?.barcode,mrp:s?.variants.find(p=>p.id===l.variantId)?.mrp,quantity:l.quantity-l.fulfilled-l.cancelled,rate:l.rate}));const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.json_to_sheet(rows),'ERP Receipt');XLSX.writeFile(b,`${o.id}-receipt-template.xlsx`);  });
}
 useEffect(()=>{
  function dismiss(e:Event){
   if(e.type==='keydown'&&(e as KeyboardEvent).key!=='Escape')return;
   document.querySelectorAll<HTMLDetailsElement>('.production-header details[open]').forEach(menu=>{
    if(e.type==='keydown'||!menu.contains(e.target as Node)){
     menu.open=false;
     if(e.type==='keydown')menu.querySelector('summary')?.focus();
    }
   });
  }
  document.addEventListener('click',dismiss);
  document.addEventListener('keydown',dismiss);
  return ()=>{document.removeEventListener('click',dismiss);document.removeEventListener('keydown',dismiss);};
 },[]);
 if(!warehouse)return <section className="stock-v2"><div className="production-header">{backControl}{accountControl}</div><h1>New version</h1><p>{error||'No warehouse is assigned. Ask an administrator to assign warehouse access.'}</p></section>;
 const label=(module:string)=>{const entry=navigation.entries.find(entry=>entry.module===module);return entry?displayLabel(entry.view,user)||module:module;};
 const icon=(module:string)=>navigation.entries.find(entry=>entry.module===module)?.view||module;
 const open=(module:string)=>{if(module!==editor.module)onClearBillFocus?.();const entry=navigation.entries.find(entry=>entry.module===module);if(entry&&commonViews.includes(module)&&onSharedOpen){onSharedOpen(entry.view);return;}if(modules.includes(module))setEditor({...editor,module,action:''});};
 const attention=fullState?productionAttention(fullState,user,modules,sharedSnapshot?.users):[];
 const pendingByModule=new Map<string,number>();
 for(const item of attention)pendingByModule.set(item.module,(pendingByModule.get(item.module)||0)+item.count);
 const personalHome=editor.module==='Overview'&&(isManagedSalesAccount(user)||roles.includes('Data Analyst'));
 const held=cartActions?.held.filter(cart=>modules.some(m=>m===cart.module)&&(editor.module==='Overview'||editor.module===cart.module))||[];
 return <section className={`stock-v2 app-shell v2-legacy-shell${preferredSimpleMode(user)?' simple-shell':''}`}  aria-label="New version workspace">
 <header className="production-header">
  {backControl}
  <div className="app-topbar-copy"><small>B CONNECT</small><strong title={label(editor.module)}>{label(editor.module)}</strong></div>
  {(editor.module!=='Dispatch'||editor.action==='stock-tools')&&<HeaderBillScanner module={editor.module}/>}
  <details className="production-modules"><summary aria-label="Modules"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">{[1,11].flatMap(x=>[1,11].map(y=><rect key={x+'-'+y} x={x} y={y} width="6" height="6" rx="1"/>))}</svg><span>Modules</span></summary>
   <nav aria-label="New version modules">{modules.map(m=><button type="button" key={m} disabled={busy} aria-current={m===editor.module?'page':undefined} onClick={event=>{open(m);event.currentTarget.closest('details')?.removeAttribute('open');}}>{label(m)}{m==='Stock Approvals'&&approvalCount?` (${approvalCount})`:''}</button>)}</nav>
  </details>
  {accountControl}
  <div className="production-location">
   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 21V8l10-5 10 5v13H2ZM7 21V11h10v10M7 15h10"/></svg>
   <select aria-label="Warehouse" disabled={busy} value={warehouse} onChange={e=>setWarehouse(e.target.value)}>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select>
   <button type="button" aria-label="Refresh" onClick={()=>void refresh()} disabled={busy}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 4v6h-6M21 10a9 9 0 1 0 0 5"/></svg>Refresh</button>
  </div>
 </header>
 <div className={roles.includes('Data Analyst')?'workspace-shell ana-new-workspace':undefined}>{roles.includes('Data Analyst')&&<aside className="sidebar panel"><div className="sidebar-head"><span className="eyebrow">Intelligence modules</span><h2>{user.fullName}</h2></div><nav className="side-nav">{modules.map(m=><button key={m} type="button" className={editor.module===m?'tab-button active':'tab-button'} onClick={()=>open(m)}>{label(m)}</button>)}</nav></aside>}<div className="content-shell">{billFocus&&<BillWorkProgress focus={billFocus} token={token} revision={data?.revision||0} onAction={result=>{window.dispatchEvent(new CustomEvent('bconnect-open-bill',{detail:result}));}} onClear={()=>onClearBillFocus?.()}/>}
 {error&&sharedStockPages.includes(editor.module)&&<p className="message error" role="alert">{error}</p>}
 {notice&&sharedStockPages.includes(editor.module)&&<p className="message success" role="status">{notice}</p>}
 {s&&editor.module==='Overview'&&cartResumes?.filter(cart=>modules.some(m=>m===cart.module)).map(cart=>
  <button type="button" className="production-resume-cart" key={cart.module} disabled={busy} onClick={cart.open}>
   <strong>Resume {cart.module==='Sales'?'SO':'PO'} cart &middot; {cart.items} {cart.items===1?'item':'items'}</strong>
   <span>Expires at {new Date(cart.expiresAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})} &rarr;</span>
  </button>)}
 {s&&cartActions&&held.length>0&&<details className="held-carts">
  <summary>Held carts ({held.length})</summary>
  {held.map(cart=><article key={cart.key}>
   <div><strong>{cart.module==='Sales'?'SO':'PO'} &middot; {cart.party}</strong>
    <span>{cart.items} {cart.items===1?'item':'items'} &middot; &#8377;{cart.total.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</span>
    <small>Expires at {new Date(cart.expiresAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})}</small>
   </div>
   <button type="button" className="primary-button" disabled={busy} onClick={()=>cartActions.resume(cart)}>{cartActions.active.includes(cart.module)?'Hold current & resume':'Resume'}</button>
  </article>)}
 </details>}
 {s&&editor.module==='Overview'&&<section className="panel production-attention" aria-label="Needs attention">
 <div className="section-head"><h2>Needs attention</h2><small>{warehouses.find(w=>w.id===warehouse)?.name} {s.opening&&<> · Opening {new Date(s.opening.cutoff).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'})}</>}</small></div>
 {attention.length?<div>{attention.map(item=><button key={item.title} type="button" className="ghost-button" disabled={busy} onClick={()=>open(item.module)}><strong>{item.count}</strong> {item.title}</button>)}</div>:<p>{s.opening?'No pending work for your role.':'Opening stock has not been posted.'}</p>}
 </section>}
 {editor.module==='Overview'&&!roles.includes('Data Analyst')&&<FeatureCatalogue views={navigation.entries.map(entry=>entry.view)} user={user} onOpen={view=>{const entry=navigation.entries.find(entry=>entry.view===view);if(entry)open(entry.module);}}/>}
 {s&&data&&(personalHome||sharedStockPages.includes(editor.module))&&editor.action!=='stock-tools'?<LegacyStockPages onParties={onParties} onHoldCart={cartActions?.hold} billFocus={billFocus} key={warehouse+':'+editor.module} data={data} shared={sharedSnapshot} user={user} token={token} warehouse={warehouse} editor={editor} setEditor={setEditor} mutate={mutate} refresh={refresh} liveRefresh={()=>refresh(true)}/>:<>
 <section className="panel v2-module-panel" aria-label={editor.module==='Overview'?'Stock summary':label(editor.module)}>
 {editor.action==='stock-tools'&&<button type="button" className="ghost-button" onClick={()=>setEditor({...editor,action:''})}>Back to {label(editor.module)}</button>}
 <div className="section-head"><div><span className="eyebrow">B CONNECT &middot; Stock controlled</span><h2>{editor.module==='Overview'?'Stock summary':label(editor.module)}</h2></div>{s&&!approvalModule&&<small>{s.variants.length} variants | {s.stock.reduce((n,t)=>n+t.onHand,0).toLocaleString('en-IN')} units on hand</small>}</div>
 {!approvalModule&&<> <details className="v2-booking-help"><summary>New booking: quick guide</summary><ol><li>Choose Sales, customer, article and MRP.</li><li>Book available stock normally. For more, enter Wanted quantity and select Request extra quantity from SM.</li><li>While pending or declined, only the stocked quantity remains. SM approval adds the full approved quantity.</li><li>Confirm the order when ready. Warehouse dispatch and bills follow actual quantities.</li></ol><p>Use New for production work. Old records and drafts remain separate.</p></details><details className="v2-rules"><summary>Stock and billing rules</summary><p className="v2-policy">Stock moves on confirmed receipt and dispatch. Billing never moves stock. Sales above available stock require approval from the SM login. Dispatch remains limited to physical stock. Purchase +3% is an advisory reference; lower entered rates are allowed. Unit rates exclude GST; bill and ledger amounts include GST.</p></details></>}
 {error&&<p role="alert" className="v2-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {!s?<p role="status">Loading New version…</p>:<>
 {editor.module==='Overview'&&<><div className="v2-metrics"><article><strong>{s.variants.length}</strong> Barcode + MRP variants</article><article><strong>{s.stock.reduce((n,t)=>n+t.onHand,0).toLocaleString('en-IN')}</strong> Units on hand</article><article><strong>{s.orders.flatMap(o=>o.lines).reduce((n,l)=>n+l.quantity-l.fulfilled-l.cancelled,0)}</strong> Pending units</article><article><strong>{amount(s.ledger.reduce((n,l)=>n+l.advance,0))}</strong> Advances / credits</article></div><p>{s.opening?`Opening stock posted${s.opening.sourceFile?` from ${s.opening.sourceFile}`:''}. ${s.opening.sourceQuantity!==undefined?`${s.opening.sourceQuantity.toLocaleString('en-IN')} source units across ${s.opening.sourceRows} variants. `:''}Cutoff: ${s.opening.cutoff}. Basis: ${s.opening.basis}.`:'Start by adding catalog variants, then reconcile opening stock. '}</p></>}
 {['Catalog','Sales'].includes(editor.module)&&<><label>Search available catalog<input value={catalogSearch} onChange={e=>{setCatalogSearch(e.target.value);setCatalogPage(1);}} placeholder="Article, barcode or MRP"/></label><p>Stocked articles first ? 10 per page. Out-of-stock articles remain searchable further down.</p>{table(['Article','Barcode','MRP','On hand','Available','Purchase rate','Reference +3%','Selling rate','Spread / unit'],catalog.slice((page-1)*10,page*10).map(p=>[p.name,p.barcode,amount(p.mrp),s.stock.find(t=>t.variantId===p.id)?.onHand||0,s.stock.find(t=>t.variantId===p.id)?.available||0,amount(p.purchaseRate),amount(p.suggestedRate??stockRateReference(p.purchaseRate)),amount(p.sellingRate),amount(p.spreadAmount??stockRateSpread(p.purchaseRate,p.sellingRate).amount)]))}<div className="v2-pagination"><button type="button" disabled={page<=1} onClick={()=>setCatalogPage(page-1)}>Previous articles</button><span>Page {page} of {pageCount}</span><button type="button" disabled={page>=pageCount} onClick={()=>setCatalogPage(page+1)}>Next articles</button></div></>}
 {editor.module==='Stock'&&<p>Purchase value at current rates: {amount(s.stock.reduce((n,t)=>n+t.onHand*(s.variants.find(p=>p.id===t.variantId)?.purchaseRate||0),0))}. {s.stock.filter(t=>t.onHand>0).length} stocked variants; {s.stock.filter(t=>t.onHand===0).length} zero-stock variants.</p>}{editor.module==='Stock'&&table(['Article / Barcode / MRP','On hand','Committed demand','Available','Awaiting stock'],s.stock.map(t=>[variantLabel(t.variantId),t.onHand,t.reserved,t.available,t.backordered||0]))}
 {['Sales','Purchases','Dispatch','Receipts'].includes(editor.module)&&table(['Order','Party','Line ID','Article / Barcode / MRP','Ordered','Dispatched / received','Cancelled','Pending','Ordered rate'],s.orders.filter(o=>['Sales','Dispatch'].includes(editor.module)?o.side==='Sales':o.side==='Purchase').flatMap(o=>o.lines.map(l=>[o.id,o.party,l.id,variantLabel(l.variantId),l.quantity,l.fulfilled,l.cancelled,l.quantity-l.fulfilled-l.cancelled,amount(l.rate)])))}
 {editor.module==='Billing'&&table(['Bill','Side','Order','Document','Amount'],s.bills.map(b=>[b.id,b.side,b.orderId,b.reference,amount(b.amount)]))}
 {editor.module==='Payments'&&table(['Payment','Order','Kind','Status','Reference','Amount'],s.payments.map(p=>[p.id,p.orderId,p.kind,p.status,p.reference,amount(p.amount)]))}
 {editor.module==='Ledger'&&table(['Order','Side','Party','Billed','Return credits','Net paid','Due','Advance / refund due'],s.ledger.map(l=>{const o=s.orders.find(o=>o.id===l.orderId)!;return [l.orderId,o.side,o.party,amount(l.billed),amount(l.credits),amount(l.paid),amount(l.due),amount(l.advance)];}))}
 {editor.module==='Returns'&&table(['Return','Order','Article','Condition','Quantity','Credit'],s.movements.filter(m=>m.kind.includes('return')).map(m=>[m.id,m.orderId||'',variantLabel(m.variantId),m.kind==='Sales return'?m.condition||'Normal':'',Math.abs(m.quantity),amount(Math.abs(m.quantity)*m.rate*(1+(m.gstRate||0)/100))]))}
 {editor.module==='Shortages'&&table(['Claim','Order','Dispatch','Short quantity','Reason','Status','Verification note'],(s.shortages||[]).map(c=>[c.id,c.orderId,c.movementId,c.quantity,c.reason,c.status,c.note||'']))}

 {editor.module==='Demand'&&roles.includes('Purchaser')&&<>
 <p>Approved carts and booked sales are counted once. Check open POs before buying. Accepted receipts reduce demand.</p>
 {productionDemand(s).length?table(['Product','MRP','On hand','Booked','Approved but unbooked','Short by'],productionDemand(s).map(row=>{
 const product=s.variants.find(v=>v.id===row.variantId);
 return [product?.name||'Product unavailable',product?amount(product.mrp):'Unavailable',row.onHand,row.reserved,row.approved,row.shortage];
 })):<p>No approved shortages to buy.</p>}
 <button type="button" className="primary-button" onClick={()=>open('Purchases')}>Open Purchase</button>
 </>}
 {approvalModule&&s&&pendingShortages.length>0&&<section className="panel shortage-inbox" aria-label="Short supply approvals">
  <h2>Short supply ({pendingShortages.length})</h2>
  {pendingShortages.map(claim=>{
    const order=s.orders.find(o=>o.id===claim.orderId);
    const movement=s.movements.find(m=>m.id===claim.movementId);
    const product=s.variants.find(v=>v.id===movement?.variantId);
    const credit=movement?claim.quantity*movement.rate*(1+(movement.gstRate||0)/100):0;
    const reporter=sharedSnapshot?.users.find(person=>Number(person.id)===claim.createdBy);
    return <form key={claim.id} className="shortage-review" onSubmit={e=>{
      e.preventDefault();
      const decision=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
      if(!decision||busy)return;
      const note=String(new FormData(e.currentTarget).get('note')||'').trim();
      void post('shortage',{claimId:claim.id,decision,note:note||'SM '+decision.toLowerCase()+' short supply'});
    }}>
      <header><strong>{order?.party}</strong><small>{order?.orderNumber||claim.orderId.slice(0,12)}</small></header>
      <div>{product?.name||'Product unavailable'} &middot; MRP {product?.mrp}</div>
      <div className="delivery-total">
        <span><b>{claim.quantity} short</b> of {movement&&Math.abs(movement.quantity)} dispatched</span>
        <strong>Credit on approval {credit.toLocaleString('en-IN',{style:'currency',currency:'INR'})}</strong>
      </div>
      <small>{reporter&&reporter.fullName+' - '}{claim.reason.split(' / DCO2-')[0]}</small>
      <details><summary>Add review note</summary><input aria-label="Review note" name="note" maxLength={250}/></details>
      <div className="payment-card-actions">
        <button type="submit" value="Approved" className="primary-button" disabled={busy||!movement}>Approve shortage</button>
        <button type="submit" value="Rejected" className="ghost-button" disabled={busy}>Reject</button>
      </div>
    </form>;
  })}
 </section>}
 {approvalModule&&manager&&s&&<PickRegister key={'pick-'+warehouse} state={s} warehouse={warehouse} userId={user.id}/>}
 {approvalModule&&<StockApprovals key={warehouse} manager={manager} busy={busy} article={variantLabel}
   rows={approvalRows.map(r=>({...r,salesmanName:r.salesmanName||sharedSnapshot?.users.find(person=>Number(person.id)===Number(r.createdBy))?.fullName||'Name unavailable'}))}
   decide={async(requestIds,decision,note)=>{
    await mutate('stock-request-decision',{requestIds,decision,note});
    setNotice(requestIds.length+' '+(requestIds.length===1?'request':'requests')+' '+decision.toLowerCase()+'.');
   }}/>}
 {editor.module==='Reports'&&<>{table(['Movement','Kind','Order','Article / Barcode / MRP','Quantity','Reference','Date'],s.movements.map(m=>[m.id,m.kind,m.orderId||'',variantLabel(m.variantId),m.quantity,m.reference,m.createdAt]))}{table(['Date','User','Action','Reference'],s.audit.map(a=>[a.at,a.actor,a.action,a.id]))}</>}
 {can(editor.module)&&!(editor.module==='Stock'&&s.opening)&&<form inert={busy} onSubmit={e=>{e.preventDefault();void submit();}} className="v2-editor"><h2>{({Catalog:'Add MRP variant',Stock:'Reconcile opening stock',Sales:'Create sales order',Purchases:'Create purchase order',Dispatch:'Confirm actual dispatch',Receipts:'Import / confirm actual receipt',Billing:'Bill confirmed movements',Payments:'Record payment or refund',Returns:'Receive / send return and record credit',Shortages:'Report a dispatch shortage'} as Record<string,string>)[editor.module]}</h2>
 {editor.module==='Catalog'&&<><label>Import catalog Excel / CSV<input type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={e=>{if(e.target.files?.[0])void importStockFile(e.target.files[0]);e.target.value='';}}/></label>{editor.action==='catalog-import'?<>{field('reference','Unique import reference')}<div className="v2-lines">{table(['Article','Barcode','MRP','Purchase rate','Selling rate'],rows.map(r=>[r.name,r.barcode,r.mrp,r.purchaseRate,r.sellingRate]))}<button type="button" onClick={()=>setEditor({...freshEditor(),module:'Catalog'})}>Clear import</button></div></>:<>{field('name','Article name')}<BarcodeFields required primary={v.barcode} extra={extraCodes} onChange={(barcode,extra)=>setEditor({...editor,values:{...v,barcode,extraCodes:JSON.stringify(extra)}})}/>{field('mrp','MRP','number')}{field('purchaseRate','Purchase rate','number')}{field('sellingRate','Selling rate','number')}</>}</>}
 {editor.module==='Stock'&&<>{field('cutoff','Opening cutoff','datetime-local')}<label>Closing stock basis<select value={v.basis||''} required onChange={e=>set('basis',e.target.value)}><option value="">Choose basis</option><option value="Physical">Physical warehouse count</option><option value="ERP before unbilled dispatch">ERP balance including unbilled dispatch</option></select></label><label>Import closing stock Excel / CSV<input type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={e=>{if(e.target.files?.[0])void importStockFile(e.target.files[0]);e.target.value='';}}/></label><p>Physical count already excludes dispatched goods. For ERP balances, enter dispatched unbilled quantity to subtract once. Import columns: BARCODE, MRP, CLOS QTY; optional unbilledQuantity.</p></>}
 {['Sales','Purchases'].includes(editor.module)&&field('party',editor.module==='Sales'?'Customer':'Supplier')}{editor.module==='Purchases'&&<label>Approved purchase request (optional)<select value={v.procurementRequestId||''} onChange={e=>{const request=(s.stockRequests||[]).find(r=>r.id===e.target.value);setEditor({...editor,values:{...v,procurementRequestId:e.target.value},lines:request?[{variantId:request.variantId,quantity:String(request.shortageQuantity),rate:String(s.variants.find(p=>p.id===request.variantId)?.purchaseRate||0)}]:rows});}}><option value="">Independent PO</option>{(s.stockRequests||[]).filter(r=>['Approved','Used'].includes(r.status)).map(r=><option key={r.id} value={r.id}>{variantLabel(r.variantId)} ? {r.shortageQuantity} extra ? {r.id}</option>)}</select></label>}{editor.module==='Sales'&&field('collectorUsername','Assigned collector login (optional)','text',false)}
 {['Stock','Sales','Purchases'].includes(editor.module)&&<div className="v2-lines">{rows.map((r,i)=><div key={i}><label>Article + MRP{variantSelect(r.variantId,id=>line(i,'variantId',id))}</label><label>Quantity<input type="number" step="any" min="0" required value={r.quantity||''} onChange={e=>line(i,'quantity',e.target.value)}/></label>{editor.module==='Stock'?<label>Dispatched unbilled<input type="number" min="0" step="any" value={r.unbilledQuantity||'0'} onChange={e=>line(i,'unbilledQuantity',e.target.value)}/></label>:<label>Agreed unit rate (before GST)<input type="number" min="0" step="any" required value={r.rate||''} onChange={e=>line(i,'rate',e.target.value)}/></label>}{editor.module!=='Stock'&&<label>GST %<input type="number" min="0" max="100" step="any" value={r.gstRate||'0'} onChange={e=>line(i,'gstRate',e.target.value)}/></label>}<button type="button" onClick={()=>setEditor({...editor,lines:rows.filter((_,j)=>j!==i)})}>Remove line</button>{editor.module==='Sales'&&<div className="v2-stock-request"><small>Available: {s.stock.find(t=>t.variantId===r.variantId)?.available??0}</small>{(()=>{const p=s.variants.find(p=>p.id===r.variantId);if(!p)return null;const price=Number(r.rate||0),spread=stockRateSpread(p.purchaseRate,price);return <small>Reference +3%: {amount(p.suggestedRate??stockRateReference(p.purchaseRate))} | Spread / unit: {amount(spread.amount)}{spread.percent===null?'':` (${spread.percent.toFixed(2)}%)`} | Line spread: {amount(spread.amount*Number(r.quantity||0))}. Advisory only; no purchase-price blocker.</small>;})()}<label>Wanted quantity<input type="number" min="0" step="any" value={r.requestedQuantity||r.quantity||''} onChange={e=>line(i,'requestedQuantity',e.target.value)}/></label><button type="button" disabled={busy||!r.variantId} onClick={()=>void requestStock(i)}>Request extra quantity from SM</button>{(()=>{const request=cartStockRequest(s.stockRequests||[],editor,r);return request?<small role="status">{request.shortageQuantity} requested from SM ? {request.status}{request.note?` ? ${request.note}`:''}. {request.status==='Approved'?'Full approved quantity is in the cart.':request.status==='Rejected'?'Request declined; stocked quantity stays in your cart.':'Your stocked quantity remains in the cart.'}</small>:null;})()}</div>}</div>)}<button type="button" onClick={()=>setEditor({...editor,lines:[...rows,{variantId:'',quantity:'',rate:'',unbilledQuantity:'0'}]})}>Add line</button></div>}
 {['Dispatch','Receipts','Billing','Payments'].includes(editor.module)&&orderSelect(editor.module==='Dispatch'?'Sales':editor.module==='Receipts'?'Purchase':undefined)}
 {['Dispatch','Receipts'].includes(editor.module)&&<>{field('reference',editor.module==='Dispatch'?'Dispatch document number':'ERP receipt document number')}{editor.module==='Receipts'&&<><button type="button" disabled={!o} onClick={downloadTemplate}>Download ERP template</button><label>Import ERP Excel / CSV<input type="file" accept=".xlsx,.xls,.csv" disabled={!o||busy} onChange={e=>{if(e.target.files?.[0])void importFile(e.target.files[0]);e.target.value='';}}/></label><small>{editor.importName}</small><label>Supplier invoice included?<select value={v.supplierInvoice||'no'} onChange={e=>set('supplierInvoice',e.target.value)}><option value="no">No — receipt only</option><option value="yes">Yes — record payable</option></select></label>{v.supplierInvoice==='yes'&&field('invoiceReference','Supplier invoice number')}</>}
 <div className="v2-lines">{rows.map((r,i)=>{const source=o?.lines.find(l=>l.id===r.lineId);return <div key={r.lineId}><strong>{variantLabel(r.variantId)}</strong><small>Pending: {source?source.quantity-source.fulfilled-source.cancelled:0}; ordered rate: {source?.rate}</small><label>Actual quantity<input min="0" type="number" step="any" value={r.quantity||''} onChange={e=>line(i,'quantity',e.target.value)}/></label>{editor.module==='Receipts'&&<><label>Actual rate<input type="number" min="0" step="any" required value={r.rate} onChange={e=>line(i,'rate',e.target.value)}/></label><label>Actual MRP<input type="number" min="0.01" step="any" required value={r.mrp} onChange={e=>line(i,'mrp',e.target.value)}/></label></>}</div>;})}</div><p>Only the actual quantity is posted. The balance stays pending on the original order.</p><label className="v2-confirm"><input type="checkbox" required/>I checked the physical quantities and differences above.</label></>}
 {editor.module==='Billing'&&<>{field('reference','Bill / invoice number')}<div className="v2-lines">{s.movements.filter(m=>m.orderId===v.orderId&&['Dispatch','Receipt'].includes(m.kind)&&!s.bills.some(b=>b.movementIds.includes(m.id))).map(m=><label key={m.id}><input type="checkbox" checked={editor.selected.includes(m.id)} onChange={e=>setEditor({...editor,selected:e.target.checked?[...editor.selected,m.id]:editor.selected.filter(id=>id!==m.id)})}/>{m.reference} · {variantLabel(m.variantId)} · {Math.abs(m.quantity)} units · {amount(Math.abs(m.quantity)*m.rate)}</label>)}</div><p>Each dispatch can be billed separately. No stock will be deducted again.</p></>}
 {editor.module==='Payments'&&<><label>Type<select value={v.kind||'Payment'} onChange={e=>set('kind',e.target.value)}><option>Payment</option><option>Refund</option></select></label>{field('amount','Amount','number')}{field('reference','Unique payment / refund reference')}<p>Accounts verifies staff payment submissions before they reduce the balance. Verified payments exceeding billed value remain an advance. Refunds cannot exceed the available advance or credit.</p></>}
 {editor.module==='Returns'&&<><label>Original billed movement<select value={v.movementId||''} required onChange={e=>set('movementId',e.target.value)}><option value="">Choose dispatch / receipt</option>{s.movements.filter(m=>['Dispatch','Receipt'].includes(m.kind)&&s.bills.some(b=>b.movementIds.includes(m.id))).map(m=><option value={m.id} key={m.id}>{m.kind} | {m.reference} | {variantLabel(m.variantId)} | {Math.abs(m.quantity)}</option>)}</select></label>{s.movements.some(m=>m.id===v.movementId&&m.kind==='Dispatch')&&<div>
  <strong>Stock condition</strong>
  <ReturnConditionButtons disabled={busy} value={v.condition==='Damage'||v.condition==='Expired'?v.condition:'Normal'} onChange={condition=>set('condition',condition)}/>
  <small>{v.condition==='Damage'||v.condition==='Expired'?v.condition+' stock will be blocked from sale.':'Returned quantity will be available for sale.'}</small>
 </div>}{field('quantity','Actual return quantity','number')}</>}
 {editor.module==='Shortages'&&<><label>Original dispatch<select required value={v.movementId||''} onChange={e=>set('movementId',e.target.value)}><option value="">Select dispatch</option>{s.movements.filter(m=>m.kind==='Dispatch').map(m=><option key={m.id} value={m.id}>{m.reference} | {variantLabel(m.variantId)} | {Math.abs(m.quantity)}</option>)}</select></label>{field('quantity','Short quantity','number')}{field('reason','Shortage reason')}<p>Reporting a shortage does not change stock or money. Once verified, its credit appears against the original bill; no stock is added unless goods physically return.</p></>}
 {warehouseJob&&<div className="v2-job-claim" role="group" aria-label="Job ownership"><strong>One person per job</strong>{!jobId?<p>Select the SO, PO or original movement first.</p>:<><p>{jobClaim?`${jobClaim.actorName} is handling this job.`:'This job is available.'}</p>{(!jobClaim||jobClaim.actorId===user.id)&&<button type="button" disabled={busy||canPostJob} onClick={()=>void post('work-claim',{orderId:jobId},true)}>{jobClaim?'Continue my work':'Start work'}</button>}{canPostJob&&<button type="button" disabled={busy} onClick={()=>void post('work-release',{orderId:jobId,workClaimId:workToken},true)}>Release job</button>}{jobClaim&&jobClaim.actorId!==user.id&&roles.includes('Admin')&&<><label>Takeover reason<input value={v.takeoverReason||''} onChange={e=>set('takeoverReason',e.target.value)}/></label><button type="button" disabled={busy||!v.takeoverReason?.trim()} onClick={()=>void post('work-takeover',{orderId:jobId,workClaimId:jobClaim.id,reason:v.takeoverReason},true)}>Take over job</button></>}</>}</div>}
 <button type="submit" disabled={busy||!data||(warehouseJob&&!canPostJob)}>{busy?'Posting…':'Confirm and post'}</button>
 </form>}
 {editor.module==='Payments'&&roles.some(r=>['Admin','Accounts'].includes(r))&&<form inert={busy} className="v2-editor" onSubmit={e=>{e.preventDefault();void post('payment-review',v);}}><h2>Verify a staff payment</h2><label>Submitted payment<select required value={v.paymentId||''} onChange={e=>set('paymentId',e.target.value)}><option value="">Select submitted payment</option>{s.payments.filter(p=>p.status==='Submitted').map(p=><option key={p.id} value={p.id}>{p.reference} | {amount(p.amount)} | {p.orderId}</option>)}</select></label><label>Review<select required value={v.status||''} onChange={e=>set('status',e.target.value)}><option value="">Choose decision</option><option>Verified</option><option>Rejected</option></select></label>{field('reviewNote','Review note')}<button type="submit" disabled={busy}>Confirm payment review</button></form>}
 {editor.module==='Shortages'&&roles.some(r=>['Admin','Accounts','Warehouse Manager'].includes(r))&&<form inert={busy} className="v2-editor" onSubmit={e=>{e.preventDefault();void post('shortage',v);}}><h2>Verify a reported shortage</h2><label>Claim<select required value={v.claimId||''} onChange={e=>set('claimId',e.target.value)}><option value="">Select reported shortage</option>{(s.shortages||[]).filter(c=>c.status==='Reported').map(c=><option key={c.id} value={c.id}>{c.id} | {c.quantity} short | {c.reason}</option>)}</select></label><label>Decision<select required value={v.decision||''} onChange={e=>set('decision',e.target.value)}><option value="">Choose decision</option><option>Approved</option><option>Rejected</option></select></label>{field('note','Verification note')}<button type="submit" disabled={busy}>Confirm shortage decision</button></form>}
 {['Sales','Purchases'].includes(editor.module)&&can(editor.module)&&<details><summary>Cancel a pending quantity</summary><form inert={busy} className="v2-editor" onSubmit={e=>{e.preventDefault();void post('cancel',v);}}>{orderSelect(editor.module==='Sales'?'Sales':'Purchase')}<label>Pending line<select value={v.lineId||''} required onChange={e=>set('lineId',e.target.value)}><option value="">Choose line</option>{o?.lines.filter(l=>l.quantity>l.fulfilled+l.cancelled).map(l=><option key={l.id} value={l.id}>{variantLabel(l.variantId)}</option>)}</select></label>{field('quantity','Quantity to cancel','number')}<button disabled={busy}>Cancel pending quantity</button></form></details>}
 </>}
 </section></>} </div></div>
 <nav className="mobile-tab-bar app-dock four-tab-bar v2-dock" style={{'--dock-columns':dock.length} as CSSProperties} aria-label="Primary navigation">{dock.map(m=><button key={m} type="button" disabled={busy} className={editor.module===m?'tab-button active':'tab-button'} aria-current={editor.module===m?'page':undefined} onClick={()=>open(m)}><span className="dock-icon"><SidebarVectorIcon view={icon(m)}/><PendingBadge count={pendingByModule.get(m)||0}/></span><span className="dock-label">{label(m)}</span></button>)}</nav>
 </section>;
}
