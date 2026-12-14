import {useState} from 'react';
import type {StockRequest} from './types';

type Props={
 rows:StockRequest[];manager:boolean;busy:boolean;article:(id:string)=>string;
 decide:(requestIds:string[],decision:'Approved'|'Rejected',note:string)=>Promise<void>;
};
const signature=(r:StockRequest)=>JSON.stringify([r.id,r.requestedTotal,r.shortageQuantity,r.urgentAt,r.reminderCount]);
const stamp=(date:string)=>date?new Date(date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';

export function StockApprovals({rows,manager,busy,article,decide}:Props){
 const [history,setHistory]=useState(false),[query,setQuery]=useState(''),[page,setPage]=useState(1);
 const [selected,setSelected]=useState<string[]>([]),[note,setNote]=useState(''),[failure,setFailure]=useState('');
 const pending=rows.filter(r=>r.status==='Pending');
 const matches=rows.filter(r=>(history?r.status!=='Pending':r.status==='Pending')&&
  [r.salesmanName,article(r.variantId),r.id,r.status,r.urgentAt?'urgent':''].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 const pages=Math.max(1,Math.ceil(matches.length/10)),current=Math.min(pages,page);
 const start=(current-1)*10;
 const pageKeys=matches.slice(start,start+10).map(signature);
 const chosen=matches.filter(r=>selected.includes(signature(r)));
 const all=pageKeys.length>0&&pageKeys.every(key=>selected.includes(key));
 const changed=chosen.length!==selected.length;
 function clear(){setSelected([]);setFailure('');setNote('');}
 function togglePage(){
  const keys=pageKeys;
  setSelected(old=>all?old.filter(k=>!keys.includes(k)):[...new Set([...old,...keys])]);
 }
 async function submit(decision:'Approved'|'Rejected'){
  if(busy||changed||!chosen.length)return;
  if(decision==='Rejected'&&!note.trim()){setFailure('Enter a reason before declining.');return;}
  setFailure('');
  try{await decide(chosen.map(r=>r.id),decision,note.trim()||'Approved by SM');clear();}
  catch{setFailure('Decision not confirmed. Check the latest pending requests before retrying.');}
 }
 return <section className="approval-queue" aria-label="Stock requests">
  <div className="summary-switch-bar">{[false,true].map(past=><button key={String(past)} type="button" disabled={busy}
    className={'tab-button'+(history===past?' active':'')} aria-pressed={history===past}
    onClick={()=>{setHistory(past);setPage(1);clear();}}>{past?'History':'Pending ('+pending.length+')'}</button>)}</div>
  <input type="search" aria-label="Search salesman or product" placeholder="Search salesman or product" value={query} disabled={busy}
   onChange={e=>{setQuery(e.target.value);setPage(1);clear();}}/>
  {manager&&!history&&<div className="approval-controls">
   <div><label><input type="checkbox" disabled={busy||!pageKeys.length} checked={all} onChange={togglePage}/> Select page</label>
    <button type="button" className="ghost-button" disabled={busy||!selected.length} onClick={clear}>Clear selection</button></div>
   {selected.length>0&&<>
    <input disabled={busy} aria-label="Decision note" placeholder="Note (required to decline)" value={note} onChange={e=>setNote(e.target.value)}/>
    <div><button type="button" className="primary-button" disabled={busy||changed} onClick={()=>void submit('Approved')}>Approve selected ({chosen.length})</button>
    {chosen.length===1&&<button type="button" className="ghost-button" disabled={busy||changed} onClick={()=>void submit('Rejected')}>Decline</button>}</div>
   </>}
   {(changed||failure)&&<span role="alert">{changed?'Requests changed. Clear selection and review again.':failure}</span>}
  </div>}
  {!matches.length&&<p>{query?'No matching requests.':history?'No previous requests.':'No pending requests.'}</p>}
  {matches.slice(start,start+10).map(r=>{
    const key=signature(r),checked=selected.includes(key);
    return <article key={r.id} className={'approval-row'+(checked?' chosen':'')}>
     <label>
      {manager&&!history&&<input type="checkbox" checked={checked} disabled={busy}
        aria-label={'Select '+r.salesmanName+' '+article(r.variantId)}
        onChange={()=>setSelected(old=>checked?old.filter(k=>k!==key):[...old,key])}/>}
      <span><strong>{r.salesmanName}</strong><small>{stamp(r.urgentAt||r.createdAt)}</small></span>
      {r.urgentAt&&!history?<b>URGENT</b>:<small>{r.status}</small>}
     </label>
     <strong>{article(r.variantId)}</strong>
     <div><span>Available <strong>{r.availableAtRequest}</strong></span><span>Wanted <strong>{r.requestedTotal}</strong></span><span>Extra <strong>{r.shortageQuantity}</strong></span></div>
     {r.note&&<small>{r.note}</small>}
     <details><summary>Request details</summary><small>{r.id} &middot; {stamp(r.createdAt)}{r.reminderCount?' / Reminders '+r.reminderCount:''}</small></details>
    </article>;
  })}
  {pages>1&&<nav className="table-pagination"><button type="button" disabled={busy||current===1} onClick={()=>setPage(current-1)}>Previous</button>
    {current} / {pages}<button type="button" disabled={busy||current===pages} onClick={()=>setPage(current+1)}>Next</button></nav>}
 </section>;
}
