export function MeasureSwitch({qty,setQty}:{qty:boolean;setQty:(next:boolean)=>void}){
  return <div role="group" aria-label="Show quantity or amount" className="ana-presets ol-tabs">
   <button type="button" aria-pressed={qty} onClick={()=>setQty(true)}>Qty</button>
   <button type="button" aria-pressed={!qty} onClick={()=>setQty(false)}>Amount</button>
  </div>;
 }
