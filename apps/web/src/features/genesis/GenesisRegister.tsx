import {useFeedbackState} from "../../app/feedback";
import { PaginatedTable } from "../../components/PaginatedTable";
﻿import { useEffect, useRef, useState } from "react";
import { genesisDestinations, type GenesisDco } from "@aapoorti-b2b/domain";
import { api, formatMoney } from "../../app/shared";
import { genesisCreator, genesisTimestamp } from "./genesisTrace";
import { genesisQuantitySummary, printGenesisDcos, printGenesisSummary } from "./genesisPrint";
import { GenesisExportDialog } from "./GenesisExportDialog";
function day(offset = 0) { const at = new Date(Date.now() + 330 * 60_000); at.setUTCDate(at.getUTCDate() + offset); return at.toISOString().slice(0,10); }
export function GenesisRegister({ token, refresh, onOpen }: { token: string; refresh: number; onOpen: (dco: GenesisDco) => void }) {
  const [period,setPeriod] = useState("today"), [from,setFrom] = useState(day()), [to,setTo] = useState(day()), [market,setMarket] = useState("");
  const [dcos,setDcos] = useState<GenesisDco[]>([]), [error,setError] = useFeedbackState("error");
  const [loading,setLoading] = useState(false), [reload,setReload] = useState(0);
  const [selected,setSelected] = useState<Set<string>>(new Set());
  const [exporting,setExporting] = useState<GenesisDco[]|null>(null);
  const counter = useRef(0), allCheckbox=useRef<HTMLInputElement>(null);
  useEffect(() => {
    const id = ++counter.current;
    setSelected(new Set());setDcos([]);
    if (!from || !to || from > to) { setError("Choose a valid date range."); return; }
    setLoading(true);setError("");
    void api.get<{dcos:GenesisDco[]}>("/genesis-backup/workspace",{headers:{authorization:"Bearer "+token},params:{fromDate:from,toDate:to,market:market||undefined}})
      .then(({data})=>{if(counter.current===id)setDcos(data.dcos);})
      .catch(()=>{if(counter.current===id)setError("Unable to load the DCO register.");})
      .finally(()=>{if(counter.current===id)setLoading(false);});
    return () => { if(counter.current===id)counter.current++; };
  },[token,refresh,from,to,market,reload]);
  const chosen=dcos.filter(dco=>selected.has(dco.id));
  useEffect(()=>{if(allCheckbox.current)allCheckbox.current.indeterminate=chosen.length>0&&chosen.length<dcos.length;},[chosen.length,dcos.length]);
  const summary = genesisQuantitySummary(chosen.length?chosen:dcos);
  const label = from+" to "+to+" (IST) / "+(market||"All markets");
  function choose(value:string) {setPeriod(value);if(value!=="custom"){const date=day(value==="yesterday"?-1:0);setFrom(date);setTo(date);}}
  function print(run:()=>void){try{run();}catch(error){setError(error instanceof Error?error.message:"Unable to print.");}}
  function toggle(id:string){setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});}
  return <section className="panel" id="genesis-register">
    <div className="genesis-heading"><h2>Saved DCOs</h2><button className="ghost-button" disabled={loading} onClick={()=>setReload(n=>n+1)}>Refresh DCOs</button></div>
    <div className="genesis-actions">{[["today","Today"],["yesterday","Yesterday"],["custom","Custom"]].map(([value,name])=><button key={value} aria-pressed={period===value} className={period===value?"primary-button":"ghost-button"} onClick={()=>choose(value)}>{name}</button>)}<label>Market filter<select value={market} onChange={event=>setMarket(event.target.value)}><option value="">All markets</option>{genesisDestinations.map(item=><option key={item}>{item}</option>)}</select></label></div>
    {period==="custom"?<div className="genesis-fields"><label>From date<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label><label>To date<input type="date" value={to} onChange={event=>setTo(event.target.value)}/></label></div>:null}
    <p>{label}</p>{error?<p className="genesis-error" role="alert">{error}</p>:null}
    <div className="genesis-quantity-total"><strong>{dcos.length} DCOs in range</strong><strong>{chosen.length} selected</strong><span>Selected quantity {chosen.reduce((n,d)=>n+d.totalQuantity,0)}</span><span>{formatMoney(chosen.reduce((n,d)=>n+d.totalAmount,0))}</span></div>
    <div className="genesis-button-grid">
      <button className="primary-button" disabled={!chosen.length||loading} onClick={()=>setExporting(chosen)}>Export selected DCOs ({chosen.length})</button>
      <button className="ghost-button" disabled={!dcos.length||loading} onClick={()=>setExporting(dcos)}>Export full date range ({dcos.length})</button>
      <button className="ghost-button" disabled={!chosen.length||loading} onClick={()=>print(()=>printGenesisDcos(chosen))}>Print selected DCOs</button>
      <button className="ghost-button" disabled={!dcos.length||loading} onClick={()=>print(()=>printGenesisSummary(dcos,label))}>Print filtered register & summary</button>
      <button className="ghost-button" disabled={!dcos.length||loading} onClick={()=>print(()=>printGenesisDcos(dcos))}>Print all filtered DCOs</button>
    </div>
    <div className="genesis-table-scroll"><PaginatedTable rows={dcos} renderRow={dco=><tr key={dco.id}><td><input type="checkbox" aria-label={"Select DCO "+dco.number} checked={selected.has(dco.id)} onChange={()=>toggle(dco.id)}/></td><td>{dco.number}</td><td>{genesisTimestamp(dco.createdAt)}</td><td>{dco.destination}</td><td>{genesisCreator(dco)}</td><td>{dco.totalQuantity}</td><td>{formatMoney(dco.totalAmount)}</td><td><div className="genesis-row-actions"><button className="ghost-button" onClick={()=>onOpen(dco)}>Open DCO</button><button className="primary-button" onClick={()=>setExporting([dco])}>Export</button></div></td></tr>}><thead><tr><th><label className="genesis-checkbox"><input ref={allCheckbox} type="checkbox" aria-label="Select all filtered DCOs" disabled={!dcos.length||loading} checked={dcos.length>0&&chosen.length===dcos.length} onChange={event=>setSelected(event.target.checked?new Set(dcos.map(dco=>dco.id)):new Set())}/>All</label></th><th>Challan No.</th><th>Created at (IST)</th><th>Market</th><th>Created by / Login ID</th><th>Qty.</th><th>Amount</th><th>Actions</th></tr></thead>
      <tbody></tbody>
    </PaginatedTable></div>
    {loading?<p role="status">Loading DCOs...</p>:!dcos.length?<p>No DCOs for this date range and market.</p>:<details><summary>{chosen.length?"Selected":"Filtered"} product quantity summary ({summary.length} products)</summary><div className="genesis-table-scroll"><PaginatedTable rows={summary} renderRow={item=><tr key={item.barcode}><td>{item.barcode}</td><td>{item.article}</td><td>{item.quantity}</td><td>{formatMoney(item.amount)}</td></tr>}><thead><tr><th>Barcode</th><th>Article</th><th>Total quantity</th><th>Amount</th></tr></thead><tbody></tbody></PaginatedTable></div></details>}
    {exporting?<GenesisExportDialog dcos={exporting} token={token} label={label} onClose={()=>setExporting(null)}/>:null}
  </section>;
}
