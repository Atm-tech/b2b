import {PendingModule,useBusyAction} from '../../app/pending';
import {lazy,Suspense,useEffect,useRef,useState,type ReactNode} from 'react';
import {isSalesTeamManager,type BillQrResult,type AppUser,type AppSnapshot} from '@aapoorti-b2b/domain';
import {productionModule} from './navigation';
import {api,WORKSPACE_DRAFT_KEY} from '../../app/shared';
import {freshEditor,type Editor} from './types';
import {cartKey,cartModules,restoreCarts,saveCart,savedCart,openCart,heldKeys,heldCarts,holdCart,resumeHeld,type CartActions,type CartResume} from './cartStore';
import './stock-v2.css';

type Draft={editors:Record<string,Editor>;warehouse:string};
type OldDraft={forms?:Record<string,unknown>;storage:Record<string,string>;fields?:{label:string;type:string;index:number;value:string;checked:boolean}[]};
const StockV2Workspace=lazy(()=>import('./StockV2Workspace').then(m=>({default:m.StockV2Workspace})));
type Props={onParties?:(rows:AppSnapshot['counterparties'])=>void;onLogout?:()=>void;snapshot?:AppSnapshot;user:AppUser;token:string;busy:boolean;children:ReactNode};
export function VersionWorkspace(props:Props){
 if(props.user.username?.trim().toLowerCase()==='wa.sales')return <>{props.children}</>;
 return <StaffWorkspace key={props.user.id} {...props}/>;
}
function StaffWorkspace({user,token,busy,children,snapshot,onLogout,onParties}:Props){
 const [version,setVersion]=useState<'old'|'new'>('new'),[target,setTarget]=useState<'old'|'new'|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState(''),[epoch,setEpoch]=useState(0),[warehouse,setWarehouse]=useState(''),[editors,setEditors]=useState<Record<string,Editor>>({Overview:freshEditor()}),[module,setModule]=useState('Overview'),[hasDraft,setHasDraft]=useState(false),[newBusy,setNewBusy]=useState(false);
 useBusyAction(newBusy||saving);
 const [sharedView,setSharedView]=useState(false);
 const history=useRef<string[]>([]);
 function goBack(){
  setBillFocus(null);
  if(sharedView){setSharedView(false);return;}
  if(editor.action==='stock-tools'){edit({...editor,action:''});return;}
  setModule(history.current.pop()||'Overview');
 }
 const [recovery,setRecovery]=useState<OldDraft|null>(null);
 const [urgentCount,setUrgentCount]=useState(0);
 const [billRequest,setBillRequest]=useState<BillQrResult|null>(null),[billFocus,setBillFocus]=useState<BillQrResult|null>(null);
 useEffect(()=>{const back=()=>setBillFocus(null);window.addEventListener('bconnect-work-page-back',back);window.addEventListener('bconnect-work-page-home',back);return()=>{window.removeEventListener('bconnect-work-page-back',back);window.removeEventListener('bconnect-work-page-home',back);};},[]);
 useEffect(()=>{const open=()=>{if(version==='new'){setBillFocus(null);setModule('Stock Approvals');setSharedView(false);}};window.addEventListener('bconnect-stock-home-open',open);return()=>window.removeEventListener('bconnect-stock-home-open',open);},[version]);
 useEffect(()=>{const open=(e:Event)=>{setBillRequest((e as CustomEvent<BillQrResult>).detail);};window.addEventListener('bconnect-open-bill',open);return()=>window.removeEventListener('bconnect-open-bill',open);},[]);
 useEffect(()=>{if(!billRequest)return;if(version!==billRequest.workspace){setTarget(billRequest.workspace);return;}if(billRequest.workspace==='new'){if(busy||newBusy||mutations.current){setError('Wait for the current operation before opening this bill.');return;}if(warehouse&&warehouse!==billRequest.warehouseId&&Object.values(editors).some(e=>e.lines.length||Object.keys(e.values).length)){setError('Save or clear the New draft before opening a bill in another warehouse. Your work is still here.');setBillRequest(null);return;}const module=({WarehouseDispatch:([user.role,...user.roles||[]].includes('Admin')?'Receipts':'Dispatch'),Delivery:([user.role,...user.roles||[]].includes('Admin')?'Receipts':'CurrentDelivery')} as Record<string,string>)[billRequest.action?.view||'']||billRequest.action?.view||'Overview';if(module==='Dispatch'&&billRequest.action?.step==='physical'&&editors.Dispatch?.action==='stock-tools'&&editors.Dispatch.lines.length&&editors.Dispatch.values.orderId!==billRequest.target.orderId){setError('Finish or clear the current dispatch draft before opening another bill.');setBillRequest(null);return;}if(module==='Billing'&&editors.Billing&&Object.keys(editors.Billing.values).length&&editors.Billing.values.orderId!==billRequest.target.orderId){setError('Finish or clear the current billing draft before opening another bill.');setBillRequest(null);return;}previousWarehouse.current=billRequest.warehouseId;setWarehouse(billRequest.warehouseId);setModule(module);if(module==='Dispatch'&&billRequest.action?.step==='physical')setEditors(e=>e.Dispatch?.action==='stock-tools'&&e.Dispatch.values.orderId===billRequest.target.orderId?e:{...e,Dispatch:{...freshEditor(),module,action:'stock-tools',values:{orderId:billRequest.target.orderId}}});else if(module==='Dispatch')setEditors(e=>({...e,Dispatch:{...(e.Dispatch||freshEditor()),module,action:''}}));if(module==='Billing')setEditors(e=>e.Billing?.values.orderId===billRequest.target.orderId?e:{...e,[module]:{...freshEditor(),module,values:{orderId:billRequest.target.orderId}}});setSharedView(false);setBillFocus(billRequest);}else setBillFocus(null);setBillRequest(null);},[billRequest,version,busy,newBusy]);
 const darkTheme=user.username?.toLowerCase()==='ana';
 useEffect(()=>{document.body.classList.toggle('ana-session',darkTheme);return()=>document.body.classList.remove('ana-session');},[darkTheme]);
 const oldHost=useRef<HTMLDivElement>(null),mutations=useRef(0),started=useRef(false),previousWarehouse=useRef('');
 const currentVersion=useRef(version);currentVersion.current=version;
 const config={headers:{authorization:`Bearer ${token}`}},draftKey=`${WORKSPACE_DRAFT_KEY}:${user.id}:version-new`,oldKey=`${WORKSPACE_DRAFT_KEY}:${user.id}:version-old`;
 const editor=editors[module]||{...freshEditor(),module};
 useEffect(()=>{if(!isSalesTeamManager(user))return;let live=true;const load=()=>api.get('/stock-v2/request-summary',config).then(r=>{if(live){const row=(r.data.warehouses||[]).find((entry:{warehouseId:string})=>entry.warehouseId===warehouse);setUrgentCount((row?.urgent?.length||0)+(row?.shortages||0));}}).catch(()=>{});void load();const t=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},30000);return()=>{live=false;clearInterval(t);};},[token,user.id,version,warehouse,module]);
 useEffect(()=>{
  if(version!=='new'||!sharedView)return;
  const open=(event:Event)=>{
   const next=productionModule((event as CustomEvent).detail);
   if(!next)return;
   event.preventDefault();setBillFocus(null);setModule(next);setSharedView(false);
  };
  window.addEventListener('bconnect-production-navigation',open);
  return()=>window.removeEventListener('bconnect-production-navigation',open);
 },[version,sharedView]);
 useEffect(()=>{const restored=()=>setEpoch(e=>e+1);window.addEventListener('bconnect-version-restored',restored);return()=>window.removeEventListener('bconnect-version-restored',restored);},[]);
 const cartResumes:CartResume[]=[];
 if(warehouse&&module==='Overview'&&version==='new'){
  for(const name of cartModules){
   if(!editors[name]?.values.catalogDraft)continue;
   const key=cartKey(user.id,warehouse,name);
   const saved=savedCart(key);
   if(!saved||saved.expiresAt<=Date.now())continue;
   cartResumes.push({module:name,items:JSON.parse(saved.values.catalogDraft).cartLines.length,expiresAt:saved.expiresAt,open:()=>{
    const latest=savedCart(key);
    if(!latest||latest.expiresAt<=Date.now())return;
    setEditors(e=>({...e,[name]:openCart({...freshEditor(),module:name,values:latest.values})}));
    history.current=['Overview'];setModule(name);
   }});
  }
 }
 const [cartEpoch,setCartEpoch]=useState(0);
 const [cartMessage,setCartMessage]=useState('');
 const [heldRevision,refreshHeld]=useState(0);
 const cartActions:CartActions={
  held:warehouse&&version==='new'?heldCarts(user.id,warehouse):[],
  active:cartModules.filter(name=>warehouse&&savedCart(cartKey(user.id,warehouse,name))),
  hold(party){
   if(newBusy||saving)return;
   try{
    holdCart(cartKey(user.id,warehouse,module),party);
    setEditors(current=>{const copy={...current};delete copy[module];return copy;});
    setCartEpoch(n=>n+1);
    setCartMessage('');
    window.scrollTo?.(0,0);
   }catch{setError('Unable to hold this cart. Check available browser storage and try again.');}
  },
  resume(cart){
   if(newBusy||saving)return;
   try{
    const next=resumeHeld(user.id,warehouse,cart);
    setEditors(e=>({...e,[cart.module]:next}));
    if(module!==cart.module){history.current=['Overview'];setModule(cart.module);}
    setCartEpoch(n=>n+1);
    setCartMessage('');
   }catch{setError('Unable to resume this cart. Check whether it expired or was opened in another tab.');}
  }
 };
 function recover(w:string,base:Record<string,Editor>){
  try{return restoreCarts(user.id,w,base);}
  catch{setError('Cart storage is unavailable on this device.');return base;}
 }
 function edit(next:Editor){
  if(next.module!==module){
   if(next.module==='Overview')history.current=[];
   else history.current=[...history.current.slice(-19),module];
   setModule(next.module);setEditors(e=>({...e,[module]:editor}));
  }else{
   try{saveCart(user.id,warehouse,next);}
   catch{setError('Cart could not be saved on this device. Keep this page open.');}
   setEditors(e=>({...e,[module]:next}));
  }
 }
 useEffect(()=>{
  if(!warehouse)return;
  let timer:number|undefined;
  const check=()=>{
   window.clearTimeout(timer);
   let delay=Infinity;
   const expiredIds=new Set<string>();
   for(const name of cartModules){
    const key=cartKey(user.id,warehouse,name);
    for(const heldKey of heldKeys(key)){
     const held=savedCart(heldKey);
     if(!held)continue;
     const left=held.expiresAt-Date.now();
     if(left>0){delay=Math.min(delay,left);continue;}
     localStorage.removeItem(heldKey);
     if(name==='Sales'&&held.values.cartId)expiredIds.add(held.values.cartId);
     refreshHeld(n=>n+1);
     setCartMessage('A held '+(name==='Sales'?'SO':'PO')+' cart expired after 60 minutes without changes.');
    }
    const saved=savedCart(key);
    if(!saved)continue;
    const remaining=saved.expiresAt-Date.now();
    if(remaining>0){delay=Math.min(delay,remaining);continue;}
    if(newBusy){delay=1000;continue;}
    localStorage.removeItem(key);
    setEditors(current=>{const copy={...current};delete copy[name];return copy;});
    if(module===name)setCartEpoch(n=>n+1);
    setCartMessage((name==='Sales'?'Sales':'Purchase')+' cart expired after 60 minutes without changes.');
    if(name==='Sales'&&saved.values.cartId)expiredIds.add(saved.values.cartId);
   }
   if(expiredIds.size)void releaseExpiredCarts(expiredIds);
   if(Number.isFinite(delay))timer=window.setTimeout(check,delay);
  };
  async function releaseExpiredCarts(ids:Set<string>){
   for(const cartId of ids){
   const path='/stock-v2/'+encodeURIComponent(warehouse);
   try{
    const {data}=await api.get(path,config);
    if(data.state.stockRequests?.some((r:{cartId:string;createdBy:number;status:string})=>r.cartId===cartId&&r.createdBy===user.id&&['Pending','Approved'].includes(r.status)))
     await api.post(path+'/stock-request-cancel',{revision:data.revision,payload:{cartId}},config);
   }catch{setError('Cart expired. Could not verify release of its SM request. Check Stock Approvals.');}
   }
  }
  function syncCart(event:StorageEvent){
   if(cartModules.some(name=>event.key?.startsWith(cartKey(user.id,warehouse,name)+':held:'))){refreshHeld(n=>n+1);return;}
   const name=cartModules.find(n=>event.key===cartKey(user.id,warehouse,n));
   if(!name||newBusy)return;
   const latest=savedCart(cartKey(user.id,warehouse,name));
   setEditors(current=>{
    const copy={...current};
    if(latest&&latest.expiresAt>Date.now())copy[name]={...freshEditor(),module:name,values:latest.values};
    else delete copy[name];
    return copy;
   });
   if(module===name)setCartEpoch(n=>n+1);
  }
  check();
  window.addEventListener('storage',syncCart);
  window.addEventListener('focus',check);
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',check);
  return ()=>{window.clearTimeout(timer);window.removeEventListener('storage',syncCart);window.removeEventListener('focus',check);window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',check);};
 },[warehouse,user.id,token,editors.Sales,editors.Purchases,module,newBusy,heldRevision,cartEpoch]);

 useEffect(()=>{let live=true;api.get('/stock-v2/draft/new/workspace',config).then(r=>{if(live&&r.data&&!started.current){localStorage.setItem(draftKey,JSON.stringify(r.data.draft));setHasDraft(true);}}).catch(()=>{});setHasDraft(Boolean(localStorage.getItem(draftKey)));return()=>{live=false;};},[user.id,token]);
 useEffect(()=>{const req=api.interceptors.request.use(c=>{if(!['get','head','options'].includes((c.method||'get').toLowerCase())){mutations.current++;(c as any).__versionMutation=true;}return c;});const finish=(r:any)=>{if((r.config as {__versionMutation?:boolean})?.__versionMutation)mutations.current=Math.max(0,mutations.current-1);};const res=api.interceptors.response.use(r=>{finish(r);if(currentVersion.current==='old'&&(r.config as {__versionMutation?:boolean})?.__versionMutation&&/^\/(?:sales-orders|purchase-orders|receipt-checks|payments|delivery-tasks|products|counterparties|notes|users|warehouses|sales-returns|purchase-returns)(?:\/|$)/.test(r.config.url||'')){localStorage.removeItem(oldKey);void api.delete('/stock-v2/draft/old/workspace',config).catch(()=>{});}return r;},e=>{finish(e);return Promise.reject(e);});return()=>{api.interceptors.request.eject(req);api.interceptors.response.eject(res);};},[user.id,token]);
 useEffect(()=>{document.body.classList.toggle('bconnect-new-version',version==='new');if(version==='new'){const classes=['wa-viewport-locked','so-viewport-locked'].filter(c=>document.documentElement.classList.contains(c));document.documentElement.classList.remove(...classes);document.body.classList.remove(...classes);return()=>{document.documentElement.classList.add(...classes);document.body.classList.add(...classes);document.body.classList.remove('bconnect-new-version');};}return()=>document.body.classList.remove('bconnect-new-version');},[version]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(version==='new'&&Object.values(editors).some(e=>e.lines.length||Object.keys(e.values).length)){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[version,editors]);
 useEffect(()=>{if(!target)return;const previous=document.activeElement as HTMLElement|null;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!saving){setBillRequest(null);setTarget(null);e.preventDefault();}if(e.key==='Tab'){const buttons=Array.from(document.querySelectorAll<HTMLButtonElement>('.version-dialog button:not(:disabled)'));const first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){last?.focus();e.preventDefault();}else if(!e.shiftKey&&document.activeElement===last){first?.focus();e.preventDefault();}}};document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);previous?.focus();};},[target,saving]);
 async function pauseOld(){const detail:{tasks:Promise<unknown>[];paused:boolean}={tasks:[],paused:true};window.dispatchEvent(new CustomEvent('bconnect-version-pause',{detail}));await Promise.all(detail.tasks);}
 async function switchTo(save:boolean){if(!target||saving)return;if(busy||newBusy||mutations.current){setError('An operation is still posting. Wait for it to finish before switching.');return;}setSaving(true);setError('');try{
  if(version==='old'){
   if(save&&Array.from(document.querySelectorAll<HTMLInputElement>('.app-shell input[type=file],.cart-overlay input[type=file]')).some(n=>n.files?.length))throw Error('Upload the selected attachment before saving a draft, or stay here.');
   if(save){const draft:OldDraft={storage:{}};window.dispatchEvent(new CustomEvent('bconnect-version-save',{detail:draft}));for(const key of Object.keys(localStorage)){if(key.startsWith(`${WORKSPACE_DRAFT_KEY}:${user.id}:`)&&!key.includes(':version-')&&!key.endsWith(':hold'))draft.storage[key]=localStorage.getItem(key)!;}localStorage.setItem(oldKey,JSON.stringify(draft));await api.put('/stock-v2/draft/old/workspace',draft,config);}
   await pauseOld();
   if(!save){await api.delete('/stock-v2/draft/old/workspace',config);window.dispatchEvent(new Event('bconnect-version-discard'));for(const key of Object.keys(localStorage)){if(key.startsWith(`${WORKSPACE_DRAFT_KEY}:${user.id}:`)&&!key.includes(':version-'))localStorage.removeItem(key);}localStorage.removeItem(oldKey);setEpoch(e=>e+1);}
  }else{
   if(save&&Array.from(document.querySelectorAll<HTMLInputElement>('.v2-shared-pages input[type=file]')).some(n=>n.files?.length))throw Error('Upload the selected attachment before saving a draft, or discard it explicitly.');
   if(save){const draft:Draft={editors,warehouse};localStorage.setItem(draftKey,JSON.stringify(draft));await api.put('/stock-v2/draft/new/workspace',draft,config);setHasDraft(true);}
   else{for(const cartId of new Set(Object.values(editors).map(e=>e.values.cartId).filter(Boolean))){if(!warehouse)continue;const {data}=await api.get(`/stock-v2/${encodeURIComponent(warehouse)}`,config);if(data.state.stockRequests?.some((r:{cartId:string;status:string;createdBy:number})=>r.cartId===cartId&&r.createdBy===user.id&&['Pending','Approved'].includes(r.status)))await api.post(`/stock-v2/${encodeURIComponent(warehouse)}/stock-request-cancel`,{revision:data.revision,payload:{cartId}},config);}await api.delete('/stock-v2/draft/new/workspace',config);localStorage.removeItem(draftKey);for(const name of cartModules)localStorage.removeItem(cartKey(user.id,warehouse,name));setHasDraft(false);}
   setEditors({Overview:freshEditor()});setModule('Overview');
  }
  if(target==='new'){started.current=true;setEditors(recover(warehouse,{Overview:freshEditor()}));setModule('Overview');}
  else window.dispatchEvent(new CustomEvent('bconnect-version-pause',{detail:{paused:false,tasks:[]}}));
  history.current=[];setRecovery(null);setSharedView(false);setVersion(target);setTarget(null);
 }catch(e:any){setError(e.response?.data?.message||e.message||'Draft could not be saved. You are still in the same version.');if(version==='old')window.dispatchEvent(new CustomEvent('bconnect-version-pause',{detail:{paused:false,tasks:[]}}));}finally{setSaving(false);}}
 function resume(){try{const raw=localStorage.getItem(draftKey);if(!raw)return;const draft=JSON.parse(raw) as Draft;if(!draft.editors||!draft.warehouse)throw Error('Saved draft is incomplete.');setWarehouse(draft.warehouse);setEditors(recover(draft.warehouse,draft.editors));setCartEpoch(n=>n+1);setModule(Object.keys(draft.editors)[0]||'Overview');setHasDraft(false);}catch(e:any){setError(e.message);}}
 function changeWarehouse(next:string){if(previousWarehouse.current&&next!==warehouse&&Object.values(editors).some(e=>e.lines.length||Object.keys(e.values).length)){setError('Save or clear the New draft before changing warehouse. Your work is still here.');return;}previousWarehouse.current=next;setEditors(recover(next,editors));setWarehouse(next);}
 const backControl=version==='new'&&(module!=='Overview'||sharedView)&&<button className="production-back" type="button" disabled={newBusy||saving||busy} onClick={goBack}>&larr; Back</button>;
 const workspaceControls=<><strong>Workspace</strong><button type="button" aria-pressed={version==='old'} disabled={saving} onClick={()=>{if(version!=='old'){setError('');setTarget('old');}}}>Old · legacy</button><button type="button" aria-pressed={version==='new'} disabled={saving} onClick={()=>{if(version!=='new'){setError('');setTarget('new');}}}>New · production</button><span>{user.fullName}</span>{onLogout&&version==='new'&&<button type="button" disabled={saving||busy||newBusy} onClick={()=>{if(!Object.values(editors).some(e=>e.lines.length||Object.keys(e.values).length)||window.confirm('Sign out and leave unsaved work?'))onLogout();}}>Sign out</button>}{version==='old'&&localStorage.getItem(oldKey)&&<button type="button" onClick={()=>{try{setRecovery(JSON.parse(localStorage.getItem(oldKey)||'null'));}catch{setError('Saved draft could not be read.');}}}>Saved draft details</button>}</>;
 const initials=user.fullName.trim().split(/\s+/).slice(0,2).map((part,_,parts)=>part.slice(0,parts.length===1?2:1)).join('').toUpperCase();
 const accountControl=<details className="production-account">
  <summary aria-label="Account and workspace" title={user.fullName}>{initials||'Me'}</summary>
  <div className="production-account-panel">{workspaceControls}</div>
 </details>;
 return <div className={darkTheme?'ana-theme':undefined}>{(version==='old'||sharedView)&&<div className="version-bar">{backControl}{workspaceControls}</div>}
 {version==='old'&&recovery&&<section className="stock-v2"><h2>Saved Old draft fields</h2><p>Main forms and catalog drafts restore through their normal draft controls. Other fields are retained below for recovery after a reload. Your open Old workspace stays in place when switching versions.</p><div className="v2-table"><table><thead><tr><th>Field</th><th>Saved value</th></tr></thead><tbody>{recovery.fields?.map((f,i)=><tr key={i}><td>{f.label||`Field ${i+1}`}</td><td>{['checkbox','radio'].includes(f.type)?String(f.checked):f.value}</td></tr>)}</tbody></table></div><button type="button" onClick={()=>setRecovery(null)}>Close saved draft details</button></section>}
 <div ref={oldHost} hidden={version!=='old'&&!sharedView} inert={version!=='old'&&!sharedView} key={epoch}>{children}</div>
 {version==='new'&&sharedView&&<div className="version-bar"><span>Shared workspace</span><button type="button" onClick={()=>setSharedView(false)}>Back to New workspace</button></div>}
 {version==='new'&&!sharedView&&<>{hasDraft&&<div className="version-bar production-draft"><span>A saved New draft is available. This workspace started fresh.</span><button type="button" onClick={resume}>Resume saved draft</button></div>}{urgentCount>0&&module!=='Stock Approvals'&&<div className="production-urgent" role="status"><button type="button" disabled={newBusy||busy} onClick={()=>edit({...editor,module:'Stock Approvals',action:''})}>Stock &amp; short supply approvals ({urgentCount}) &rarr;</button></div>}{cartMessage&&<div role="status" className="version-bar production-draft">{cartMessage}<button type="button" onClick={()=>setCartMessage('')}>Dismiss</button></div>}{error&&!target&&<p className="v2-error" role="alert">{error}</p>}<Suspense fallback={<p role="status"><PendingModule/>Opening New version…</p>}><StockV2Workspace cartActions={cartActions} cartResumes={cartResumes} key={cartEpoch} backControl={backControl} accountControl={accountControl} billFocus={billFocus||undefined} onClearBillFocus={()=>setBillFocus(null)} onSharedOpen={view=>{window.dispatchEvent(new CustomEvent('bconnect-open-shared-view',{detail:view}));setSharedView(true);}} sharedSnapshot={snapshot} onParties={onParties} user={user} token={token} editor={editor} setEditor={edit} warehouse={warehouse} setWarehouse={changeWarehouse} busyChanged={setNewBusy}/></Suspense></>}
 {target&&<div className="version-dialog-backdrop"><div className="version-dialog" role="dialog" aria-modal="true" aria-labelledby="version-dialog-title"><h2 id="version-dialog-title">Switch to {target==='new'?'New':'Old'} version?</h2><p>Save unfinished work as a draft, or discard it before switching. Posted records are kept. The New workspace opens fresh; saved drafts can be resumed explicitly.</p>{error&&<p role="alert" className="v2-error">{error}</p>}<button autoFocus type="button" disabled={saving} onClick={()=>void switchTo(true)}>{saving?'Please wait…':'Save as draft and switch'}</button><button type="button" disabled={saving} onClick={()=>void switchTo(false)}>Discard unfinished work and switch</button><button type="button" disabled={saving} onClick={()=>{setBillRequest(null);setTarget(null);setError('');}}>Stay here</button></div></div>}
 </div>;
}
