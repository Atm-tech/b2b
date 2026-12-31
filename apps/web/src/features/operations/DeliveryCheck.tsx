import React, {useState} from 'react';
import type {State} from '../stock-v2/types';

const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export const rupees=(n:number)=>n.toLocaleString('en-IN',{style:'currency',currency:'INR'});
type Props={
 state:State; taskId:string; orderId:string; customer:string; due:number;
 upload:(file:File)=>Promise<unknown>;
 confirm:(body:unknown)=>Promise<void>;
};

export function DeliverySteps({step,collect}:{step:number;collect:boolean}){
 return <ol className="route-steps" aria-label="Delivery progress">
   {(collect?['Items','Photo','Payment']:['Items','Photo']).map((label,index)=>
     <li key={label} aria-current={step===index?'step':undefined} className={index<step?'done':''}>
       <b>{index<step?'\u2713':index+1}</b>{label}
     </li>)}
 </ol>
}

export function DeliveryCheck({state,taskId,orderId,customer,due,upload,confirm}:Props){
 const [missing,setMissing]=useState<Record<string,string>>({});
 const [offset,setOffset]=useState(0);
 const [photoStep,setPhotoStep]=useState(false);
 const [proof,setProof]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const rows=state.movements.filter(m=>m.kind==='Dispatch'&&m.orderId===orderId&&m.reference===taskId+'/'+orderId);
 const items=rows.map(m=>({movementId:m.id,dispatched:Math.abs(m.quantity),short:Number(missing[m.id]||0)}));
 const total=items.reduce((n,i)=>n+i.dispatched,0);
 const short=items.reduce((n,i)=>n+i.short,0);
 const invalid=items.some(i=>missing[i.movementId]!==undefined&&(!Number.isInteger(i.short)||i.short<1||i.short>i.dispatched));
 const value=money(items.reduce((n,i,k)=>n+money(i.short*rows[k].rate*(1+(rows[k].gstRate||0)/100)),0));
 const collect=short===total?0:money(Math.max(0,due-value));
 async function run(action:()=>Promise<void>){
   setError('');setBusy(true);
   try{await action()}catch(e){setError(e instanceof Error?e.message:'Please try again.')}finally{setBusy(false)}
 }
 if(!total)return <p role="alert">Dispatch details unavailable. Refresh this job before continuing.</p>;
 return <section className="delivery-check">
   <DeliverySteps step={photoStep?1:0} collect={collect>0}/>
   <h2>{customer}</h2>
   {!photoStep&&<p>Check {total} pcs. Tap Short only for missing items.</p>}
   {!photoStep&&offset>0&&<button type="button" className="ghost-button" onClick={()=>setOffset(Math.max(0,offset-10))}>Previous items</button>}
   {!photoStep&&items.slice(offset,offset+10).map(({movementId:id,dispatched,short:q},index)=>{
     const k=offset+index;
     const variant=state.variants.find(v=>v.id===rows[k].variantId);
     const change=(v:string)=>setMissing({...missing,[id]:v});
     const active=missing[id]!==undefined;
     return <div key={id} className={active?"delivery-line has-short":"delivery-line"}>
       <div><strong>{variant?.name||'Item '+(k+1)}</strong> <small>MRP {variant?.mrp}</small>
         <p><strong>{dispatched} pcs</strong> dispatched</p>
       </div>
       {!photoStep&&(!active?<button type="button" className="ghost-button" onClick={()=>change('1')}>Short</button>:
        <button type="button" className="ghost-button" onClick={()=>{const next={...missing};delete next[id];setMissing(next)}}>Undo</button>)}
       {active&&!photoStep&&<div className="delivery-count">
         <strong>Missing pcs</strong>
         <button type="button" aria-label="Decrease short quantity" disabled={q<=1} onClick={()=>change(String(q-1))}>-</button>
         <input aria-label={'Missing pieces of '+variant?.name} type="number" inputMode="numeric" min={1} max={dispatched} value={missing[id]} onChange={e=>change(e.target.value)}/>
         <button type="button" aria-label="Increase short quantity" disabled={q>=dispatched} onClick={()=>change(String(q+1))}>+</button>
       </div>}
     </div>
   })}
   {invalid?<p role="alert">Enter whole missing pieces between 1 and the dispatched quantity, or tap Undo.</p>:
    <div className="delivery-total" aria-live="polite">
      <span><b>{total-short} delivered</b> &middot; {short} short</span>
      {short>0&&<span>{rupees(value)} short &middot; Send for SM approval</span>}
      <strong>{collect?'Collect '+rupees(collect):'No payment now'}</strong>
    </div>}
   {!photoStep&&offset+10<items.length?
    <button type="button" className="primary-button" disabled={invalid} onClick={()=>setOffset(offset+10)}>Next items ({offset+10} of {items.length} checked)</button>:
    !photoStep?<button type="button" className="primary-button" disabled={invalid} onClick={()=>setPhotoStep(true)}>{short?'Confirm quantities':'All items received'} &rarr; Photo</button>:<>
     <button type="button" className="route-link" disabled={busy} onClick={()=>{setOffset(0);setPhotoStep(false)}}>Edit quantities</button>
     <label className="route-camera">
       <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg>
       {proof?'Photo saved. Tap to retake':short===total?'Take shortage photo':'Take delivery photo'}<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>{
       const file=e.target.files?.[0]; if(!file)return;
       e.target.value='';setProof('');
       void run(async()=>{const result=await upload(file) as {fileName?:string};
        if(!result?.fileName)throw Error('Please retake the photo.');
        setProof(result.fileName)});
     }}/></label>

     <button type="button" className="primary-button" disabled={!proof||busy||invalid} onClick={()=>run(()=>confirm({taskId,orderId,proof,items,collect}))}>{busy?'Saving...':short===total?'Report all missing':collect?'Save & collect '+rupees(collect):'Finish stop'}</button>
   </>}
   {error&&<p role="alert">{error}</p>}
 </section>
}
