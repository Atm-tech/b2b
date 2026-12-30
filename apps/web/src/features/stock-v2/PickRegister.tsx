import {useState} from 'react';
import {api,TOKEN_KEY,formatDateTimeIst} from '../../app/shared';
import type {State,PickIssue} from './types';

async function photoData(file:File){
 const image=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas'),scale=Math.min(1,1100/Math.max(image.width,image.height));
  canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
  canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/jpeg',.76);
  if(data.length>900000)throw Error('Photo too large. Try a closer shot.');
  return data;
 }finally{image.close();}
}

export function ReportPick({limit,available,send}:{limit:number;available:number;send:(data:object)=>Promise<unknown>}){
 const [open,toggle]=useState(false),[kind,choose]=useState('Damage'),[qty,count]=useState('1'),[replacement,setReplacement]=useState(''),[reason,describe]=useState(''),[photo,attach]=useState(''),[busy,lock]=useState(false),[error,warn]=useState('');
 const quantity=Number(qty),max=kind==='Short'?0:Math.min(quantity,available),replace=kind==='Short'?0:replacement===''?max:Number(replacement);
 async function submit(){
  lock(true);warn('');
  try{await send({kind,quantity,replace,reason,photo});toggle(false);}
  catch(e:any){warn(e.response?.data?.message||e.message);}
  finally{lock(false);}
 }
 return <div className="pick-report">
  <button type="button" className="ghost-button" disabled={busy} aria-expanded={open} onClick={()=>toggle(!open)}>{open?'Close report':'Report damage, expiry or shortage'}</button>
  {open&&<fieldset disabled={busy}>
   <legend>Set affected units aside</legend>
   <p>Count only good units in the picking screen. A report pauses this SO for review.</p>
   <label>Condition<select value={kind} onChange={e=>{choose(e.target.value);setReplacement('');}}>{['Damage','Expired','Short'].map(k=><option key={k}>{k}</option>)}</select></label>
   <label>Affected quantity (up to {limit})<input type="number" min="0" max={limit} step="any" value={qty} onChange={e=>{count(e.target.value);setReplacement('');}}/></label>
   {kind!=='Short'&&<label>Replace from free stock ({available} available)<input type="number" min="0" max={max} step="any" value={replacement} placeholder={String(max)} onChange={e=>setReplacement(e.target.value)}/></label>}
   <label>Reason and remarks<input maxLength={300} value={reason} onChange={e=>describe(e.target.value)}/></label>
   <label>Photo {kind==='Short'?'(optional)':'(required)'}<input type="file" accept="image/*" onChange={async e=>{const f=e.target.files?.[0];attach('');warn('');if(!f)return;lock(true);try{attach(await photoData(f));}catch{warn('Could not read photo. Choose a smaller image.');}finally{lock(false);}}}/></label>
   {photo&&<img width={130} src={photo} alt="Stock condition"/>}
   <p>After approval, pick {replace} replacement units. The SO quantity will change from {limit} to {limit-quantity+replace}. Recount good units before staging.</p>
   {error&&<p role="alert">{error}</p>}
   <button type="button" className="primary-button" disabled={!reason.trim()||(!photo&&kind!=='Short')||!(quantity>0&&quantity<=limit&&replace>=0&&replace<=max)} onClick={()=>void submit()}>Submit for warehouse review</button>
  </fieldset>}
 </div>;
}

type Props={state:State;warehouse:string;review?:(body:object)=>Promise<unknown>;userId:number};
export function PickRegister({state,warehouse,review,userId}:Props){
 const [query,filter]=useState(''),[note,write]=useState(''),[selected,select]=useState(''),[photo,show]=useState(''),[error,warn]=useState(''),[busy,lock]=useState(false);
 const reports=state.pickIssues||[],pending=reports.filter(r=>r.status==='Pending').length;
 if(!reports.length)return null;
 const number=(r:PickIssue)=>state.orders.find(o=>o.id===r.orderId)?.orderNumber||r.orderId;
 async function act(r:PickIssue,decision:string){
  lock(true);warn('');
  try{
   if(decision==='photo'){
    const res=await api.get('/stock-v2/'+encodeURIComponent(warehouse)+'/picking-photo/'+r.id,{headers:{authorization:'Bearer '+localStorage.getItem(TOKEN_KEY)}});
    show(res.data.photo);
   }else{await review?.({issueId:r.id,decision,note});write('');select('');show('');}
  }catch(e:any){warn(e.response?.data?.message||e.message);}finally{lock(false);}
 }
 return <details className="pick-report">
  <summary>Picking damage & shortage register ? {pending} pending</summary>
  <input type="search" placeholder="SO, party, article, SKU or status" value={query} onChange={e=>filter(e.target.value)}/>
  {reports.slice().reverse().filter(r=>[number(r),r.party,r.article,r.sku,r.status,r.kind,r.picker].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(r=><article key={r.id}>
   <button type="button" className="ghost-button" disabled={busy} onClick={()=>{select(selected===r.id?'':r.id);write('');show('');warn('');}}>{number(r)} ? {r.party} ? {r.article} ? {r.kind} ? {r.quantity} ? {r.status}</button>
   {selected===r.id&&<div>
    <p>{r.picker} (ID {r.pickerId}) ? {formatDateTimeIst(r.at)} ? SKU {r.sku}</p>
    <p>{r.reason}</p>
    <p>Replacement qty {r.replace} ? Proposed SO reduction {r.quantity-r.replace}</p>
    {r.photo&&(photo?<img src={photo} alt="Picking evidence" style={{maxWidth:'100%',maxHeight:380}}/>:<button type="button" disabled={busy} onClick={()=>void act(r,'photo')}>View photo</button>)}
    {r.reviewedAt&&<p>{r.reviewer} ? {formatDateTimeIst(r.reviewedAt)} ? {r.note}</p>}
    {r.status==='Pending'&&review&&(userId===r.pickerId?<p>Another warehouse manager or admin must verify this report.</p>:<fieldset disabled={busy}>
     <legend>Verify the physical count and condition</legend>
     <input placeholder="Review note (required to reject)" value={note} onChange={e=>write(e.target.value)} maxLength={300}/>
     <button type="button" className="primary-button" onClick={()=>void act(r,'Approved')}>Approve ? reduce SO by {r.quantity-r.replace}</button>
     <button type="button" disabled={!note.trim()} onClick={()=>void act(r,'Rejected')}>Reject and release hold</button>
    </fieldset>)}
    {error&&<p role="alert">{error}</p>}
   </div>}
  </article>)}
 </details>;
}
