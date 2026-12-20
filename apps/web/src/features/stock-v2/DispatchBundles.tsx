import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {AppSnapshot,AppUser} from '@aapoorti-b2b/domain';
import {parseOrderQrValue,QrScanOverlay} from '../../app/shared';
import {PickingGame} from '../operations/PickingGame';
import type {Order,State} from './types';

type Props={
 state:State; snapshot:AppSnapshot; warehouse:string; user:AppUser; focus?:string;
 mutate:(action:string,payload:unknown)=>Promise<{state:State}>;
 claim:(id:string)=>Promise<string>;
};
const remaining=(l:Order['lines'][number])=>l.quantity-l.cancelled-l.fulfilled;
const label=(o:Order)=>o.orderNumber||o.id;
const short=(id:string)=>'Bundle '+id.replace(/^DCO2-/,'').slice(0,8).toUpperCase();

export function DispatchBundles({state,snapshot,warehouse,user,focus,mutate,claim}:Props){
 const canPick=[user.role,...user.roles].some(r=>['Warehouse Manager','Admin'].includes(r));
 const key='dispatch-picks:'+warehouse+':'+user.id;
 const [selected,select]=useState<string[]>(()=>{try{return JSON.parse(window.sessionStorage.getItem(key)||'[]')}catch{return []}});
 const [tab,setTab]=useState<'pick'|'bundle'|'tag'>(canPick?'pick':'bundle');
 const [search,setSearch]=useState(''),[notice,notify]=useState(''),[busy,setBusy]=useState(false);
 const [scanning,scan]=useState(false),[opened,open]=useState(''),[highlight,show]=useState('');
 const [agents,setAgents]=useState<Record<string,string>>({}),[confirm,setConfirm]=useState('');
 const handled=useRef('');
 const sales=state.orders.filter(o=>o.side==='Sales');
 const lines=new Map(sales.flatMap(o=>o.lines.map(l=>[l.id,o] as const)));
 const picks=state.dockets||[];
 const picked=new Set(picks.filter(d=>d.status==='Ready'&&!d.consignmentId).map(d=>lines.get(d.salesOrderId)?.id));
 const bundled=new Map(picks.filter(d=>d.consignmentId).map(d=>[lines.get(d.salesOrderId)?.id,d.consignmentId!]));
 const pending=sales.filter(o=>o.lines.some(l=>remaining(l)>0)&&!bundled.has(o.id));
 const ready=pending.filter(o=>picked.has(o.id)),waiting=pending.filter(o=>!picked.has(o.id));
 const draft=selected.flatMap(id=>ready.filter(o=>o.id===id));
 const staff=snapshot.users.filter(u=>u.active&&[u.role,...u.roles].includes('Collection Agent')&&[u.role,...u.roles].some(r=>r==='Out Delivery'||r==='Delivery'));
 const active=(state.consignments||[]).filter(b=>['Ready','Pending Pickup'].includes(b.status)&&!state.deliveryTasks?.some(t=>t.consignmentId===b.id&&['Handed Over','Delivered'].includes(t.status))).reverse();
 const current=waiting.find(o=>o.id===opened);
 const options=tab==='pick'?waiting:ready;
 const matches=options.filter(o=>[label(o),o.id,o.party].some(s=>s.toLowerCase().includes(search.trim().toLowerCase())));
 useEffect(()=>{try{window.sessionStorage.setItem(key,JSON.stringify(selected))}catch{/* Keep the in-memory selection when storage is unavailable. */}},[selected,key]);
 useEffect(()=>{if(focus&&handled.current!==focus){handled.current=focus;choose(focus)}},[focus]);
 useEffect(()=>{const start=()=>scan(true);window.addEventListener('scan-dispatch-so',start);return()=>window.removeEventListener('scan-dispatch-so',start)},[]);
 function choose(value:string){
  const qr=/^(https?:|AAPOORTI[|]|PO|SO:)/i.test(value.trim())?parseOrderQrValue(value):null;
  const ref=(qr?.orderId||value).trim().toUpperCase();
  const found=sales.filter(o=>[o.id,label(o),...o.lines.map(l=>l.id)].some(x=>x.toUpperCase()===ref)||/^(SO-?)?[0-9]+$/.test(ref)&&Number(label(o).split('-')[1])===Number(ref.replace(/^SO-?/,'')));
  if(qr?.side==='Purchase'||found.length!==1){notify('Enter a valid SO number or scan a sales bill from this warehouse.');return}
  const o=found[0],bundle=bundled.get(o.id);
  setSearch('');
  if(bundle){show(bundle);setTab('tag');notify(label(o)+' is already in '+short(bundle)+'.');return}
  if(!pending.includes(o)){notify('This SO is closed or cancelled.');return}
  if(!picked.has(o.id)){
   if(!canPick){notify('Warehouse picking is pending.');return}
   setTab('pick');void run(async()=>{
    if(!state.workClaims?.some(c=>c.actorId===user.id&&c.orderId===o.id))await claim(o.id);
    open(o.id);notify('Complete picking for '+label(o))
   });return
  }
  setTab('bundle');
  if(selected.includes(o.id)){notify(label(o)+' is already selected.');return}
  select(prev=>prev.includes(o.id)?prev:[...prev,o.id]);notify(label(o)+' added. Scan or select the next SO.');
 }
 async function run(fn:()=>Promise<void>){
  if(busy)return;setBusy(true);notify('');
  try{await fn()}catch(e:any){notify(e.response?.data?.message||e.message||'Refresh and try again.')}finally{setBusy(false)}
 }
 async function finish(o:Order){
  const workClaimId=state.workClaims?.find(c=>c.orderId===o.id&&c.actorId===user.id)?.id||await claim(o.id);
  if(o.details?.deliveryMode==='Self Collection'){
   await mutate('dispatch',{orderId:o.id,workClaimId,reference:'SELF-'+crypto.randomUUID(),lines:o.lines.filter(l=>remaining(l)>0).map(l=>({lineId:l.id,quantity:remaining(l)}))});
   notify(label(o)+' handed to customer.');
  }else{
   await mutate('docket-create',{orderIds:[o.id],warehouseId:warehouse,workClaims:{[o.id]:workClaimId}});
   notify(label(o)+' picked. Select the next SO or open Bundle.');
  }
  open('');
 }
 async function create(){
  const docketIds=draft.flatMap(o=>picks.filter(d=>d.status==='Ready'&&!d.consignmentId&&o.lines.some(l=>l.id===d.salesOrderId)).map(d=>d.id));
  const result=await mutate('consignment',{warehouseId:warehouse,docketIds});
  select([]);show(result.state.consignments!.at(-1)!.id);setTab('tag');notify('Bundle created. Select a Wishmaster.');
 }
 return <section className="panel stack-list" aria-label="Dispatch">
  <div className="payment-card-actions">{canPick&&<button className={tab==='pick'?'primary-button':'ghost-button'} onClick={()=>{setTab('pick');open('');setSearch('');notify('')}}>Pick SO ({waiting.length})</button>}
   <button className={tab==='bundle'?'primary-button':'ghost-button'} onClick={()=>{setTab('bundle');setSearch('');notify('')}}>Bundle ({ready.length})</button>
   <button className={tab==='tag'?'primary-button':'ghost-button'} onClick={()=>{setTab('tag');notify('')}}>Tag &amp; hand over ({active.length})</button>
  </div>
  <form className="payment-card-actions" onSubmit={e=>{e.preventDefault();if(search.trim())choose(search)}}>
   <input style={{flex:'1 1 180px',minWidth:0}} aria-label="SO number" placeholder="SO number or bill QR link" value={search} onChange={e=>setSearch(e.target.value)}/>
   <button className="ghost-button" disabled={!search.trim()||busy}>Find SO</button>
   <button className="primary-button" type="button" disabled={busy} onClick={()=>scan(true)}>Scan bill QR</button>
  </form>
  {scanning&&createPortal(<div className="bill-scanner-portal"><QrScanOverlay onClose={()=>scan(false)} onScan={t=>{scan(false);if(t.side==='Sales')choose(t.orderId);else notify('Scan a sales bill, not a PO.')}}/></div>,document.body)}
  {notice&&<p role="status">{notice}</p>}
  {tab==='bundle'&&<article className="list-card stack-list">
   <strong>New bundle &middot; {draft.length} SOs</strong>
   {draft.map(o=><div key={o.id} className="payment-card-actions"><span>{label(o)} / {o.party}</span><button className="ghost-button" onClick={()=>select(selected.filter(id=>id!==o.id))}>Remove</button></div>)}
   <button className="primary-button" disabled={busy||!draft.length} onClick={()=>run(create)}>Create bundle</button>
  </article>}
  {tab==='pick'&&current?<article className="list-card" key={current.id}>
   <button className="ghost-button" disabled={busy} onClick={()=>run(async()=>{
    const workClaimId=state.workClaims?.find(c=>c.orderId===current.id&&c.actorId===user.id)?.id;
    if(workClaimId)await mutate('work-release',{orderId:current.id,workClaimId});
    open('');
   })}>Back to SOs</button>
   <h3>{label(current)} / {current.party}</h3>
   <PickingGame orderId={current.id} customer={current.party} user={user} enabled={!current.lines.some(l=>l.fulfilled>0)}>{done=><>
    {current.lines.filter(l=>remaining(l)>0).map(l=><p key={l.id}>{state.variants.find(v=>v.id===l.variantId)?.name} x {remaining(l)}</p>)}
    <button disabled={!done||busy} className="primary-button" onClick={()=>run(()=>finish(current))}>{current.details?.deliveryMode==='Self Collection'?'Confirm customer handover':'Finish picking'}</button>
   </>}</PickingGame>
  </article>:tab!=='tag'?<>
   <h3>{tab==='pick'?'Select SO':'Picked SOs'}</h3>
   {!matches.length&&<p>No matching SOs.</p>}
   {matches.map(o=><button key={o.id} className="list-card payment-card-actions" disabled={busy||tab==='bundle'&&selected.includes(o.id)} onClick={()=>choose(o.id)}>
    <strong>{label(o)}</strong><span>{o.party}</span><span>{o.details?.deliveryMode==='Self Collection'?'Self collection':tab==='pick'?'Pick SO':selected.includes(o.id)?'Added':'+ Add'}</span>
   </button>)}
  </>:<>
   {!active.length&&<p>No bundles waiting for assignment or handover.</p>}
   {active.sort((a,b)=>Number(b.id===highlight)-Number(a.id===highlight)).map(b=>{
    const orders=sales.filter(o=>bundled.get(o.id)===b.id);
    const task=state.deliveryTasks?.find(t=>t.consignmentId===b.id);
    const agent=agents[b.id]||'';
    return <article className="list-card stack-list" key={b.id}>
     <strong>{short(b.id)} &middot; {orders.length} SOs</strong>
     {orders.map(o=><span key={o.id}>{label(o)} / {o.party}</span>)}
     {!task?<><label>Wishmaster (Delivery + Collection)<select value={agent} onChange={e=>setAgents({...agents,[b.id]:e.target.value})}>
      <option value="">Select Wishmaster</option>{staff.map(u=><option key={u.id} value={u.username}>{u.fullName||u.username} ({u.username})</option>)}
     </select></label>
     <button className="primary-button" disabled={busy||!agent} onClick={()=>run(async()=>{
      const customers=Object.fromEntries(orders.map(o=>{const p=snapshot.counterparties.find(c=>c.id===o.details?.partyId);return [o.id,{address:p?.deliveryAddress||p?.address,latitude:p?.latitude,longitude:p?.longitude}]}));
      await mutate('bundle-tag',{consignmentId:b.id,assignedTo:agent,customers});notify('Assigned to '+agent+'.');
     })}>Tag Wishmaster</button></>:<>
      <strong>Assigned to {task.assignedTo}</strong>
      {canPick&&<><label><input type="checkbox" checked={confirm===b.id+task.assignedTo} onChange={e=>setConfirm(e.target.checked?b.id+task.assignedTo:'')}/> I am handing all {orders.length} SOs to {task.assignedTo}. This will deduct the picked stock.</label>
      <button className="primary-button" disabled={busy||confirm!==b.id+task.assignedTo} onClick={()=>run(async()=>{
       await mutate('bundle-handover',{consignmentId:b.id,assignedTo:task.assignedTo});setConfirm('');notify(short(b.id)+' handed to '+task.assignedTo+'.');
      })}>Confirm handover</button></>}
     </>}
    </article>
   })}
  </>}
 </section>
}
