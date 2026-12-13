import { productLabel } from "../../app/productRows";
import {useOperationsClient} from '../../app/operationsClient';
import {isStockControlledSalesAccount} from '@aapoorti-b2b/domain';
import {useFeedbackState} from "../../app/feedback";
import { PaginatedTable } from "../../components/PaginatedTable";
import { useEffect,useState } from 'react';
import type { AppSnapshot } from '@aapoorti-b2b/domain';
import { formatMoney } from '../../app/shared';
import { Panel } from '../../components/ui';
export type SpecialPrice={id:string;productSku:string;productName:string;title:string;specialRate:number;targetIds:number[];expiresAt:string;active:boolean;createdAt:string;publisher:string};
export function SpecialPricesManager({snapshot,token}:{snapshot:AppSnapshot;token:string}){
 const {api}=useOperationsClient();
 const [offers,setOffers]=useState<SpecialPrice[]>([]),[sku,setSku]=useState(''),[title,setTitle]=useState(''),[price,setPrice]=useState(''),[targets,setTargets]=useState<number[]>([]);
 const [until,setUntil]=useState(()=>new Date(Date.now()+24*60*60*1000+330*60*1000).toISOString().slice(0,16));
 const [busy,setBusy]=useState(false),[error,setError]=useFeedbackState("error"),[message,setMessage]=useFeedbackState("success");
 const team=snapshot.users.filter(person=>person.active&&isStockControlledSalesAccount(person));
 const product=snapshot.products.find(product=>product.sku===sku);
 const auth={headers:{authorization:'Bearer '+token}};
 async function load(){const {data}=await api.get<SpecialPrice[]>('/sales-controls/special-prices',auth);setOffers(data);}
 useEffect(()=>{void load().catch(()=>setError('Unable to load special-price products.'));},[token]);
 async function publish(){if(busy)return;setBusy(true);setError('');setMessage('');try{await api.post('/sales-controls/special-prices',{productSku:sku,title,specialRate:Number(price),targetIds:targets,expiresAt:new Date(until+':00+05:30').toISOString()},auth);await load();setMessage('Special price pushed. Assigned salespeople will see it in Special Prices.');setTitle('');setPrice('');}catch(error:any){setError(error.response?.data?.message||'Unable to push this special price.');}finally{setBusy(false);}}
 async function stop(offer:SpecialPrice){if(!window.confirm(`Stop ${offer.title}? New bookings will no longer accept this special price.`))return;setBusy(true);try{await api.post(`/sales-controls/special-prices/${offer.id}/stop`,{},auth);await load();}catch(error:any){setError(error.response?.data?.message||'Unable to stop offer.');}finally{setBusy(false);}}
 return <><Panel title="Push special-price products" eyebrow="SM · Sales catalogue">
 <p>Promote products to the sales team with a fixed special unit rate. Existing GST and stock checks still apply.</p>
 <form className="form-grid" onSubmit={event=>{event.preventDefault();void publish();}}>
  <label>Product<input list="sm-special-products" value={sku} onChange={event=>setSku(event.target.value)} placeholder="Search or choose product code" required disabled={busy}/><datalist id="sm-special-products">{[...snapshot.products].sort((a,b)=>a.name.localeCompare(b.name)).map(product=><option key={product.sku} value={product.sku}>{product.name}</option>)}</datalist></label>
  <label>Campaign / offer title<input value={title} maxLength={160} onChange={event=>setTitle(event.target.value)} placeholder="Example: Weekend special" required disabled={busy}/></label>
  <label>Special unit rate<input type="number" min="0.01" step="0.01" value={price} onChange={event=>setPrice(event.target.value)} required disabled={busy}/></label>
  <label>Valid until (IST)<input type="datetime-local" value={until} onChange={event=>setUntil(event.target.value)} required disabled={busy}/></label>
  {product?<p className="wide-field">{product.name} · RSP {formatMoney(product.rsp||0)} · MRP {formatMoney(product.mrp||0)}</p>:null}
  <fieldset className="wide-field sales-offer-audience"><legend>Push to salespeople</legend><div className="sales-person-filter"><button type="button" className={!targets.length?'primary-button':'ghost-button'} aria-pressed={!targets.length} disabled={busy} onClick={()=>setTargets([])}>All salespeople</button>{team.map(person=><button type="button" key={person.id} aria-pressed={targets.includes(person.id)} className={targets.includes(person.id)?'primary-button':'ghost-button'} disabled={busy} onClick={()=>setTargets(current=>current.includes(person.id)?current.filter(id=>id!==person.id):[...current,person.id])}>{person.fullName} ({person.username})</button>)}</div></fieldset>
  <div className="bconnect-form-actions"><button type="submit" className="primary-button" disabled={busy||!product||!title.trim()||!(Number(price)>0)||!until}>{busy?'Pushing...':'Push to Special Prices'}</button></div>
 </form>{error?<p role="alert" className="message error">{error}</p>:null}{message?<p role="status" className="message success">{message}</p>:null}
 </Panel><Panel title="Published special prices" eyebrow="Manage campaigns"><button type="button" className="ghost-button" disabled={busy} onClick={()=>void load().catch(()=>setError('Unable to refresh offers.'))}>Refresh special prices</button><div className="table-wrap"><PaginatedTable rows={offers} renderRow={offer=>{const active=offer.active&&Date.parse(offer.expiresAt)>Date.now();return <tr key={offer.id}><td>{productLabel(snapshot.products,offer.productSku)}<br/><strong>{offer.title}</strong></td><td>{formatMoney(offer.specialRate)}</td><td>{offer.targetIds.length?offer.targetIds.map(id=>team.find(person=>person.id===id)?.username||id).join(', '):'All salespeople'}</td><td>{new Date(offer.expiresAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>{active?'Active':offer.active?'Expired':'Stopped'}</td><td>{active?<button type="button" className="ghost-button" disabled={busy} onClick={()=>void stop(offer)}>Stop special price</button>:null}</td></tr>}}><thead><tr><th>Product / Campaign</th><th>Special rate</th><th>Audience</th><th>Valid until (IST)</th><th>Status</th><th>Action</th></tr></thead><tbody></tbody></PaginatedTable></div>{!offers.length?<p>No special prices pushed yet.</p>:null}</Panel></>;
}
