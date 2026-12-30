import { ReturnConditionButtons } from "./ReturnConditionButtons";
import { productLabel } from "../../app/productRows";
import {useOperationsClient} from "../../app/operationsClient";
import {notify,useFeedbackState} from "../../app/feedback";
import {ReturnTransfersBoard,type ReturnTransfer} from "./ReturnTransfersBoard";
import { useEffect,useMemo,useState } from "react";
import { isFieldReturnUser,type AppSnapshot,type AppUser,type SalesOrder } from "@aapoorti-b2b/domain";
import { Panel,DataTable } from "../../components/ui";
import { PaginatedTable } from "../../components/PaginatedTable";
import { formatDateTimeIst,formatMoney } from "../../app/shared";
export function SalesReturnWorkspace({snapshot,user,token,onSubmit}:{snapshot:AppSnapshot;user:AppUser;token:string;onSubmit:(body:object)=>Promise<boolean|void>}){
 const {api,selectWorkflowInApp}=useOperationsClient();
 const [assigned,setAssigned]=useState<{id:string;name:string}[]>([]);
 const fieldUser=isFieldReturnUser(user);
 const [sharedPending,setSharedPending]=useState<Record<string,number>>({});
 const [data,setData]=useState<AppSnapshot>(()=>({...snapshot,salesOrders:[],salesReturns:[]})),[loading,setLoading]=useState(true),[error,setError]=useFeedbackState("error"),[saved,setSaved]=useFeedbackState("success");
 const [search,setSearch]=useState(''),[party,setParty]=useState(''),[selected,setSelected]=useState(''),[quantities,setQuantities]=useState<Record<string,string>>({}),[category,setCategory]=useState<'Normal'|'Expired'|'Damage'>('Normal'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const [checked,setChecked]=useState<Record<string,boolean>>({}),[quantityMode,setQuantityMode]=useState<Record<string,"all"|"quantity">>({});
 const [transfers,setTransfers]=useState<ReturnTransfer[]|null>(null);
 useEffect(()=>{let active=true,inFlight=false;const controller=new AbortController();setLoading(true);setError('');async function load(){if(inFlight)return;inFlight=true;try{const {data}=await api.get<{parties?:{id:string;name:string}[];orders:AppSnapshot['salesOrders'];returns:AppSnapshot['salesReturns'];products:AppSnapshot['products'];warehouses:AppSnapshot['warehouses'];pendingQuantities:Record<string,number>}>('/sales-return-transfers/eligible-orders',{headers:{authorization:'Bearer '+token},signal:controller.signal});if(active){setData(current=>({...current,salesOrders:data.orders,salesReturns:data.returns,products:data.products,warehouses:data.warehouses}));setAssigned(data.parties||[]);setSharedPending(data.pendingQuantities);}}catch{if(active&&!controller.signal.aborted)setError('Unable to load your sales. Try again.');}finally{inFlight=false;if(active)setLoading(false);}}void load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false)void load();},30000);return()=>{active=false;controller.abort();window.clearInterval(timer);};},[token,reload]);
 const products=useMemo(()=>new Map(data.products.map(p=>[p.sku,p])),[data.products]);
 const groups=useMemo(()=>{const values=new Map<string,SalesOrder[]>();for(const order of data.salesOrders){if((!fieldUser&&order.salesmanId!==user.id&&!assigned.some(p=>p.id===order.shopId))||order.status==='Cancelled')continue;const id=order.cartId||order.id;values.set(id,[...(values.get(id)||[]),order]);}return [...values].map(([id,lines])=>({id,lines,first:lines[0]})).sort((a,b)=>Date.parse(b.first.createdAt)-Date.parse(a.first.createdAt));},[data.salesOrders,user.id,fieldUser,assigned]);
 const returned=useMemo(()=>{const totals=new Map<string,number>();for(const row of data.salesReturns)if(row.linkedOrderLineId)totals.set(row.linkedOrderLineId,(totals.get(row.linkedOrderLineId)||0)+row.quantity);for(const line of data.salesOrders as (SalesOrder & {received?:number})[])if(line.received)totals.set(line.id,line.received);
 return totals;},[data.salesReturns,data.salesOrders]);
 const pending=useMemo(()=>{const totals=new Map<string,number>();for(const transfer of transfers||[])if(['Pending SM','Approved','Discrepancy'].includes(transfer.status))for(const line of transfer.lines)totals.set(line.linkedOrderLineId,(totals.get(line.linkedOrderLineId)||0)+line.quantity);for(const [id,quantity]of Object.entries(sharedPending))totals.set(id,quantity);return totals;},[transfers,sharedPending]);
 const remaining=(line:SalesOrder)=>Math.max(0,line.quantity-(returned.get(line.id)||0)-(pending.get(line.id)||0));
 const parties=[...new Map([...groups.map(g=>[g.first.shopId,g.first.shopName] as const),...assigned.map(p=>[p.id,p.name] as const)]).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
 const [partyText,setPartyText]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(-1);
 const terms=partyText.toLowerCase().trim().split(/\s+/);
 const matches=(name:string)=>terms.every(term=>name.toLowerCase().includes(term));
 const suggestions=party?parties:parties.filter(([,name])=>matches(name));
 function changeParty(id:string,name:string,show:boolean){
   setSearch("");setParty(id);setPartyText(name);setOpen(show);setActive(-1);
   setSelected('');clearSelection();setNote('');
 }
 const words=search.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const visible=groups.filter(g=>(party?g.first.shopId===party:matches(g.first.shopName))&&words.every(word=>[g.id,g.first.orderNumber,g.first.shopName,...g.lines.map(l=>l.id)].join(' ').toLowerCase().includes(word)));
 const group=groups.find(g=>g.id===selected);
 const selectedLines=(group?.lines||[]).filter(line=>checked[line.id]);
 const returnQuantity=(line:SalesOrder)=>quantityMode[line.id]==='all'?remaining(line):Number(quantities[line.id]||0);
 const chosen=selectedLines.filter(line=>returnQuantity(line)>0);
 const valid=selectedLines.length>0&&selectedLines.every(line=>Number.isFinite(returnQuantity(line))&&returnQuantity(line)>0&&returnQuantity(line)<=remaining(line));
 const eligible=(group?.lines||[]).filter(line=>remaining(line)>0);
 function clearSelection(){setChecked({});setQuantityMode({});setQuantities({});}
 async function select(id:string){try{await selectWorkflowInApp({kind:'return-so',id});setSelected(id);setCategory('Normal');clearSelection();setSaved('');}catch(e){notify(e instanceof Error?e.message:'Unable to open SO','error');}}
 useEffect(()=>{const reset=(event:Event)=>{const {kind,id}=(event as CustomEvent).detail;if(kind==='return-so'&&id===selected){setSelected('');clearSelection();setNote('');}};window.addEventListener('workflow-channel-reset',reset);return()=>window.removeEventListener('workflow-channel-reset',reset);},[selected]);
 function selectFullReturn(){if(!group)return;setChecked(Object.fromEntries(eligible.map(line=>[line.id,true])));setQuantityMode(Object.fromEntries(eligible.map(line=>[line.id,'all' as const])));setQuantities({});}
 async function submit(){if(!group||!valid||busy)return;setBusy(true);setError('');setSaved('');try{const ok=await onSubmit({mode:'Adhoc',linkedOrderId:group.id,shopId:group.first.shopId,warehouseId:group.first.warehouseId,note,category,lines:chosen.map(line=>({linkedOrderLineId:line.id,productSku:line.productSku,quantity:returnQuantity(line),rate:line.rate,reason:category==='Damage'?'Damage':category==='Expired'?'Expired':'Other'}))});if(ok){setSaved('Return sent to SM for approval. Stock will change only after warehouse inspection and receipt.');setSelected('');clearSelection();setNote('');setReload(n=>n+1);}}catch(err:any){setError(err.response?.data?.message||'Unable to send the return. Please try again.');}finally{setBusy(false);}}
 return <Panel title="Sales return" eyebrow="Your orders and assigned parties / Partial or full return">
  
  <div className="sales-return-search"><label>SO number or party<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Type SO number or customer name"/></label><div className="return-party-picker" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){setOpen(false);setActive(-1);}}}>
    <label>Party name
     <input type="search" role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={open} aria-controls="return-parties"
      aria-activedescendant={open&&suggestions[active]?'return-party-'+active:undefined}
      placeholder="Type or select a party" value={partyText}
      onFocus={e=>{setOpen(true);e.target.select();}} onClick={()=>setOpen(true)}
      onChange={e=>changeParty('',e.target.value,true)}
      onKeyDown={e=>{
       if(e.key==='Escape'){e.preventDefault();setOpen(false);setActive(-1);}
       if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();setOpen(true);
        const next=Math.min(suggestions.length-1,Math.max(0,active+(e.key==='ArrowDown'?1:-1)));
        setActive(next);document.getElementById('return-party-'+next)?.scrollIntoView?.({block:'nearest'});
       }
       if(open&&e.key==='Enter'&&suggestions[active]){
        e.preventDefault();const [id,name]=suggestions[active];changeParty(id,name,false);
       }
      }}/>
    </label>
    <button type="button" className="party-toggle" aria-label="Show parties" aria-expanded={open} onMouseDown={e=>e.preventDefault()} onClick={e=>{e.currentTarget.focus();setOpen(!open);setActive(-1);}}><svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true"><path d="M2 2l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2"/></svg></button>
    {open&&<div id="return-parties" role="listbox" aria-label="Parties" className="return-party-list">
     {suggestions.map(([id,name],i)=><button key={id} type="button" role="option" tabIndex={-1} id={'return-party-'+i} aria-selected={party===id} className={active===i?'highlight':''} onMouseDown={e=>e.preventDefault()} onClick={()=>changeParty(id,name,false)}>{name}</button>)}
     {!suggestions.length&&<div>No matching parties</div>}
    </div>}
   </div><button type="button" className="ghost-button" disabled={loading||busy} onClick={()=>setReload(n=>n+1)}>Refresh</button></div>
  {loading?<p role="status">Loading your order history...</p>:null}{error?<p role="alert" className="message error">{error}</p>:null}{saved?<p role="status" className="message">{saved}</p>:null}
  <div className="sales-return-orders table-wrap" aria-label="Choose your sales order"><PaginatedTable resetKey={search+party+partyText} rows={visible} renderRow={g=><tr key={g.id} className={selected===g.id?'sales-return-selected':''}><td><strong>{g.first.orderNumber||g.id}</strong></td><td>{g.first.shopName}<small>{formatDateTimeIst(g.first.createdAt)}</small></td><td>{g.lines.length}</td><td><button type="button" className={selected===g.id?'primary-button':'ghost-button'} disabled={loading||!transfers||busy||!g.lines.some(line=>remaining(line)>0)} onClick={()=>select(g.id)}>{selected===g.id?'Selected':g.lines.some(line=>remaining(line)>0)?'Select SO':'Fully returned'}</button></td></tr>}><thead><tr><th>SO number</th><th>Party / Date</th><th>Products</th><th>Action</th></tr></thead><tbody></tbody></PaginatedTable>{!loading&&!visible.length?<p className="bconnect-empty-state">{party?'No eligible billed orders for this party in this warehouse.':'No matching eligible orders. Check the warehouse or clear the search.'}</p>:null}</div>
  {group?<section className="sales-return-editor" aria-label="Return selected order"><div className="sales-return-heading"><div><span className="eyebrow">{group.first.orderNumber||group.id}</span><h3>{group.first.shopName}</h3></div><div className="payment-card-actions"><button type="button" className="primary-button" disabled={busy||loading||!transfers} onClick={selectFullReturn}>Full remaining return</button><button type="button" className="ghost-button" disabled={busy} onClick={clearSelection}>Clear selection</button></div></div>
   
   <div className="table-wrap"><PaginatedTable resetKey={selected} rows={group.lines} renderRow={line=>{const name=products.get(line.productSku)?.name||line.productSku;return <tr key={line.id} data-product-sku={line.productSku} className={checked[line.id]?'sales-return-selected':''}><td><input type="checkbox" aria-label={'Select return item '+name} disabled={busy||loading||!transfers||remaining(line)<=0} checked={Boolean(checked[line.id])} onChange={e=>{setChecked(c=>({...c,[line.id]:e.target.checked}));if(!e.target.checked){setQuantities(q=>({...q,[line.id]:''}));setQuantityMode(m=>({...m,[line.id]:'quantity'}));}}}/></td><td>{productLabel(data.products,line.productSku)}<small>{products.get(line.productSku)?.unit}</small></td><td>{line.quantity}</td><td>{returned.get(line.id)||0}</td><td>{pending.get(line.id)||0}</td><td>{remaining(line)}</td><td>{checked[line.id]?<select aria-label={'Return option for '+name} disabled={busy||loading} value={quantityMode[line.id]||'quantity'} onChange={e=>setQuantityMode(m=>({...m,[line.id]:e.target.value as 'all'|'quantity'}))}><option value="quantity">Enter quantity</option><option value="all">All remaining ({remaining(line)})</option></select>:<span>Select item first</span>}</td><td><input aria-label={'Return quantity for '+name} type="number" min="0" max={remaining(line)} step="any" disabled={!checked[line.id]||quantityMode[line.id]==='all'||busy||loading||!transfers||remaining(line)===0} value={checked[line.id]&&quantityMode[line.id]==='all'?remaining(line):quantities[line.id]||''} onChange={e=>setQuantities(q=>({...q,[line.id]:e.target.value}))} onBlur={()=>{if(checked[line.id]&&quantityMode[line.id]!=='all'&&(!Number.isFinite(returnQuantity(line))||returnQuantity(line)<=0||returnQuantity(line)>remaining(line)))notify(`Enter a positive return quantity up to ${remaining(line)} for ${line.productSku}.`,'error');}} placeholder="Qty"/>{checked[line.id]?<small>Maximum {remaining(line)} {products.get(line.productSku)?.unit}</small>:null}</td></tr>;}}><thead><tr><th><input type="checkbox" aria-label="Select all returnable items" disabled={busy||loading||!transfers||!eligible.length} checked={eligible.length>0&&eligible.every(line=>checked[line.id])} onChange={e=>{if(e.target.checked)setChecked(Object.fromEntries(eligible.map(line=>[line.id,true])));else clearSelection();}}/></th><th>Product</th><th>Sold</th><th>Received back</th><th>Pending handover</th><th>Returnable</th><th>Return option</th><th>Return quantity</th></tr></thead><tbody></tbody></PaginatedTable></div>
   <ReturnConditionButtons value={category} disabled={busy} onChange={setCategory}/>
   <p className="return-generated-note"><strong>Automatic note:</strong> {category} return / {group.first.orderNumber||group.id} · {user.fullName} · {chosen.length ? chosen.map(line=><span key={line.id} style={{display:"block"}}>{productLabel(data.products,line.productSku)} × {returnQuantity(line)}</span>) : "Choose quantities above"}. {category==='Normal'?'Available stock increases after warehouse receipt.':`${category} stock will be tagged separately and blocked from billing.`}</p>
   <label className="return-note-field">Additional note<input value={note} maxLength={2000} disabled={busy} onChange={e=>setNote(e.target.value)} placeholder="Optional handover details"/></label>
   <div className="sales-return-heading"><span>{chosen.length} items selected / Original rate value {formatMoney(chosen.reduce((sum,l)=>sum+returnQuantity(l)*l.rate,0))}</span><button type="button" className="primary-button" disabled={!valid||busy||loading||!transfers} onClick={()=>void submit()}>{busy?'Sending to SM...':'Return to warehouse'}</button></div>
   {!valid&&selectedLines.length?<p role="alert" className="message error">Enter a positive quantity for every checked item. Quantity cannot exceed its SO balance after received and pending returns.</p>:null}
  </section>:null}
  <ReturnTransfersBoard products={snapshot.products} user={user} token={token} refreshKey={reload} onTransfers={setTransfers}/>
  <details className="stock-more-filters"><summary>Completed return history</summary><DataTable headers={['Return','SO','Party','Product','Quantity','Reason','Date']} rows={data.salesReturns.filter(row=>groups.some(g=>g.id===row.linkedOrderId)).map(row=>[row.returnGroupId,groups.find(g=>g.id===row.linkedOrderId)?.first.orderNumber||row.linkedOrderId||'',row.shopName,products.get(row.productSku)?.name||row.productSku,row.quantity,row.reason,formatDateTimeIst(row.createdAt)])}/></details>
 </Panel>;
}
