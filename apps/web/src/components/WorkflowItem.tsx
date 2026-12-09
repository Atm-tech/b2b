import {WorkPage} from './WorkPage';
import {useScannedBillWork,useScannedBillTarget} from './BillActionScope';
import {useOperationsClient} from '../app/operationsClient';
import {publishWorkflowState,requestWorkflowPoll,subscribeWorkflowState} from '../app/workflowPolling';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {TOKEN_KEY} from '../app/shared';
import {rememberWorkflow,forgetWorkflow,type WorkflowKey,type WorkflowState} from '../app/workflowChannel';
import {notify} from '../app/feedback';
export function WorkflowItem({kind,id,label,children,workPage=false,onOpenWork}:{kind:string;id:string;label?:string;children:ReactNode;workPage?:boolean;onOpenWork?:()=>void}){
 const {api}=useOperationsClient();
 const scanTarget=useScannedBillTarget(),scanned=useScannedBillWork(id),attempted=useRef('');
 const [pageOpen,setPageOpen]=useState(false),openCallback=useRef(onOpenWork);openCallback.current=onOpenWork;const pageAttempt=useRef(''),pageIntent=useRef(scanTarget);
 useEffect(()=>{if(!scanned){pageAttempt.current='';attempted.current='';}},[scanned]);
 const enterPage=()=>{openCallback.current?.();setPageOpen(true);};
 const [state,setState]=useState<WorkflowState|null>(null),[opened,setOpened]=useState<number|null>(null),[busy,setBusy]=useState(false),[reason,setReason]=useState(''),[scanError,setScanError]=useState(''),[history,setHistory]=useState<{previous_channel:string;channel:string;version:number;reason:string;actor_name:string;created_at:string}[]|null>(null);
 const key:WorkflowKey={kind,id};const token=window.localStorage.getItem(TOKEN_KEY)||'';
 const surface=useRef<HTMLElement|null>(null),intersects=useRef(true),openedRef=useRef(opened);openedRef.current=opened;
 const apply=useCallback((data:WorkflowState)=>{setScanError('');setState(data);if(data.channel==='App'&&data.ownedByMe!==false){rememberWorkflow(data);setOpened(data.version);}else if(openedRef.current!==null){forgetWorkflow({kind,id:data.id});setOpened(null);window.dispatchEvent(new window.CustomEvent('workflow-channel-reset',{detail:{kind,id:data.id}}));}},[kind,id]);
 const load=useCallback(async()=>{const {data}=await api.post<WorkflowState>('/workflow-channel/state',{kind,id},{headers:{authorization:'Bearer '+token}});apply(data);},[kind,id,token,apply]);
 useEffect(()=>{
  const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(items=>{intersects.current=items.some(item=>item.isIntersecting);if(intersects.current)requestWorkflowPoll();});
  if(surface.current)observer?.observe(surface.current);
  const stop=subscribeWorkflowState(api,{kind,id},token,{receive:apply,visible:()=>intersects.current&&!surface.current?.closest('[hidden]')});
  return()=>{stop();observer?.disconnect();};
 },[kind,id,token,apply]);
 useEffect(()=>{const reset=(event:Event)=>{const key=(event as CustomEvent).detail;if(key.kind===kind&&(key.id===id||key.id===state?.id))setOpened(null);};window.addEventListener('workflow-channel-reset',reset);return()=>window.removeEventListener('workflow-channel-reset',reset);},[kind,id,state?.id]);
 async function open(takeover=false){if(busy)return;setBusy(true);try{const {data}=await api.post<WorkflowState>('/workflow-channel/'+(takeover?'takeover':'select'),{...key,channel:'App',version:state?.version,reason},{headers:{authorization:'Bearer '+token}});rememberWorkflow(data);if(takeover)window.dispatchEvent(new window.CustomEvent('workflow-channel-reset',{detail:key}));publishWorkflowState({...data,whatsappUrl:state?.whatsappUrl},token);setState({...data,whatsappUrl:state?.whatsappUrl});setOpened(data.version);if(workPage)enterPage();setReason('');notify(takeover?'Taken over in App. Recheck the saved work before continuing.':'Opened in App.','success');}catch(e:any){notify(e.response?.data?.message||e.message||'Unable to open work.','error');void load().catch(()=>{});}finally{setBusy(false);}}
 // A scanned job must not wait for the background queue batch (or fail silently with it).
 useEffect(()=>{if(!scanned)return;let live=true;setScanError('');void load().catch((e:any)=>{if(live)setScanError(e.response?.data?.message||e.message||'Unable to open this scanned job. Retry.');});return()=>{live=false;};},[scanned,load,scanTarget]);
 useEffect(()=>{if(!scanned||!state||state.channel||busy)return;const key=kind+'|'+id+'|'+state.version;if(attempted.current===key)return;attempted.current=key;void open();},[scanned,state?.channel,state?.version,busy,kind,id]);
 async function openWhatsApp(){
  if(busy||!state?.whatsappUrl)return;
  const url=state.whatsappUrl,popup=window.open('','_blank');if(popup)popup.opener=null;
  setBusy(true);
  try{
   const {data}=await api.post<WorkflowState>('/workflow-channel/'+(state.channel==='App'?'takeover':'select'),{...key,channel:'WhatsApp',version:state.version,reason:'Switched to WhatsApp using Open in WhatsApp.'},{headers:{authorization:'Bearer '+token}});
   forgetWorkflow(key);publishWorkflowState({...data,whatsappUrl:url},token);setOpened(null);setState({...data,whatsappUrl:url});window.dispatchEvent(new window.CustomEvent('workflow-channel-reset',{detail:key}));
   if(popup)popup.location.replace(url);else window.location.assign(url);
  }catch(e:any){popup?.close();notify(e.response?.data?.message||e.message||'Unable to open WhatsApp.','error');void load().catch(()=>{});}finally{setBusy(false);}
 }
 const active=opened!==null&&state?.channel==='App'&&state.ownedByMe!==false&&opened===state.version;
 useEffect(()=>{if(!workPage||!scanned||!active)return;const key=kind+'|'+id+'|'+opened;if(pageAttempt.current===key&&pageIntent.current===scanTarget)return;pageAttempt.current=key;pageIntent.current=scanTarget;enterPage();},[workPage,scanned,active,kind,id,opened,scanTarget]);
 useEffect(()=>{if(!scanned||!active||workPage)return;const frame=window.requestAnimationFrame(()=>{const action=surface.current?.querySelector<HTMLElement>('[data-bill-work-form]')||surface.current?.querySelector<HTMLElement>('[data-bill-action-body]');action?.scrollIntoView?.({block:'start',behavior:'auto'});action?.focus({preventScroll:true});});return()=>window.cancelAnimationFrame(frame);},[scanned,active,id,opened,workPage]);
 return <section ref={surface} className="workflow-item" data-workflow-id={id}><div className="workflow-channel-bar"><div><strong>{label||id}</strong>{label?<small>{id}</small>:null}<small>{state?.channel?'Open in '+state.channel:'Choose where to work'}{state?.actor_name?' / '+state.actor_name:''}</small></div>{!active?<button type="button" className="ghost-button" disabled={busy||!state||state.channel==='WhatsApp'} onClick={()=>void open()}>Open in App</button>:<>{workPage?<button type="button" className="primary-button" onClick={enterPage}>Open work page</button>:<span className="status-pill">Working in App</span>}</>}{state?.whatsappUrl?<a className="ghost-button" href={state.whatsappUrl} target="_blank" rel="noreferrer" aria-disabled={busy} onClick={event=>{event.preventDefault();void openWhatsApp();}}>Open in WhatsApp</a>:null}</div>
 <details className="workflow-takeover"><summary onClick={()=>{if(history===null)void api.post<{events:NonNullable<typeof history>}>('/workflow-channel/history',key,{headers:{authorization:'Bearer '+token}}).then(({data})=>setHistory(data.events)).catch(()=>notify('Unable to load takeover history.','error'));}}>Channel history</summary>{history?.map((event,index)=><p key={index}>{event.previous_channel||'Unselected'} ? {event.channel} / {event.actor_name} / {new Date(event.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST<br/>{event.reason}</p>)}</details>
 {state?.channel?<details className="workflow-takeover"><summary>Reset &amp; take over in App</summary><p>Saved quantities, payments, proof and approvals stay recorded. The old channel's unfinished screen/session will stop working.</p><label>Reason<input value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" className="ghost-button" disabled={busy||!reason.trim()} onClick={()=>void open(true)}>Reset &amp; take over</button></details>:null}
 {scanned&&scanError?<div className="message error" role="alert">{scanError}<button type="button" className="ghost-button" disabled={busy} onClick={()=>{setScanError('');void load().catch((e:any)=>setScanError(e.response?.data?.message||e.message||'Unable to open this scanned job. Retry.'));}}>Retry scanned job</button></div>:null}
 {active?workPage?<WorkPage open={pageOpen} title={({'warehouse-so':'Picking / dispatch','warehouse-po':'Receive goods / GRC','warehouse-dco':'DCO handover','delivery-dco':'Delivery job'} as Record<string,string>)[kind]||label||'Job'} reference={id} onBack={()=>{setPageOpen(false);window.dispatchEvent(new CustomEvent('bconnect-work-page-back'));}}><div key={opened} data-bill-action-body tabIndex={-1}>{children}</div></WorkPage>:<div key={opened} data-bill-action-body tabIndex={-1}>{children}</div>:<div className="workflow-locked-preview">{state?.channel==='WhatsApp'?'This work is active in WhatsApp. Open it there or reset and take over here.':'Select Open in App to continue this work item.'}</div>}</section>;
}
export function WorkflowBlockedDialog(){const [item,setItem]=useState<WorkflowState|null>(null);useEffect(()=>{const listener=(e:Event)=>setItem((e as CustomEvent).detail);window.addEventListener('workflow-channel-blocked',listener);return()=>window.removeEventListener('workflow-channel-blocked',listener);},[]);return item?<div className="workflow-modal-backdrop"><div className="workflow-modal-card" role="dialog" aria-modal="true" aria-label="Work is open in WhatsApp" onKeyDown={e=>{if(e.key==='Escape')setItem(null);}}><button autoFocus className="ghost-button" onClick={()=>setItem(null)}>Close</button><WorkflowItem kind={item.kind} id={item.id}><p>Takeover completed. Close this message and reopen the item to reload its saved state.</p></WorkflowItem></div></div>:null;}
