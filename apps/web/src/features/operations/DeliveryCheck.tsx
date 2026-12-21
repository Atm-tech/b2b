import React, {useState} from 'react';
import type {State} from '../stock-v2/types';

const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export const rupees=(n:number)=>n.toLocaleString('en-IN',{style:'currency',currency:'INR'});
type Props={
 state:State; taskId:string; orderId:string; customer:string; due:number;
 upload:(file:File)=>Promise<unknown>;
 confirm:(body:unknown)=>Promise<void>;
};

export function DeliveryCheck({state,taskId,orderId,customer,due,upload,confirm}:Props){
 const [missing,setMissing]=useState<Record<string,string>>({});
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
   <span className="small-label">{photoStep?'2. Take a photo':'1. Check items'}</span>
   <h2>{customer}</h2>
   {!photoStep&&<p>Everything here? Confirm below. For missing pieces, tap Short.</p>}
   {items.map(({movementId:id,dispatched,short:q},k)=>{
     const variant=state.variants.find(v=>v.id===rows[k].variantId);
     const change=(v:string)=>setMissing({...missing,[id]:v});
     const active=missing[id]!==undefined;
     return <div key={id} className="delivery-line">
       <div><strong>{variant?.name||'Item '+(k+1)}</strong> <small>MRP {variant?.mrp}</small>
         <p>{dispatched} dispatched {q>0&&q<=dispatched?' / '+q+' short / '+(dispatched-q)+' delivered':''}</p>
       </div>
       {!photoStep&&(!active?<button type="button" className="ghost-button" onClick={()=>change('1')}>Short</button>:
        <button type="button" className="ghost-button" onClick={()=>{const next={...missing};delete next[id];setMissing(next)}}>Undo</button>)}
       {active&&!photoStep&&<div className="delivery-count">
         <strong>Missing pieces</strong>
         <button type="button" aria-label="Decrease short quantity" disabled={q<=1} onClick={()=>change(String(q-1))}>-</button>
         <input aria-label={'Missing pieces of '+variant?.name} type="number" inputMode="numeric" min={1} max={dispatched} value={missing[id]} onChange={e=>change(e.target.value)}/>
         <button type="button" aria-label="Increase short quantity" disabled={q>=dispatched} onClick={()=>change(String(q+1))}>+</button>
       </div>}
     </div>
   })}
   {invalid?<p role="alert">Enter whole missing pieces between 1 and the dispatched quantity, or tap Undo.</p>:
    <div className="delivery-total" aria-live="polite">
      <span>{total-short} delivered / {short} short</span>
      {short>0&&<span>{rupees(value)} shortage pending approval</span>}
      <strong>{collect?'Collect '+rupees(collect):'No payment now'}</strong>
    </div>}
   {!photoStep?<button type="button" className="primary-button" disabled={invalid} onClick={()=>setPhotoStep(true)}>{short?'Confirm quantities':'All items received'} &rarr; Photo</button>:<>
     <button type="button" className="ghost-button" disabled={busy} onClick={()=>setPhotoStep(false)}>Edit quantities</button>
     <label>{short===total?'Shortage photo':'Delivery photo'}<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>{
       const file=e.target.files?.[0]; if(!file)return;
       e.target.value='';setProof('');
       void run(async()=>{const result=await upload(file) as {fileName?:string};
        if(!result?.fileName)throw Error('Please retake the photo.');
        setProof(result.fileName)});
     }}/></label>
     {proof&&<span>Photo ready</span>}
     <button type="button" className="primary-button" disabled={!proof||busy||invalid} onClick={()=>run(()=>confirm({taskId,orderId,proof,items,collect}))}>{busy?'Saving...':short===total?'Report all missing':collect?'Save & collect '+rupees(collect):'Finish stop'}</button>
   </>}
   {error&&<p role="alert">{error}</p>}
 </section>
}
