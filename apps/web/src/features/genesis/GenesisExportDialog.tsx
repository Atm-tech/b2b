import {useFeedbackState} from "../../app/feedback";
import { useEffect, useRef, useState } from "react";
import type { GenesisDco } from "@aapoorti-b2b/domain";
import { api,downloadBlobFile,formatMoney } from "../../app/shared";
import { printGenesisDcos } from "./genesisPrint";
import { genesisDcoPdf } from "./genesisPdf";
export function GenesisExportDialog({dcos,token,onClose,label="Selected DCOs",justSaved=false}:{dcos:GenesisDco[];token:string;onClose:()=>void;label?:string;justSaved?:boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [profile,setProfile]=useState("ginesys"),[format,setFormat]=useState("xlsx"),[split,setSplit]=useState(false),[headers,setHeaders]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useFeedbackState("error");
  useEffect(()=>{const element=dialog.current;element?.showModal();return()=>{element?.close();};},[]);
  async function download(){
    if(busy)return;setBusy(true);setError("");
    try{
      const result=await api.post<Blob>("/genesis-backup/exports",{ids:dcos.map(dco=>dco.id),profile,format,split,headers},{headers:{authorization:`Bearer ${token}`},responseType:"blob"});
      const name=String(result.headers["content-disposition"]||"").match(/filename="?([^";]+)/)?.[1]||`DCO-export.${split&&dcos.length>1?"zip":format}`;
      downloadBlobFile(name,result.data);
    }catch(error){
      const response=(error as {response?:{data?:Blob}}).response?.data;
      if(response instanceof Blob){try{setError(JSON.parse(await response.text()).message||"Export failed.");}catch{setError("Unable to generate export.");}}
      else setError(error instanceof Error?error.message:"Export failed.");
    }finally{setBusy(false);}
  }
  function changeProfile(value:string){setProfile(value);setHeaders(value==="detailed"||value==="summary");if(value==="summary")setSplit(false);if(value==="barcode"&&dcos.length>1)setSplit(true);}
  return <dialog ref={dialog} className="genesis-export-dialog" aria-labelledby="genesis-export-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="genesis-heading"><div><span className="eyebrow">{justSaved?"DCO saved successfully":"Print / Export"}</span><h2 id="genesis-export-title">{dcos.length===1?dcos[0].number:`${dcos.length} DCOs selected`}</h2></div><button type="button" className="ghost-button" disabled={busy} onClick={onClose}>Close export</button></div>
    <p>{label}</p><p className="genesis-hint">Markets: {Array.from(new Set(dcos.map(dco=>dco.destination))).join(", ")}. Market is included in every Excel and TXT export.</p><div className="genesis-quantity-total"><strong>Quantity {dcos.reduce((n,dco)=>n+dco.totalQuantity,0)}</strong><strong>{formatMoney(dcos.reduce((n,dco)=>n+dco.totalAmount,0))}</strong></div>
    <div className="genesis-button-grid"><button className="primary-button" disabled={busy} onClick={()=>{try{printGenesisDcos(dcos);}catch(error){setError(error instanceof Error?error.message:"Unable to print.");}}}>Print {dcos.length===1?"DCO":"selected DCOs"}</button>{dcos.length===1?<button className="ghost-button" disabled={busy} onClick={()=>{setBusy(true);void genesisDcoPdf(dcos[0]).then(blob=>downloadBlobFile(dcos[0].number.replaceAll("/","_")+".pdf",blob)).catch(()=>setError("Unable to generate PDF.")).finally(()=>setBusy(false));}}>Download PDF</button>:null}</div>
    <hr/><label>Export for<select value={profile} disabled={busy} onChange={event=>changeProfile(event.target.value)}><option value="ginesys">Ginesys import - DCO number, barcode, quantity, market</option><option value="detailed">Detailed DCO report</option><option value="summary">Cumulative item quantities</option><option value="barcode">Barcode + quantity + market (DCO by DCO)</option></select></label>
    <p className="genesis-hint">{profile==="ginesys"?"4 columns: DCO number, barcode, quantity and market. DCO numbers remain on every line, including a full-day combined export.":profile==="summary"?"Adds product quantities across selected DCOs into one row per market and barcode. Amount is the sum of the saved line amounts.":profile==="barcode"?"3 columns: barcode, quantity and market. Multiple DCOs are kept in separate files to avoid mixing documents.":"Includes DCO, timestamp, creator ID, market, barcode, product, quantity, rates and amount."}</p>
    <div className="genesis-fields"><label>File format<select value={format} disabled={busy} onChange={event=>setFormat(event.target.value)}><option value="xlsx">Excel (.xlsx)</option><option value="txt">Text (.txt, tab-separated)</option></select></label><label>Export layout<select value={split?"separate":"combined"} disabled={busy||dcos.length===1||profile==="summary"} onChange={event=>setSplit(event.target.value==="separate")}><option value="combined" disabled={profile==="barcode"&&dcos.length>1}>One combined file</option><option value="separate">DCO by DCO - separate files (.zip)</option></select></label></div>
    <label className="genesis-checkbox"><input type="checkbox" checked={headers} disabled={busy} onChange={event=>setHeaders(event.target.checked)}/>Include column headings</label><p className="genesis-hint">Barcodes remain text; quantities are whole numbers. Rates and amounts keep two decimal places.</p>
    {error?<p className="genesis-error" role="alert">{error}</p>:null}<div className="genesis-button-grid"><button className="primary-button" disabled={busy} onClick={()=>void download()}>{busy?"Preparing export...":`Export ${format==="xlsx"?"Excel":"TXT"}${split&&dcos.length>1?" files (.zip)":""}`}</button><button className="ghost-button" disabled={busy} onClick={onClose}>Done</button></div>
  </dialog>;
}
