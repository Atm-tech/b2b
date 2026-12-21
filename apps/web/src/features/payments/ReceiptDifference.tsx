import {useState} from 'react';
import type {AppSnapshot} from '@aapoorti-b2b/domain';
import {productNameBySku} from '../../app/shared';
const rupees = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2});
export function readCollection(form: HTMLFormElement) {
  const data = new FormData(form);
  return {
    reason: String(data.get("receiptReason") || ""),
    reasonNote: String(data.get("reasonNote") || "").trim(),
    condition: String(data.get("condition") || "Normal"),
    items: Array.from(data.entries()).flatMap(([key, value]) =>
      key.startsWith("item:") && Number(value) > 0 ? [{ linkedOrderLineId: key.slice(5), quantity: Number(value) }] : [])
  };
}

export function ReceiptDifference({snapshot, orderId, amount, due, allowShortSupply=true}: {
  allowShortSupply?:boolean;
  snapshot: AppSnapshot; orderId: string; amount: string; due: number;
}) {
  const [reason, setReason] = useState("");
  const [quantities,setQuantities]=useState<Record<string,string>>({});
  const remaining = Math.round((due - Number(amount)) * 100) / 100;
  if (!(Number(amount) > 0) || remaining <= 0) return null;
  const goods = reason === "Short supply" || reason === "Return";
  const lines=snapshot.salesOrders.filter(line=>(line.cartId || line.id) === orderId);
  const short=reason==='Short supply';
  const credit=lines.reduce((sum,line)=>sum+Math.round((Number(quantities[line.id])||0)*line.totalAmount/line.quantity*100)/100,0);
  return <fieldset className="form-grid wide-field" style={{minWidth:0}}>
    <legend>Unpaid before credit {rupees.format(remaining)}</legend>
    <label>Reason for less payment
      <select name="receiptReason" required value={reason} onChange={e=>{setReason(e.target.value);setQuantities({});}}>
        <option value="">Choose reason</option>
        <option>Part payment</option>{allowShortSupply&&<option>Short supply</option>}<option>Return</option><option>Other</option>
      </select>
    </label>
    {reason === "Return" && <label>Condition<select name="condition"><option>Normal</option><option>Damage</option><option>Expired</option></select></label>}
    {goods && <>
      <p className="wide-field">{reason === "Return" ? "Credit follows SM approval and warehouse receipt." : "Credit follows shortage approval. No stock is added."} Enter affected quantities only.</p>
      {lines.map(line=>{
        const dispatched=(line as typeof line & {fulfilledQuantity?:number}).fulfilledQuantity ?? line.quantity;
        const missing=Number(quantities[line.id]||0);
        return <label key={line.id} className="wide-field">
          <strong>{productNameBySku(snapshot.products,line.productSku)}</strong>
          <span>Dispatched {dispatched} pcs {short && missing>0 && missing<=dispatched ? ' / Delivered '+Number((dispatched-missing).toFixed(6))+' pcs' : ''}</span>
          {short?'Short Qty (missing pieces)':'Return Qty (pieces returned)'}
          <input type="number" name={"item:"+line.id} min="0" max={dispatched} step="any" value={quantities[line.id]||''}
            onChange={e=>setQuantities({...quantities,[line.id]:e.target.value})}/>
        </label>;
      })}
      {credit>0&&<div className="wide-field" role="status">
        <strong>Estimated credit {rupees.format(credit)}</strong>
        <p>Expected collection {rupees.format(Math.max(0,due-credit))}</p>
        {credit>remaining+0.001&&<p>Item value exceeds the unpaid amount. Check the quantity and payment.</p>}
      </div>}
    </>}
    <label className="wide-field">Note<input name="reasonNote" required={reason==="Other"} maxLength={500} placeholder={reason==="Other"?"Explain the difference":"Optional details"}/></label>
  </fieldset>;
}
