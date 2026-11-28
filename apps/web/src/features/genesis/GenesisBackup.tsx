import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { isGenesisOperator, genesisDestinations, type AppUser, type GenesisDataset, type GenesisDco, type GenesisProduct, type GenesisDraft, type GenesisDraftEvent, type GenesisStock } from "@aapoorti-b2b/domain";
import { api, downloadBlobFile, formatDateTimeIst, formatMoney } from "../../app/shared";
import { genesisDcoPdf } from "./genesisPdf";
import { genesisCreator, genesisTimestamp } from "./genesisTrace";
import { GenesisRegister } from "./GenesisRegister";
import { GenesisProductSearch } from "./GenesisProductSearch";
import { GenesisCatalogue } from "./GenesisCatalogue";
import { GenesisExportDialog } from "./GenesisExportDialog";
import { GenesisStockAlert, type StockAlert } from "./GenesisStockAlert";
import { GenesisActionTray } from "./GenesisActionTray";
import { printGenesisDcos } from "./genesisPrint";
import "./genesis.css";

type Workspace = { dataset: GenesisDataset | null; dcos: GenesisDco[]; drafts: GenesisDraft[]; operators: { username: string; fullName: string }[] };
const draftSignature = (lines: GenesisDraft["lines"], remarks: string) => JSON.stringify({ lines, remarks });
// Autosave status stays in the editor rather than showing a toast on every scan.
const draftApi = axios.create({ baseURL: api.defaults.baseURL });
function withStock(dataset:GenesisDataset|null,stock:GenesisStock):GenesisDataset|null {
  if(!dataset)return null;
  const items=new Map(stock.items.map(item=>[item.barcode,item]));
  return {...dataset,stockDatasetId:stock.datasetId||undefined,totalAvailableQuantity:stock.totalAvailableQuantity,items:dataset.items.map(item=>({...item,availableQuantity:items.get(item.barcode)?.availableQuantity||0,dispatchedQuantity:items.get(item.barcode)?.dispatchedQuantity||0}))};
}
export function GenesisBackup({ user, token, onLogout }: { user: AppUser; token: string; onLogout?: () => void }) {
  const admin = !isGenesisOperator(user);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [destination, setDestination] = useState<string>(genesisDestinations[0]);
  const [barcode, setBarcode] = useState("");
  const [selected, setSelected] = useState<GenesisProduct | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [lines, setLines] = useState<{ barcode: string; quantity: number }[]>([]);
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stockAlert,setStockAlert]=useState<StockAlert|null>(null);
  const stockAlertReturn=useRef<HTMLElement|null>(null);
  function warnStock(product:GenesisProduct,available:number,requested:number){stockAlertReturn.current=document.activeElement as HTMLElement;setStockAlert({article:product.article,barcode:product.barcode,available,requested});}
  function closeStockAlert(){setStockAlert(null);requestAnimationFrame(()=>{const target=stockAlertReturn.current;target?.focus();if(target instanceof HTMLInputElement)target.select();});}
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState<GenesisDco | null>(null);
  const [exportDcos,setExportDcos]=useState<GenesisDco[]|null>(null);
  const [justSaved,setJustSaved]=useState(false);
  const [trayHeight,setTrayHeight]=useState(140);
  const [file, setFile] = useState<File | null>(null);
  const [operator, setOperator] = useState("pathak");
  const [password, setPassword] = useState("");
  const [camera, setCamera] = useState(false);
  const [draft, setDraft] = useState<GenesisDraft | null>(null);
  const [draftDataset, setDraftDataset] = useState<GenesisDataset | null>(null);
  const [creating, setCreating] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scannerMode, setScannerMode] = useState(true);
  const [review, setReview] = useState(false);
  const [sync, setSync] = useState("Saved");
  const [refreshRegister, setRefreshRegister] = useState(0);
  const [history, setHistory] = useState<GenesisDraftEvent[] | null>(null);
  const draftRef = useRef<GenesisDraft | null>(null);
  const formRef = useRef({ lines, remarks }); formRef.current = { lines, remarks };
  const persistedSignature = useRef("");
  const persisting = useRef<Promise<GenesisDraft> | null>(null);
  const startKey = useRef(crypto.randomUUID());
  const scanInput = useRef<HTMLInputElement>(null);
  const quantityInput = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const key = useRef(crypto.randomUUID());
  const retryPending = useRef(false);
  const auth = { headers: { authorization: `Bearer ${token}` } };

  async function load() { const { data } = await api.get<Workspace>("/genesis-backup/workspace", auth); setWorkspace(data); }
  async function action(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await run(); } catch (error) { setError(axios.isAxiosError(error) ? String(error.response?.data?.message || error.message) : error instanceof Error ? error.message : "Unable to complete this action."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void action(load); }, [token]);
  useEffect(() => {
    let active=true;
    const refresh=async()=>{if(document.visibilityState!=="visible")return;try{const {data}=await draftApi.get<GenesisStock>("/genesis-backup/stock",auth);if(active){setWorkspace(current=>current?{...current,dataset:withStock(current.dataset,data)}:current);setDraftDataset(current=>withStock(current,data));}}catch{/* Final save still checks authoritative stock if refresh is unavailable. */}};
    const timer=setInterval(()=>void refresh(),10_000);
    window.addEventListener("focus",refresh);
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[token]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (draftRef.current && (persisting.current || retryPending.current || draftSignature(formRef.current.lines,formRef.current.remarks) !== persistedSignature.current)) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [lines.length]);
  useEffect(() => {
    if (!draft?.id || retryPending.current) return;
    if (draftSignature(lines,remarks) !== persistedSignature.current) setSync("Unsaved changes");
    const timer = setTimeout(() => { void flushDraft().catch(error => setError(axios.isAxiosError(error) ? String(error.response?.data?.message || error.message) : String(error))); }, 500);
    return () => clearTimeout(timer);
  }, [draft?.id,lines,remarks]);
  useEffect(() => {
    // Start/resume runs while busy disables the field. Focus after it is enabled.
    if (!scanning || camera || busy || review || retryPending.current) return;
    const frame = requestAnimationFrame(() => {
      if (selected) { quantityInput.current?.focus(); quantityInput.current?.select(); }
      else scanInput.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [scanning,camera,busy,review,selected,draft?.id]);
  useEffect(() => {
    if (stockAlert || !scannerMode || !draft || !scanning || camera || busy || review || selected || retryPending.current) return;
    const capture = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input,textarea,select,[contenteditable="true"],[role="combobox"]')) return;
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || !/^[A-Za-z0-9._/-]$/.test(event.key)) return;
      // A scanner can start typing while a non-input control holds focus.
      event.preventDefault(); setBarcode(event.key); setSelected(null); scanInput.current?.focus();
    };
    document.addEventListener("keydown",capture,true);
    return () => document.removeEventListener("keydown",capture,true);
  }, [stockAlert,scannerMode,draft?.id,scanning,camera,busy,review,selected]);
  useEffect(() => {
    if (!camera) return;
    let stopped = false, stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>;
    const start = async () => {
      type Detector = { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> };
      const Constructor = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => Detector }).BarcodeDetector;
      if (!Constructor) throw Error("Camera barcode scanning is unavailable in this browser. Use a barcode scanner or enter the barcode below.");
      const detector = new Constructor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      if (stopped) { stream.getTracks().forEach(track => track.stop()); return; }
      video.current!.srcObject = stream;
      await video.current!.play();
      const tick = async () => {
        if (stopped || !video.current) return;
        try {
          const result = await detector.detect(video.current);
          if (!stopped && result[0]) { lookup(result[0].rawValue); setCamera(false); return; }
        } catch { /* Wait for a decodable video frame. */ }
        if (!stopped) timer = setTimeout(() => void tick(), 180);
      };
      await tick();
    };
    void start().catch(error => { if (!stopped) { setError(error.message); setCamera(false); } });
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); };
  }, [camera, draftDataset, workspace?.dataset?.id]);

  function lookup(value = barcode) {
    if(value.includes(".")||value.includes(",")){setSelected(null);setError("Decimal points are not allowed in barcodes.");return;}
    const product = (draftDataset || workspace?.dataset)?.items.find(item => item.barcode === value.trim());
    setBarcode(value.trim()); setSelected(product || null);
    if (!product) { setError("Barcode not found in the uploaded GP dataset."); return; }
    if((product.availableQuantity || 0)<=0){setSelected(null);warnStock(product,0,1);return;}
    setError(""); setQuantity("1");
  }
  function resetKey() { if (!retryPending.current) key.current = crypto.randomUUID(); }
  async function flushDraft(): Promise<GenesisDraft | null> {
    if (persisting.current) { await persisting.current; return flushDraft(); }
    const current = draftRef.current; if (!current) return null;
    const values = { lines: formRef.current.lines.map(line => ({ ...line })), remarks: formRef.current.remarks };
    const signature = draftSignature(values.lines,values.remarks);
    if (signature === persistedSignature.current) return current;
    setSync("Saving...");
    const pending = draftApi.patch<GenesisDraft>(`/genesis-backup/drafts/${current.id}`,{ ...values,version:current.version },auth).then(({data})=>{
      if(draftRef.current?.id === data.id){draftRef.current=data;setDraft(data);persistedSignature.current=signature;setSync("Saved");setWorkspace(current=>current?{...current,drafts:current.drafts.map(item=>item.id===data.id?data:item)}:current);}
      return data;
    }).catch(error=>{setSync("Not saved - retry");throw error;});
    persisting.current=pending;try{await pending;}finally{persisting.current=null;}
    return flushDraft();
  }
  function openDraft(data: GenesisDraft, source: GenesisDataset) {
    draftRef.current=data;persistedSignature.current=draftSignature(data.lines,data.remarks);
    setDraft(data);setDraftDataset(source);setLines(data.lines);setRemarks(data.remarks);setDestination(data.destination);
    setSelected(null);setBarcode("");setCamera(false);setSaved(null);setHistory(null);setReview(false);setCreating(false);setScanning(true);
    requestAnimationFrame(()=>window.scrollTo({top:0,behavior:"instant"}));setSync("Saved");retryPending.current=false;key.current=crypto.randomUUID();
  }
  function closeDraft() {draftRef.current=null;setDraft(null);setDraftDataset(null);setLines([]);setRemarks("");setSelected(null);setReview(false);setScanning(false);setCamera(false);retryPending.current=false;}
  async function startDco() {
    if(!workspace?.dataset || !destination)throw Error("Tag a destination market first.");
    const {data}=await api.post<GenesisDraft>("/genesis-backup/drafts",{id:startKey.current,datasetId:workspace.dataset.id,destination},auth);
    openDraft(data,workspace.dataset);startKey.current=crypto.randomUUID();await load();
  }
  async function hold() {
    const current=await flushDraft();if(!current)return;
    await api.post(`/genesis-backup/drafts/${current.id}/hold`,{version:current.version},auth);
    closeDraft();await load();setMessage(`DCO for ${current.destination} is on hold. Resume it from the list.`);
  }
  async function resume(id:string) {
    if(draftRef.current?.id===id){scanNext();return;}
    if(draftRef.current)throw Error("Put the current DCO on hold before opening another.");
    const {data}=await api.get<{draft:GenesisDraft;dataset:GenesisDataset}>(`/genesis-backup/drafts/${id}`,auth);
    const resumed=await api.post<GenesisDraft>(`/genesis-backup/drafts/${id}/resume`,{version:data.draft.version},auth);
    openDraft(resumed.data,data.dataset);await load();requestAnimationFrame(()=>moveTo("genesis-current-dco"));
  }
  async function backToDashboard(){await flushDraft();closeDraft();await load();requestAnimationFrame(()=>window.scrollTo({top:0,behavior:"instant"}));}
  async function showHistory(id:string){const {data}=await api.get<GenesisDraftEvent[]>(`/genesis-backup/drafts/${id}/history`,auth);setHistory(data);}
  function moveTo(id:string){document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});}
  function beginDco(){setCreating(true);setDestination("");startKey.current=crypto.randomUUID();requestAnimationFrame(()=>{moveTo("genesis-new-dco");document.getElementById("genesis-market")?.focus({preventScroll:true});});}
  function scanNext(){setReview(false);setScanning(true);setSelected(null);setBarcode("");requestAnimationFrame(()=>{scanInput.current?.scrollIntoView({behavior:"smooth",block:"center"});scanInput.current?.focus({preventScroll:true});});}
  async function reviewDco(){await flushDraft();setReview(true);setCamera(false);requestAnimationFrame(()=>moveTo("genesis-current-dco"));}
  function add() {
    if (!selected || retryPending.current || busy) return;
    const amount = Number(quantity);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1e9) { setError("Quantity must be a positive whole number. Decimals are not allowed."); return; }
    const available=(draftDataset||workspace?.dataset)?.items.find(item=>item.barcode===selected.barcode)?.availableQuantity || 0;
    const requested=Math.round(((lines.find(line=>line.barcode===selected.barcode)?.quantity||0)+amount)*1000)/1000;
    if(requested>available){warnStock(selected,available,requested);return;}
    setLines(current => { const existing = current.find(line => line.barcode === selected.barcode); return existing ? current.map(line => line === existing ? { ...line, quantity: Math.round((line.quantity + amount) * 1000) / 1000 } : line) : [...current, { barcode: selected.barcode, quantity: amount }]; });
    resetKey(); setSelected(null); setBarcode(""); setError(""); scanInput.current?.focus();
  }
  async function save() {
    const current=await flushDraft();
    if (!current || !current.lines.length) throw Error("Add items before saving the DCO.");
    retryPending.current = true;
    try {
      const { data } = await api.post<GenesisDco>("/genesis-backup/dcos", { datasetId: current.datasetId, destination:current.destination, remarks:current.remarks, lines:current.lines, draftId:current.id,draftVersion:current.version,requestKey: key.current }, auth);
      setSaved(data); setExportDcos([data]);setJustSaved(true);closeDraft(); key.current = crypto.randomUUID();setRefreshRegister(n=>n+1);await load();
      setWorkspace(current => current ? { ...current, dcos: [data, ...current.dcos.filter(dco => dco.id !== data.id)] } : current);
      setMessage(`Saved ${data.number}`);
    } catch (error) {
      // On a definitive rejection editing is safe. A network failure keeps the exact retry payload.
      if (axios.isAxiosError(error) && error.response) retryPending.current = false;
      throw error;
    }
  }
  async function download(url: string, filename: string) { const { data } = await api.get<Blob>(url, { ...auth, responseType: "blob" }); downloadBlobFile(filename, data); }
  const dataset = draftDataset || workspace?.dataset;
  const hasStockShortage=lines.some(line=>line.quantity>(dataset?.items.find(item=>item.barcode===line.barcode)?.availableQuantity||0));
  const frozen = busy || retryPending.current;
  return <section className="genesis-workspace" style={!admin?{paddingBottom:trayHeight+32}:undefined}>
    <header className="panel genesis-heading"><div><span className="eyebrow">B CONNECT</span><h1>{draft ? "DCO scanning" : "Genesis Backup"}</h1><p>{draft ? `GP to ${draft.destination} - continue scanning below` : "GP to market delivery challan"}</p></div><div><strong>{user.fullName}</strong>{onLogout ? <button type="button" className="ghost-button" disabled={frozen} onClick={()=>void action(async()=>{await flushDraft();onLogout?.();})}>Logout</button> : null}</div></header>
    {error ? <p className="genesis-error" role="alert">{error}</p> : null}
    {message ? <p className="genesis-success" role="status">{message}</p> : null}
    {admin ? <section className="panel"><h2>Dataset upload</h2><p>Upload GP closing stock with BARCODE, ARTICLE, MRP, RSP and CLOSING columns.</p><div className="genesis-actions"><input aria-label="GP dataset" type="file" accept=".xlsx" onChange={event => setFile(event.target.files?.[0] || null)} disabled={busy} /><button className="primary-button" disabled={busy || !file || lines.length > 0} onClick={() => void action(async () => { const body = new FormData(); body.append("dataset", file!); await api.post("/genesis-backup/datasets", body, auth); await load(); setMessage("GP dataset uploaded."); })}>Upload dataset</button><button className="ghost-button" disabled={busy} onClick={() => void action(() => download("/genesis-backup/archive", "genesis-backup-archive.json"))}>Download full backup</button></div>
      <details><summary>Operator logins</summary><p>Create these three logins once. Existing accounts are never overwritten.</p><div className="genesis-actions"><select aria-label="Operator" value={operator} onChange={event => setOperator(event.target.value)}>{(workspace?.operators || []).map(item => <option value={item.username} key={item.username}>{item.fullName} ({item.username})</option>)}</select><input aria-label="New operator password" type="password" autoComplete="new-password" placeholder="Password (4+ characters)" value={password} onChange={event => setPassword(event.target.value)} /><button className="primary-button" disabled={busy || password.trim().length < 4} onClick={() => void action(async () => { await api.post("/genesis-backup/operators", { username: operator, password }, auth); setPassword(""); setMessage(`Created ${operator}`); })}>Create login</button></div></details>
    </section> : null}
    {!workspace ? <p role="status">{busy ? "Loading Genesis Backup..." : "Unable to load workspace."}<button className="ghost-button" disabled={busy} onClick={() => void action(load)}>Reload</button></p> : !dataset ? <section className="panel"><h2>Dataset pending</h2><p>Ask Admin to upload the GP closing dataset before creating a challan.</p></section> : <>
      {!draft ? <section className="panel genesis-summary"><div><strong>{dataset.itemCount} items</strong><span>GP available: {dataset.totalAvailableQuantity ?? 0} / Opening: {dataset.totalClosingQuantity}</span></div><div><strong>{dataset.sourceFile}</strong><span>Uploaded {formatDateTimeIst(dataset.importedAt)}</span></div></section> : null}
      {!admin && !draft ? <section className="panel" id="genesis-new-dco"><h2>Create a DCO</h2><p>Tag the destination market, then start scanning products.</p>{!creating ? <p className="genesis-hint">Use New DCO in the bottom tray to begin.</p> : <div className="genesis-actions"><label>Tag market<select id="genesis-market" value={destination} disabled={busy} onChange={event=>{setDestination(event.target.value);startKey.current=crypto.randomUUID();}}><option value="">Choose destination market</option>{genesisDestinations.map(market=><option key={market}>{market}</option>)}</select></label></div>}</section> : null}
      {!admin && draft ? <section className="panel" id="genesis-current-dco"><div className="genesis-heading"><div><span className="eyebrow">{review ? "Review & create" : "In Progress"}</span><h2>GP to {draft.destination}</h2><p>Started {genesisTimestamp(draft.createdAt)} / {draft.createdByUsername}</p></div><div><span role="status">{sync}</span></div></div>
        {!review ? <div className="genesis-scan-center"><button className="genesis-scan-button" disabled={frozen} onClick={()=>{setScanning(true);setSelected(null);setBarcode("");setTimeout(()=>scanInput.current?.focus(),0);}}><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M2 15V2h13M49 2h13v13M62 33v13H49M15 46H2V33"/><path d="M14 10v28M20 10v28M29 10v28M34 10v28M43 10v28M50 10v28"/></svg><strong>Scan product</strong><span>USB / Bluetooth barcode scanner</span></button></div> : null}
        {scanning && !review ? <div className="genesis-actions"><button type="button" className={scannerMode?"primary-button":"ghost-button"} aria-pressed={scannerMode} disabled={frozen} onClick={()=>{setScannerMode(true);setSelected(null);setBarcode("");setTimeout(()=>scanInput.current?.focus(),0);}}>Desktop scanner</button><button type="button" className={!scannerMode?"primary-button":"ghost-button"} aria-pressed={!scannerMode} disabled={frozen} onClick={()=>{setScannerMode(false);scanInput.current?.focus();}}>Type / search</button><span className="genesis-hint">{scannerMode?"Scanner ready: scan barcode, enter quantity, press Enter. Focus returns for the next scan.":"Search by product name or barcode and choose a suggestion."}</span></div> : null}
        {scanning && !review ? <form className="genesis-actions" onSubmit={event => { event.preventDefault(); lookup(); }}><GenesisProductSearch products={dataset.items} query={barcode} inputRef={scanInput} disabled={frozen} autoScan={scannerMode} onQuery={value=>{setBarcode(value);setSelected(null);if(/^[A-Za-z]*[0-9]+[.,][0-9]*$/.test(value)){setError("Decimal points are not allowed in barcodes.");return;}setError("");}} onSelect={product=>lookup(product.barcode)} /><button className="primary-button" disabled={frozen} type="submit">Find item</button><button className="ghost-button" disabled={frozen} type="button" onClick={() => setCamera(current => !current)}>{camera ? "Close camera" : "Scan with camera"}</button></form> : null}
        {!review ? <GenesisCatalogue items={dataset.items} disabled={frozen} onSelect={product=>lookup(product.barcode)}/> : null}
        {camera && !review ? <video className="genesis-camera" ref={video} muted playsInline aria-label="Barcode scanner camera" /> : null}
        {selected && !review ? <form className="genesis-selected" onSubmit={event => { event.preventDefault(); add(); }}><div><strong>{selected.article}</strong><p>{selected.barcode} Ã‚· MRP {formatMoney(selected.mrp)} Ã‚· RSP {formatMoney(selected.rsp)} Ã‚· Available {(dataset.items.find(item=>item.barcode===selected.barcode)?.availableQuantity)||0}</p></div><label>Quantity<input ref={quantityInput} type="text" inputMode="numeric" pattern="[0-9]*" max={dataset.items.find(item=>item.barcode===selected?.barcode)?.availableQuantity||0} value={quantity} disabled={frozen} onChange={event => {if(!/^[0-9]*$/.test(event.target.value)){setError("Quantity accepts whole numbers only.");return;}const available=dataset.items.find(item=>item.barcode===selected.barcode)?.availableQuantity||0;const requested=(lines.find(line=>line.barcode===selected.barcode)?.quantity||0)+Number(event.target.value);if(requested>available){warnStock(selected,available,requested);return;}setQuantity(event.target.value);}} /></label><button className="primary-button" disabled={frozen}>Add item</button></form> : null}
        <div className="genesis-table-scroll"><table><thead><tr><th>Barcode</th><th>Article</th><th>RSP</th><th>Available GP stock</th><th>Quantity</th><th>Amount</th><th /></tr></thead><tbody>{[...lines].sort((a,b)=>(dataset.items.find(item=>item.barcode===a.barcode)?.article||a.barcode).localeCompare(dataset.items.find(item=>item.barcode===b.barcode)?.article||b.barcode,"en",{sensitivity:"base",numeric:true})).map(line => { const item = dataset.items.find(item => item.barcode === line.barcode)!; return <tr key={line.barcode}><td>{line.barcode}</td><td>{item.article}</td><td>{formatMoney(item.rsp)}</td><td>{item.availableQuantity||0}</td><td><input className={line.quantity>(item.availableQuantity||0)?"genesis-stock-shortage":undefined} aria-label={`Quantity for ${item.article}`} type="text" inputMode="numeric" pattern="[0-9]*" max={item.availableQuantity||0} value={line.quantity} disabled={frozen||review} onChange={event => { if(!/^[0-9]*$/.test(event.target.value)){setError("Quantity accepts whole numbers only.");return;} const requested=Number(event.target.value); if(requested>(item.availableQuantity||0)){warnStock(item,item.availableQuantity||0,requested);return;} setError("");setLines(current => current.map(row => row.barcode === line.barcode ? { ...row, quantity: requested } : row)); resetKey(); }} /></td><td>{formatMoney(Math.round(item.rsp * line.quantity * 100) / 100)}</td><td><button className="ghost-button" disabled={frozen||review} onClick={() => { setLines(current => current.filter(row => row.barcode !== line.barcode)); resetKey(); }}>Remove</button></td></tr>; })}</tbody></table></div>
        {!lines.length ? <p>Scan the first item to start this challan.</p> : <p><strong>{lines.length} items Ã‚· Quantity {Math.round(lines.reduce((sum, line) => sum + line.quantity, 0) * 1000) / 1000} Ã‚· {formatMoney(lines.reduce((sum, line) => sum + Math.round(dataset.items.find(item => item.barcode === line.barcode)!.rsp * line.quantity * 100) / 100, 0))}</strong></p>}
        <label>Remarks<textarea maxLength={2000} value={remarks} disabled={frozen||review} onChange={event => { setRemarks(event.target.value); resetKey(); }} /></label><p className="genesis-hint">Only available GP stock can be dispatched. Stock is deducted when the final DCO is created; drafts and holds do not reserve stock.</p>
        {hasStockShortage ? <p className="genesis-error" role="alert">GP stock has reduced. Lower the highlighted quantities before creating this DCO.</p> : null}<p className="genesis-hint">Changes save automatically. Repeated scans add to the same product quantity.</p>{retryPending.current ? <p role="status">Save result is unconfirmed. Retry this same DCO.</p> : null}
      </section> : null}
    </>}
    {!draft ? <section className="panel" id="genesis-held-dcos"><div className="genesis-heading"><h2>On hold / In progress</h2><button className="ghost-button" disabled={busy} onClick={()=>void action(load)}>Refresh drafts</button></div>{workspace?.drafts?.length ? <div className="genesis-table-scroll"><table><thead><tr><th>Market</th><th>Status</th><th>Products / Qty.</th><th>Started by</th><th>Last activity (IST)</th><th/></tr></thead><tbody>{workspace.drafts.map(item=><tr key={item.id}><td>{item.destination}</td><td><span>{admin ? <span className={item.status==="On Hold"?"genesis-status hold":"genesis-status"}>{item.status}</span> : <button type="button" className={item.status==="On Hold"?"genesis-status genesis-status-button hold":"genesis-status genesis-status-button"} aria-label={`Continue ${item.destination} DCO (${item.status})`} disabled={frozen} onClick={()=>void action(()=>resume(item.id))}>{item.status}</button>}</span></td><td>{item.lines.length} / {Math.round(item.lines.reduce((n,l)=>n+l.quantity,0)*1000)/1000}</td><td>{item.createdByUsername}</td><td>{genesisTimestamp(item.updatedAt)}</td><td>{!admin ? <button className="primary-button" disabled={frozen} onClick={()=>void action(()=>resume(item.id))}>Resume DCO</button> : null}<button className="ghost-button" disabled={busy} onClick={()=>void action(()=>showHistory(item.id))}>History</button></td></tr>)}</tbody></table></div> : <p>No held or unfinished DCOs.</p>}</section> : null}
    {saved && !draft ? <section className="panel"><div className="genesis-heading"><div><h2>{saved.number}</h2><p>GP Ã¢â€ â€™ {saved.destination} Ã‚· {genesisTimestamp(saved.createdAt)} Ã‚· {genesisCreator(saved)}</p></div><button className="ghost-button" onClick={() => setSaved(null)}>Close</button></div><div className="genesis-table-scroll"><table><thead><tr><th>Barcode</th><th>Article</th><th>Quantity</th><th>Amount</th></tr></thead><tbody>{saved.lines.map(line => <tr key={line.barcode}><td>{line.barcode}</td><td>{line.article}</td><td>{line.quantity}</td><td>{formatMoney(line.amount)}</td></tr>)}</tbody></table></div><p>Total quantity {saved.totalQuantity} Ã‚· {formatMoney(saved.totalAmount)}</p><div className="genesis-actions"><button className="primary-button" onClick={()=>{try{printGenesisDcos([saved]);}catch(error){setError(error instanceof Error?error.message:"Unable to print.");}}}>Print DCO</button>{saved.draftId ? <button className="ghost-button" disabled={busy} onClick={()=>void action(()=>showHistory(saved.draftId!))}>View history</button> : null}<button className="ghost-button" disabled={busy} onClick={() => void action(async () => downloadBlobFile(`${saved.number.replaceAll("/", "_")}.pdf`, await genesisDcoPdf(saved)))}>Download challan PDF</button><button className="primary-button" onClick={()=>{setJustSaved(false);setExportDcos([saved]);}}>Export DCO / Ginesys</button></div><p className="genesis-hint">Export options include Ginesys (DCO number, barcode, quantity), detailed reports and barcode + quantity files.</p></section> : null}
    {stockAlert ? <GenesisStockAlert item={stockAlert} onClose={closeStockAlert}/> : null}
    {exportDcos ? <GenesisExportDialog dcos={exportDcos} token={token} justSaved={justSaved} label={exportDcos.length===1?exportDcos[0].destination:"Selected DCOs"} onClose={()=>{setExportDcos(null);setJustSaved(false);}}/> : null}
    {!draft ? <GenesisRegister token={token} refresh={refreshRegister} onOpen={data=>{setSaved(data);setHistory(null);}} /> : null}
    {history && !draft ? <section className="panel"><div className="genesis-heading"><h2>DCO activity history</h2><button className="ghost-button" onClick={()=>setHistory(null)}>Close history</button></div><div className="genesis-table-scroll"><table><thead><tr><th>Activity</th><th>Time (IST)</th><th>Login ID / Name</th><th>Market</th><th>Revision / Qty.</th><th>Changes</th></tr></thead><tbody>{history.map(event=><tr key={event.id}><td>{event.action}</td><td>{genesisTimestamp(event.at)}</td><td>{event.actorUsername} / {event.actor}</td><td>{event.after.destination}</td><td>{event.after.version} / {event.after.lines.reduce((n,l)=>n+l.quantity,0)}</td><td><details><summary>View item changes</summary><pre>{JSON.stringify({before:event.before?.lines||[],after:event.after.lines,remarksBefore:event.before?.remarks||"",remarksAfter:event.after.remarks},null,2)}</pre></details></td></tr>)}</tbody></table></div></section> : null}
    {!admin ? <GenesisActionTray onHeight={setTrayHeight}
      title={draft?"GP to "+draft.destination:"GP - Delivery challan"}
      detail={draft?lines.length+" products | Qty "+lines.reduce((n,line)=>n+line.quantity,0)+" | "+(selected?"Enter quantity and add item":review?"Review before final save":sync):creating?"Choose a market above, then Start DCO":"Start a new DCO or resume a held one"}
      actions={draft?[
        {label:"Scan",icon:"scan",disabled:frozen,onClick:scanNext},
        {label:"Hold",icon:"hold",disabled:frozen,onClick:()=>void action(hold)},
        {label:"Save draft",icon:"save",disabled:frozen,onClick:()=>void action(async()=>{await flushDraft();setMessage("Draft saved.");})},
        {label:"Back to dashboard",icon:"list",disabled:frozen,onClick:()=>void action(backToDashboard)}
      ]:[
        {label:"Held / Drafts ("+(workspace?.drafts?.length||0)+")",icon:"hold",disabled:busy,onClick:()=>moveTo("genesis-held-dcos")},
        {label:"DCOs / Export",icon:"list",disabled:busy,onClick:()=>moveTo("genesis-register")}
      ]}
      primary={draft?{
        label:retryPending.current?"Retry save":selected?"Add item":review?"Save & Print":"Review DCO",
        icon:selected?"plus":review?"save":"review",
        disabled:busy||(!selected&&!lines.length)||(!retryPending.current&&review&&hasStockShortage),
        onClick:()=>{if(selected){add();return;}void action(review?save:reviewDco);}
      }:{label:creating?"Start DCO":"New DCO",icon:"plus",disabled:busy||!workspace?.dataset||(creating&&!destination),onClick:()=>{if(creating)void action(startDco);else beginDco();}}}
    /> : null}
  </section>;
}
