import {useEffect,useRef,useState} from 'react';
import {api,formatDateTimeIst} from '../../app/shared';
import {notify} from '../../app/feedback';
import './sm-approvals.css';
export type SMApproval={id:string;type:string;reference:string;requester:string;reason:string;created_at:string};
type Report={total:number;latest:string|null;counts:Record<string,number>;items:SMApproval[];page:number;pageSize:number};
export function SMApprovalNotifications({token,userId,onOpen,onAlert}:{token:string;userId:number;onOpen:(item:SMApproval)=>void;onAlert:(text:string)=>void}){
 const [report,setReport]=useState<Report|null>(null),[open,setOpen]=useState(false),[page,setPage]=useState(1),[version,setVersion]=useState(0),[error,setError]=useState('');
 const baseline=useRef<{latest:string|null;total:number}|null>(null);
 const alert=useRef(onAlert);alert.current=onAlert;
 useEffect(()=>{
  let active=true,inFlight=false;const controller=new AbortController();
  const storageKey='sm-approval-alert:'+userId;
  async function load(){if(inFlight||document.visibilityState==='hidden'||navigator.onLine===false)return;inFlight=true;
   try{const {data}=await api.get<Report>('/sales-controls/approval-notifications',{params:{page},headers:{authorization:'Bearer '+token},signal:controller.signal});if(!active)return;
    setReport(data);setError('');if(page>1&&(page-1)*10>=data.total)setPage(1);
    let previous=baseline.current;try{if(!previous)previous=JSON.parse(window.sessionStorage.getItem(storageKey)||'null');}catch{}
    if(data.total>0&&(!previous||(data.latest&&(!previous.latest||Date.parse(data.latest)>Date.parse(previous.latest)))||data.total>previous.total)){
     const text=Object.entries(data.counts).map(([type,count])=>`${type}: ${count}`).join(' · ');
     notify('SM approvals pending — '+text,'info',{scope:null});alert.current(text);
    }
    baseline.current={latest:data.latest,total:data.total};try{window.sessionStorage.setItem(storageKey,JSON.stringify(baseline.current));}catch{}
   }catch{if(active&&!controller.signal.aborted)setError('Unable to refresh approvals.');}finally{inFlight=false;}
  }
  void load();const timer=window.setInterval(()=>void load(),30000);
  const wake=()=>void load();document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake);
  const interceptor=api.interceptors.response.use(response=>{const config=response.config;if(['post','patch'].includes(String(config.method))&&/\/decision$|\/decide$|\/submit$|\/sales-controls\/requests$|\/sales-return-transfers$|\/collection-desk\/reports$/.test(String(config.url)))void load();return response;});
  return()=>{active=false;controller.abort();clearInterval(timer);api.interceptors.response.eject(interceptor);document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake);};
 },[token,userId,page,version]);
 return <div className="sm-approval-bell"><button type="button" className="ghost-button" aria-expanded={open} aria-label={`SM approvals: ${report?.total||0} pending`} onClick={()=>setOpen(value=>!value)}>Approvals <strong>{report?.total||0}</strong></button>
  {open?<section className="sm-approval-inbox" aria-label="SM approval inbox"><div className="section-heading"><h3>Pending approvals · {report?.total||0}</h3><button className="ghost-button" onClick={()=>setOpen(false)}>Close</button></div>
   <button className="ghost-button" onClick={()=>setVersion(value=>value+1)}>Refresh approvals</button>{error?<p role="alert">{error}</p>:null}
   {!report?<p>Loading approvals...</p>:!report.total?<p>No approvals pending.</p>:report.items.map(item=><article key={item.type+item.id}><strong>{item.type} · {item.reference}</strong><p>{item.requester} · {item.reason}</p><small>{formatDateTimeIst(item.created_at)}</small><button className="primary-button" onClick={()=>{onOpen(item);setOpen(false);}}>Review request</button></article>)}
   {report&&report.total>10?<nav aria-label="Approval pages"><button disabled={page===1} onClick={()=>setPage(value=>value-1)}>Previous</button><span>Page {page} of {Math.ceil(report.total/10)}</span><button disabled={page*10>=report.total} onClick={()=>setPage(value=>value+1)}>Next</button></nav>:null}
  </section>:null}
 </div>;
}
