import {PaginatedList} from '../../components/PaginatedList';
import {PickRegister,ReportPick} from './PickRegister';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {AppSnapshot,AppUser} from '@aapoorti-b2b/domain';
import {parseOrderQrValue,QrScanOverlay} from '../../app/shared';
import {PickingGame} from '../operations/PickingGame';
import type {Order,State} from './types';

type Props={
 state:State; snapshot:AppSnapshot; warehouse:string; user:AppUser; focus?:string;
 mutate:(action:string,payload:unknown)=>Promise<{state:State}>;
 refresh:()=>Promise<void>;
 claim:(id:string)=>Promise<string>;
};
const remaining=(l:Order['lines'][number])=>l.quantity-l.cancelled-l.fulfilled;
const label=(o:Order)=>o.orderNumber||o.id;
const short=(id:string)=>'Bundle '+id.replace(/^DCO2-/,'').slice(0,8).toUpperCase();

export function DispatchBundles({state,snapshot,warehouse,user,focus,mutate,claim,refresh}:Props){
 const canPick=[user.role,...user.roles].some(r=>['Warehouse Manager','Admin'].includes(r));
 const key='dispatch-picks:'+warehouse+':'+user.id;
 const [selected,select]=useState<string[]>(()=>{try{return JSON.parse(window.sessionStorage.getItem(key)||'[]')}catch{return []}});
 const [tab,setTab]=useState<'pick'|'tag'>(canPick?'pick':'tag');
 const [search,setSearch]=useState(''),[notice,notify]=useState(''),[busy,setBusy]=useState(false);
 const [scanning,scan]=useState(false),[opened,open]=useState(''),[highlight,show]=useState('');
 const [agents,setAgents]=useState<Record<string,string>>({}),[confirm,setConfirm]=useState('');
 const [target,setTarget]=useState('');
 const handled=useRef('');
 const sales=state.orders.filter(o=>o.side==='Sales');
 const lines=new Map(sales.flatMap(o=>o.lines.map(l=>[l.id,o] as const)));
 const picks=state.dockets||[];
 const picked=new Set(picks.filter(d=>d.status==='Ready'&&!d.consignmentId).map(d=>lines.get(d.salesOrderId)?.id));
 const bundled=new Map(picks.filter(d=>d.consignmentId).map(d=>[lines.get(d.salesOrderId)?.id,d.consignmentId!]));
 const pending=sales.filter(o=>o.lines.some(l=>remaining(l)>0)&&!bundled.has(o.id));
 const ready=pending.filter(o=>picked.has(o.id)),waiting=pending.filter(o=>!picked.has(o.id));
 const readyById=new Map(ready.map(o=>[o.id,o]));
 const draft=selected.flatMap(id=>readyById.get(id)??[]);
 const staff=snapshot.users.filter(u=>u.active&&[u.role,...u.roles].includes('Collection Agent')&&[u.role,...u.roles].some(r=>r==='Out Delivery'||r==='Delivery'));
 const active=(state.consignments||[]).filter(b=>['Ready','Pending Pickup'].includes(b.status)&&!state.deliveryTasks?.some(t=>t.consignmentId===b.id&&['Handed Over','Delivered'].includes(t.status))).reverse();
 const editable=active.filter(b=>b.status==='Ready'||state.deliveryTasks?.some(t=>t.consignmentId===b.id&&t.status==='Planned'));
 const targetAvailable=!target||editable.some(b=>b.id===target);
 const current=waiting.find(o=>o.id===opened);
 const options=tab==='pick'?waiting:ready;
 const [pages,setPages]=useState({pick:1,tag:1});
 const desk=useRef<HTMLElement>(null);
 const tabs=useRef<HTMLDivElement>(null);
 const list=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const host=desk.current,bar=tabs.current;
  if(!host||!bar)return;
  const header=host.closest('.stock-v2')?.querySelector('.production-header');
  const measure=()=>{
   host.style.setProperty('--dispatch-offset',(header?.getBoundingClientRect().height||0)+'px');
   host.style.setProperty('--dispatch-tabs-height',bar.getBoundingClientRect().height+'px');
  };
  measure();
  if(typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(measure);
  if(header)observer.observe(header);
  observer.observe(bar);
  return ()=>observer.disconnect();
 },[]);
 const term=search.trim().toLowerCase();
 const matches=options.filter(o=>[label(o),o.id,o.party].some(s=>s.toLowerCase().includes(term))||
  (/^(so-?)?[0-9]+$/.test(term)&&Number(label(o).split('-')[1])===Number(term.replace(/^so-?/,''))));
 const size=10;
 const count=Math.max(1,Math.ceil(matches.length/size));
 const page=Math.min(pages[tab],count);
 const start=(page-1)*size;
 const pageSOs=matches.slice(start,start+size);
 const pageIds=new Set(pageSOs.map(o=>o.id));
 const selectedHere=pageSOs.filter(o=>selected.includes(o.id)).length;
 function togglePage(checked:boolean){
  notify('');
  select(prev=>checked?[...new Set([...prev,...pageIds])]:prev.filter(id=>!pageIds.has(id)));
 }
 function goTo(next:number){
  setPages(prev=>({...prev,[tab]:next}));
  list.current?.scrollIntoView?.({block:'start'});
 }
 function pager(position:string){
  if(count===1)return null;
  return <nav className="dispatch-pages" aria-label={position+' order pages'}>
   <button type="button" aria-label="First page" disabled={page===1} onClick={()=>goTo(1)}>&laquo;</button>
   <button type="button" aria-label="Previous page" disabled={page===1} onClick={()=>goTo(page-1)}>&lsaquo;</button>
   <label><select aria-label="Page" value={page} onChange={e=>goTo(Number(e.target.value))}>
    {Array.from({length:count},(_,i)=><option value={i+1} key={i}>{i+1}</option>)}
   </select> / {count}</label>
   <button type="button" aria-label="Next page" disabled={page===count} onClick={()=>goTo(page+1)}>&rsaquo;</button>
   <button type="button" aria-label="Last page" disabled={page===count} onClick={()=>goTo(count)}>&raquo;</button>
  </nav>
 }
 const focused=useRef<HTMLElement>(null);
 useEffect(()=>{if(highlight&&tab==='tag')focused.current?.scrollIntoView?.({block:'nearest'})},[highlight,tab]);
 function switchTo(next:'pick'|'tag'){
  setTarget('');setTab(next);setSearch('');notify('');show('');desk.current?.scrollIntoView?.({block:'start'});
 }
 function toggle(o:Order){
  if(tab==='pick'){choose(o.id);return}
  notify('');select(prev=>prev.includes(o.id)?prev.filter(id=>id!==o.id):[...prev,o.id]);
 }
 const pieces=(o:Order)=>o.lines.reduce((sum,l)=>sum+Math.max(0,remaining(l)),0);
 const pendingBundles=active.sort((a,b)=>Number(b.id===highlight)-Number(a.id===highlight));

 useEffect(()=>{try{window.sessionStorage.setItem(key,JSON.stringify(selected))}catch{/* Keep the in-memory selection when storage is unavailable. */}},[selected,key]);
 useEffect(()=>{if(focus&&handled.current!==focus){handled.current=focus;choose(focus)}},[focus]);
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
  setTab('tag');show('');
  setPages(prev=>({...prev,tag:1+Math.floor(ready.indexOf(o)/size)}));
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
   notify(label(o)+' picked. Pick another SO or switch to Tag.');
  }
  open('');
 }
 function customersFor(orders:Order[]){
  return Object.fromEntries(orders.map(o=>{
   const p=snapshot.counterparties.find(c=>c.id===o.details?.partyId);
   return [o.id,{address:p?.deliveryAddress||p?.address,latitude:p?.latitude,longitude:p?.longitude}];
  }));
 }
 async function create(){
  const docketIds=draft.flatMap(o=>picks.filter(d=>d.status==='Ready'&&!d.consignmentId&&o.lines.some(l=>l.id===d.salesOrderId)).map(d=>d.id));
  if(target){
   if(!targetAvailable)throw Error('This bundle is no longer available. Choose another bundle.');
   await mutate('bundle-add',{warehouseId:warehouse,consignmentId:target,docketIds,customers:customersFor(draft)});
   select([]);setSearch('');show(target);setTarget('');setConfirm('');
   notify('Added '+draft.length+(draft.length===1?' SO':' SOs')+' to '+short(target)+'.');
   return;
  }
  const result=await mutate('consignment',{warehouseId:warehouse,docketIds});
  select([]);setSearch('');show(result.state.consignments!.at(-1)!.id);setTab('tag');notify('Bundle created. Select a Wishmaster.');
 }
 return <section ref={desk} className="dispatch-desk" aria-label="Dispatch">
  {canPick&&<PickRegister key={warehouse} state={state} warehouse={warehouse} userId={user.id} review={body=>mutate('pick-review',body)}/>}
  <div ref={tabs} className="dispatch-tabs" role="group" aria-label="Dispatch steps">
   {canPick&&<button type="button" aria-pressed={tab==='pick'} disabled={busy} onClick={()=>switchTo('pick')}>Picking <span>{waiting.length}</span></button>}
   <button type="button" aria-pressed={tab==='tag'} disabled={busy} onClick={()=>switchTo('tag')}>Tag <span>{ready.length+active.length}</span></button>
  </div>
  {!(tab==='pick'&&current)&&<form className="dispatch-find" onSubmit={e=>{e.preventDefault();if(search.trim()&&!busy)choose(search)}}>
   <input type="search" aria-label="SO number" placeholder="SO number or shop" value={search} onChange={e=>{setSearch(e.target.value);setPages(prev=>({...prev,[tab]:1}));notify('')}}/>
   <button className="dispatch-main" type="button" disabled={busy} onClick={()=>scan(true)}>
    <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 7V2h5m6 0h5v5m0 6v5h-5m-6 0H2v-5M1 10h18"/></svg>
    Scan QR
   </button>
  </form>}
  {scanning&&createPortal(<div className="bill-scanner-portal"><QrScanOverlay onClose={()=>scan(false)} onScan={t=>{scan(false);if(t.side==='Sales')choose(t.orderId);else notify('Scan a sales bill, not a PO.')}}/></div>,document.body)}
  {notice&&<p role="status">{notice}</p>}
  {tab==='pick'&&current?<article className="list-card" key={current.id}>
   <button className="ghost-button" disabled={busy} onClick={()=>run(async()=>{
    const workClaimId=state.workClaims?.find(c=>c.orderId===current.id&&c.actorId===user.id)?.id;
    if(workClaimId)await mutate('work-release',{orderId:current.id,workClaimId});
    open('');
   })}>Back to SOs</button>
   <h3>{label(current)} / {current.party}</h3>
   {state.pickIssues?.some(r=>r.orderId===current.id&&r.status==='Pending')?<p role="status">Picking paused. Keep affected units separate until a second manager reviews the report in the register above.</p>:
   <PickingGame onDocket={()=>{
     open('');
     notify(label(current)+' picked. Ready in Tag.');
     void refresh().catch(()=>notify('Docket saved. Refresh to see it under Tag.'));
    }} key={current.id+':'+state.pickIssues?.filter(r=>r.orderId===current.id).map(r=>r.status).join()} report={(line,pickVersion)=><ReportPick key={line.id} limit={line.quantity} available={state.stock.find(v=>v.variantId===line.sku)?.available||0} send={body=>mutate('pick-report',{...body,pickVersion,orderId:current.id,lineId:line.id,workClaimId:state.workClaims?.find(c=>c.orderId===current.id&&c.actorId===user.id)?.id})}/>} orderId={current.id} orderLabel={label(current)} customer={current.party} user={user} enabled={!current.lines.some(l=>l.fulfilled>0)}>{done=><>
    {current.lines.filter(l=>remaining(l)>0).map(l=><p key={l.id}>{state.variants.find(v=>v.id===l.variantId)?.name} x {remaining(l)}</p>)}
    <button disabled={!done||busy} className="primary-button" onClick={()=>run(()=>finish(current))}>{current.details?.deliveryMode==='Self Collection'?'Confirm customer handover':'Finish picking'}</button>
   </>}</PickingGame>}
  </article>:<>
   {tab==='tag'&&pendingBundles.length>0&&!target&&!term&&(!draft.length||highlight)&&<div className="dispatch-bundles">
    {pendingBundles.map(b=>{
    const orders=sales.filter(o=>bundled.get(o.id)===b.id);
    const task=state.deliveryTasks?.find(t=>t.consignmentId===b.id);
    const agent=agents[b.id]||'';
    return <article className="dispatch-bundle" ref={highlight===b.id?focused:null} key={b.id}>
     <div className="dispatch-title"><strong>{short(b.id)}</strong><span>{task?'Ready for handover':'Choose Wishmaster'}</span></div>
     <details><summary>{orders.length} {orders.length===1?'SO':'SOs'} &middot; {orders[0]?.party}{orders.length>1?' + '+(orders.length-1)+' more':''}</summary>
      <PaginatedList items={orders} getKey={o=>o.id} searchable={false} renderItem={o=><p>{label(o)} / {o.party}</p>}/></details>
     {ready.length>0&&editable.includes(b)&&<button type="button" className="ghost-button" disabled={busy} onClick={()=>{
      setTarget(b.id);setConfirm('');show('');notify('Select picked SOs or scan their QR codes.');
      desk.current?.scrollIntoView?.({block:'start'});
     }}>+ Add SOs</button>}
     {!task?<><label>Wishmaster<select value={agent} onChange={e=>setAgents({...agents,[b.id]:e.target.value})}>
      <option value="">Select Wishmaster</option>{staff.map(u=><option key={u.id} value={u.username}>{u.fullName||u.username} ({u.username})</option>)}
     </select></label>
     <button className="primary-button" disabled={busy||!agent} onClick={()=>run(async()=>{
      const customers=customersFor(orders);
      await mutate('bundle-tag',{consignmentId:b.id,assignedTo:agent,customers});notify('Assigned to '+agent+'.');
     })}>Tag Wishmaster</button></>:<>
      <strong>Assigned to {task.assignedTo}</strong>
      {canPick&&<><label className="dispatch-confirm"><input type="checkbox" checked={confirm===b.id+task.assignedTo} onChange={e=>setConfirm(e.target.checked?b.id+task.assignedTo:'')}/> Hand over all goods to {task.assignedTo} and deduct stock.</label>
      <button className="primary-button" disabled={busy||confirm!==b.id+task.assignedTo} onClick={()=>run(async()=>{
       await mutate('bundle-handover',{consignmentId:b.id,assignedTo:task.assignedTo});setConfirm('');notify(short(b.id)+' handed to '+task.assignedTo+'.');
      })}>Confirm handover</button></>}
     </>}
    </article>
   })}
   </div>}
   {(tab==='pick'||ready.length>0||target||!active.length||term)&&<div ref={list} className="dispatch-list">
    <div className="dispatch-title"><strong>{tab==='pick'?'Orders to pick':'Select picked SOs'}</strong>
     {tab==='tag'&&draft.length>0?<button className="dispatch-reset" disabled={busy} onClick={()=>{select([]);setTarget('');notify('')}}>Clear selection</button>:<span>{matches.length} {matches.length===1?'order':'orders'}</span>}
    </div>
    {tab==='tag'&&(draft.length>0||target)&&<div className="dispatch-selection">
      {(editable.length>0||target)&&<label className="dispatch-target">Add to
       <select disabled={busy} value={target} onChange={e=>{setTarget(e.target.value);notify('');setConfirm('')}}>
        <option value="">New bundle</option>
        {!targetAvailable&&<option disabled value={target}>Bundle unavailable</option>}
        {editable.map(b=><option key={b.id} value={b.id}>{short(b.id)} / {sales.find(o=>bundled.get(o.id)===b.id)?.party}{b.assignedTo?' / '+b.assignedTo:''}</option>)}
       </select>
      </label>}
      <strong>{draft.length} {draft.length===1?'SO':'SOs'} selected</strong>
      <button className="dispatch-main" disabled={busy||!draft.length||!targetAvailable} onClick={()=>run(create)}>{target?'Add to '+short(target):'Create bundle'}</button>
      {target&&<button type="button" className="dispatch-reset" disabled={busy} onClick={()=>{setTarget('');select([]);notify('')}}>Cancel</button>}
    </div>}
    {pager('Top')}
    {!matches.length&&<p className="dispatch-empty">{term?'No matching SOs.':tab==='tag'?'Picked orders will appear here.':'All orders picked.'}</p>}
    {tab==='tag'&&ready.length>0&&<div className="dispatch-bulk">
    {pageSOs.length>0&&<label className="dispatch-select-page">
     <input type="checkbox" disabled={busy} checked={selectedHere===pageSOs.length}
      ref={box=>{if(box)box.indeterminate=selectedHere>0&&selectedHere<pageSOs.length;}}
      onChange={e=>togglePage(e.currentTarget.checked)}/>
     Select this page ({pageSOs.length} {pageSOs.length===1?'SO':'SOs'})
    </label>}
    <label className="dispatch-select-page dispatch-select-all">
     <input type="checkbox" disabled={busy} checked={draft.length===ready.length}
      ref={box=>{if(box)box.indeterminate=draft.length>0&&draft.length<ready.length;}}
      onChange={e=>{
       notify('');
       if(!e.currentTarget.checked)select([]);
       else select(prev=>[...new Set([...prev.filter(id=>readyById.has(id)),...readyById.keys()])]);
      }}/>
     Select all ({ready.length} {ready.length===1?'SO':'SOs'}{term?', including hidden orders':''})
    </label>
    </div>}
    {pageSOs.map(o=>{
     const checked=tab==='tag'&&selected.includes(o.id);
     return <button key={o.id} type="button" className="dispatch-row" aria-pressed={tab==='tag'?checked:undefined} disabled={busy} onClick={()=>toggle(o)}>
      {tab==='tag'&&<span className="dispatch-check" aria-hidden="true">{checked?'\u2713':''}</span>}
      <span className="dispatch-name"><strong>{o.party}</strong><small>{label(o)}{o.details?.deliveryMode==='Self Collection'?' / Self collection':''}</small></span>
      <span className="dispatch-qty">{pieces(o)} pcs</span>
      {tab==='pick'&&<span className="dispatch-pick">Pick &rsaquo;</span>}
     </button>
    })}
    {pager('Bottom')}
   </div>}
  </>}
 </section>
}
