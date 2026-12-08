import {useOperationsClient} from '../../app/operationsClient';
import {usePendingClock} from "../../components/PendingAge";
import {pendingAge} from "../../utils/pendingAge";
import {useFeedbackState} from "../../app/feedback";
import { useEffect,useState } from 'react';
import { isSalesTeamManager,type AppUser } from '@aapoorti-b2b/domain';
import { Panel,MetricCard,DataTable } from '../../components/ui';
import { formatMoney } from '../../app/shared';
type Member={id:number;username:string;fullName:string;orders:number;bookedValue:number;deliveryPending:number;collectionPending:number;pendingAmount:number;delivered:number;cancelled:number;approvals:number;carts:number};
type Order={reference:string;salesmanId:number;customer:string;createdAt:string;quantity:number;value:number;cancelled:boolean;statuses:string[];deliveryPending:boolean;pendingAmount:number;paidAmount:number};
type Report={summary:Member[];orders:Order[];asOf:string;total:number;page:number;pageSize:number};
export function SalesStatusPage({user,token}:{user:AppUser;token:string}){
 const {api,selectWorkflowInApp}=useOperationsClient();
 const [page,setPage]=useState(1),[search,setSearch]=useState(''),[searchInput,setSearchInput]=useState('');
 const [people,setPeople]=useState<Member[]>([]);
 const manager=isSalesTeamManager(user);const [report,setReport]=useState<Report|null>(null),[person,setPerson]=useState(''),[filter,setFilter]=useState('pending'),[refresh,setRefresh]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useFeedbackState("error",{highlight:false});
 useEffect(()=>{if(searchInput.trim()===search)return;const timer=window.setTimeout(()=>{setSearch(searchInput.trim());setPage(1);},300);return()=>window.clearTimeout(timer);},[searchInput,search]);
 useEffect(()=>{let active=true;const controller=new AbortController();setLoading(true);setError('');void api.get<Report>('/sales-controls/status',{params:{person:person||undefined,page,filter,search},headers:{authorization:'Bearer '+token},signal:controller.signal}).then(({data})=>{if(active){setReport(data);if(!person)setPeople(data.summary);}}).catch(error=>{if(active&&!controller.signal.aborted)setError(error.response?.data?.message||'Unable to load sales status.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;controller.abort();};},[token,person,page,filter,search,refresh]);
 useEffect(()=>{const timer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false&&!loading)setRefresh(n=>n+1);},60000);return()=>clearInterval(timer);},[loading]);
 const now=usePendingClock();
 const sum=(key:keyof Member)=>(report?.summary||[]).reduce((n,row)=>n+Number(row[key]||0),0);
 const rows=report?.orders||[];
 return <Panel title={manager?'SM — Salesperson status':'My sales & pending status'} eyebrow="All recorded orders · B2B Sales">
  <button type="button" className="ghost-button" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Refresh status</button>
  {error?<p className="message error" role="alert">{error}</p>:null}
  {report?<><p className="genesis-hint">Updated {new Date(report.asOf).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>
  <div className="sales-performance-metrics"><MetricCard label="Pending delivery" value={String(sum('deliveryPending'))} tone="pending"/><MetricCard label="Pending collection" value={String(sum('collectionPending'))} tone="pending"/><MetricCard label="Collection balance" value={formatMoney(sum('pendingAmount'))}/><MetricCard label="Pending approvals / carts" value={`${sum('approvals')} / ${sum('carts')}`}/></div>
  {manager?<><div className="sales-person-filter" role="group" aria-label="Salesperson status filter"><button type="button" className={!person?'primary-button':'ghost-button'} aria-pressed={!person} onClick={()=>{setPerson('');setPage(1);}}>All salespeople</button>{people.map(member=><button type="button" key={member.id} className={person===String(member.id)?'primary-button':'ghost-button'} onClick={()=>{setPerson(String(member.id));setPage(1);}}>{member.fullName} ({member.username})</button>)}</div><DataTable headers={['Salesperson','Orders','Sales value','Pending delivery','Pending collection','Collection balance','Delivered / Closed','Cancelled','Approvals','Live carts']} rows={report.summary.map(member=>[member.fullName+' ('+member.username+')',member.orders,formatMoney(member.bookedValue),member.deliveryPending,member.collectionPending,formatMoney(member.pendingAmount),member.delivered,member.cancelled,member.approvals,member.carts])}/></>:null}
  <div className="sales-person-filter" role="group" aria-label="Order status filter">{[{id:'pending',label:'All pending'},{id:'delivery',label:'Delivery pending'},{id:'collection',label:'Collection pending'},{id:'delivered',label:'Delivered / Closed'},{id:'cancelled',label:'Cancelled'},{id:'all',label:'All orders'}].map(item=><button type="button" key={item.id} className={filter===item.id?'primary-button':'ghost-button'} aria-pressed={filter===item.id} onClick={()=>{setFilter(item.id);setPage(1);}}>{item.label}</button>)}</div>
  <label className="operations-queue-search">Find SO or customer<input type="search" value={searchInput} onChange={e=>setSearchInput(e.target.value)} placeholder="SO number or customer name"/></label>
  {loading?<p role="status">Updating this page?</p>:null}
  <div aria-busy={loading}>
  <DataTable rowClassName={row=>{const order=rows.find(o=>o.reference===row[0]);return order&&!order.cancelled&&(order.deliveryPending||order.pendingAmount>0)?pendingAge(order.createdAt,now).className:undefined;}} headers={['SO','Salesperson','Customer','Created (IST)','Status','Quantity','Sales value','Paid','Pending collection','Working age']} rows={rows.map(order=>[order.reference,report.summary.find(member=>member.id===order.salesmanId)?.username||String(order.salesmanId),order.customer,new Date(order.createdAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),order.statuses.join(' / '),order.quantity,formatMoney(order.value),formatMoney(order.paidAmount),formatMoney(order.pendingAmount),!order.cancelled&&(order.deliveryPending||order.pendingAmount>0)?pendingAge(order.createdAt,now).label:'Complete'])}/>
  </div>
  <nav className="table-pagination" aria-label="Sales status pages"><span role="status">{report.total?`${(report.page-1)*10+1}?${Math.min(report.page*10,report.total)}`:'0'} of {report.total} orders</span><div><button type="button" className="ghost-button" disabled={loading||report.page<=1} onClick={()=>setPage(1)}>First</button><button type="button" className="ghost-button" disabled={loading||report.page<=1} onClick={()=>setPage(report.page-1)}>Previous</button><span>Page {report.page} / {Math.max(1,Math.ceil(report.total/10))}</span><button type="button" className="ghost-button" disabled={loading||report.page*10>=report.total} onClick={()=>setPage(report.page+1)}>Next</button><button type="button" className="ghost-button" disabled={loading||report.page*10>=report.total} onClick={()=>setPage(Math.ceil(report.total/10))}>Last</button></div></nav>
  </>:loading?<p role="status">Loading sales and pending status...</p>:null}
 </Panel>;
}
