import {useState} from 'react';
import type {AppSnapshot} from '@aapoorti-b2b/domain';
import {productNameBySku,formatCurrencyInr} from '../../app/shared';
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

export function ReceiptDifference({snapshot, orderId, amount, due}: {
  snapshot: AppSnapshot; orderId: string; amount: string; due: number;
}) {
  const [reason, setReason] = useState("");
  const remaining = Math.round((due - Number(amount)) * 100) / 100;
  if (!(Number(amount) > 0) || remaining <= 0) return null;
  const goods = reason === "Short supply" || reason === "Return";
  return <fieldset className="form-grid wide-field">
    <legend>Balance after verification {formatCurrencyInr(remaining)}</legend>
    <label>Reason for less payment
      <select name="receiptReason" required value={reason} onChange={e=>setReason(e.target.value)}>
        <option value="">Choose reason</option>
        <option>Part payment</option><option>Short supply</option><option>Return</option><option>Other</option>
      </select>
    </label>
    {reason === "Return" && <label>Condition<select name="condition"><option>Normal</option><option>Damage</option><option>Expired</option></select></label>}
    {goods && <>
      <p className="wide-field">{reason === "Return" ? "Credit follows SM approval and warehouse receipt." : "Credit follows shortage approval. No stock is added."} Enter affected quantities only.</p>
      {snapshot.salesOrders.filter(line=>(line.cartId || line.id) === orderId).map(line=>
        <label key={line.id}>{productNameBySku(snapshot.products,line.productSku)} (qty {line.quantity})
          <input type="number" name={"item:"+line.id} min="0" max={line.quantity} step="any" placeholder="0"/>
        </label>)}
    </>}
    <label className="wide-field">Note<input name="reasonNote" required={reason==="Other"} maxLength={500} placeholder={reason==="Other"?"Explain the difference":"Optional details"}/></label>
  </fieldset>;
}
