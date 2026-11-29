import {useEffect,useState} from 'react';
import type {AppUser,OwnerReport,OwnerTab,OwnerOrder,OwnerDelay,OwnerPerformance,OwnerCompletion} from '@aapoorti-b2b/domain';
import {api,formatMoney,formatDateTimeIst,indiaDateKey} from '../../app/shared';
import {useFeedbackState} from '../../app/feedback';
import {SidebarVectorIcon} from '../../components/navigation';
import './owner.css';
const tabs:{id:OwnerTab;label:string;icon:string}[]=[{id:'home',label:'Home',icon:'Overview'},{id:'purchase',label:'Purchase',icon:'Purchase'},{id:'sales',label:'Sales',icon:'Sales'},{id:'delays',label:'Delays',icon:'SalesStatus'},{id:'team',label:'Role performance',icon:'SalesAnalytics'}];
export function OwnerDashboard({token,user,onLogout}:{token:string;user:AppUser;onLogout:()=>void}){
 const today=indiaDateKey(),[tab,setTab]=useState<OwnerTab>('home');
 const [range,setRange]=useState({from:today.slice(0,8)+'01',to:today}),[from,setFrom]=useState(range.from),[to,setTo]=useState(range.to);
 const [report,setReport]=useState<OwnerReport|null>(null),[page,setPage]=useState(1),[role,setRole]=useState(''),[pending,setPending]=useState('late'),[query,setQuery]=useState(''),[search,setSearch]=useState('');
 const [refresh,setRefresh]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useFeedbackState('error',{highlight:false});
 useEffect(()=>{if(query.trim()===search)return;const timer=window.setTimeout(()=>{setSearch(query.trim());setPage(1);},300);return()=>clearTimeout(timer);},[query,search]);
 useEffect(()=>{let active=true;const controller=new AbortController();setLoading(true);setError('');void api.get<OwnerReport>('/owner/dashboard',{headers:{authorization:'Bearer '+token},params:{...range,tab,page,role,pending,search},signal:controller.signal}).then(({data})=>{if(active)setReport(data);}).catch(e=>{if(active&&!controller.signal.aborted)setError(e.response?.data?.message||(e.code==='ERR_NETWORK'?'Connection interrupted. Reconnect or press Refresh to update. Any visible figures are from the last successful load.':'Unable to load business overview.'));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;controller.abort();};},[token,range,tab,page,role,pending,search,refresh]);
 useEffect(()=>{const timer=window.setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false&&!loading)setRefresh(n=>n+1);},60000);return()=>clearInterval(timer);},[loading]);
 useEffect(()=>{const reconnect=()=>setRefresh(n=>n+1);window.addEventListener('online',reconnect);return()=>window.removeEventListener('online',reconnect);},[]);
 function open(value:OwnerTab){setTab(value);setPage(1);setRole('');setQuery('');setSearch('');setReport(null);}
 function period(from:string,to:string){setFrom(from);setTo(to);setRange({from,to});setPage(1);}
 const visible=report?.tab===tab?report:null,s=visible?.summary;
 return <main className="owner-shell">
  <header className="owner-header"><div><span className="owner-brand">B CONNECT / OWNER</span><h1>{user.fullName||'MASTER'}</h1></div><div className="owner-header-actions"><button type="button" className="ghost-button" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Refresh</button><button type="button" className="ghost-button" onClick={onLogout}>Logout</button></div></header>
  <section className="owner-period" aria-label="Reporting period"><div className="owner-presets"><button type="button" className="ghost-button" onClick={()=>period(today,today)}>Today</button><button type="button" className="ghost-button" onClick={()=>period(today.slice(0,8)+'01',today)}>This month</button></div><form onSubmit={e=>{e.preventDefault();period(from,to);}}><label>From<input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" required min={from} value={to} onChange={e=>setTo(e.target.value)}/></label><button className="primary-button" type="submit" disabled={loading||from>to}>Apply</button></form></section>
  <section className="owner-content" aria-busy={loading}>
   <div className="owner-section-title"><h2>{tabs.find(t=>t.id===tab)?.label}</h2>{visible?<span>Updated {formatDateTimeIst(visible.asOf)}</span>:null}</div>
   {error?<p role="alert" className="message error">{error}</p>:null}{loading?<p role="status" className="owner-loading">{visible?'Updating figures...':'Loading business figures...'}</p>:null}
   {s&&tab==='home'?<>
    <p className="owner-home-key" aria-label="Home color guide"><span className="info">Blue: activity</span><span className="good">Green: completed / clear</span><span className="watch">Amber: pending</span><span className="low">Red: overdue / low completion</span><span className="empty">Grey: no activity</span></p>
    <div className="owner-kpis"><Kpi label="Purchase orders" value={String(s.purchases)} detail={formatMoney(s.purchaseValue)} tone={s.purchases?'info':'empty'} status={s.purchases?'Orders booked':'No activity'} onClick={()=>open('purchase')}/><Kpi label="Sales orders" value={String(s.sales)} detail={formatMoney(s.salesValue)+' billed'} tone={s.sales?'info':'empty'} status={s.sales?'Orders booked':'No activity'} onClick={()=>open('sales')}/><Kpi label="Verified collections" value={formatMoney(s.verifiedCollections)} detail="Receipts recorded in selected period" tone={s.verifiedCollections?'good':'empty'} status={s.verifiedCollections?'Verified receipts':'No verified receipts'}/><Kpi label="Delayed cases" value={String(s.delayedCases)} detail="Current work over one working day" tone={s.delayedCases?'low':'good'} status={s.delayedCases?'Action required':'No overdue cases'} onClick={()=>open('delays')}/></div>
    <CompletionOverview rows={visible?.completion||[]}/><h3>Current pending work</h3><p className="owner-chart-note">Current balances and pending counts across all dates. Amber indicates pending work; it does not by itself mean overdue.</p><div className="owner-backlog">
     <BacklogMetric label="Customer outstanding" value={formatMoney(s.pendingCollection)} pending={s.pendingCollection}/>
     <BacklogMetric label="Supplier outstanding" value={formatMoney(s.pendingSupplier)} pending={s.pendingSupplier}/>
     <BacklogMetric label="SO fulfilment pending" value={String(s.pendingDeliveries)} pending={s.pendingDeliveries}/>
     <BacklogMetric label="PO receipt pending" value={String(s.pendingReceipts)} pending={s.pendingReceipts}/>
     <BacklogMetric label="Receipts to verify" value={String(s.unverifiedReceipts)} pending={s.unverifiedReceipts}/>
     <div className={'owner-health-card '+(s.verifiedSupplierPayments?'good':'empty')}><span>Verified supplier payments</span><strong>{formatMoney(s.verifiedSupplierPayments)}</strong><small>{s.verifiedSupplierPayments?'Verified payments in selected period':'No verified payments in selected period'}</small></div>
    </div>
   </>:null}
   {tab!=='home'?<><div className="owner-filters"><label>Find records<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Reference, party or person"/></label>{tab==='delays'?<label>Pending work<select value={pending} onChange={e=>{setPending(e.target.value);setPage(1);}}><option value="late">Over one working day</option><option value="all">All pending</option></select></label>:null}{tab==='team'?<label>Role<select value={role} onChange={e=>{setRole(e.target.value);setPage(1);}}><option value="">All roles</option>{['Purchaser','Sales','Warehouse','Delivery Manager','In Delivery','Delivery','Collection','Accounts'].map(r=><option key={r}>{r}</option>)}</select></label>:null}</div>
    {visible?<><p className="owner-record-count">{tab==='delays'?'Current work across all dates':`${visible.from} to ${visible.to}`} / {visible.total} records</p>
     {tab==='purchase'||tab==='sales'?<OrderTable rows={visible.items as OwnerOrder[]} side={tab}/>:tab==='delays'?<DelayTable rows={visible.items as OwnerDelay[]}/>:<TeamTable rows={visible.items as OwnerPerformance[]}/>}
     {!visible.items.length?<p className="owner-empty">No matching records.</p>:null}
     {visible.total>10?<nav className="table-pagination" aria-label="Owner record pages"><span>Page {visible.page} of {Math.ceil(visible.total/10)}</span><div><button className="ghost-button" disabled={loading||visible.page===1} onClick={()=>setPage(1)}>First</button><button className="ghost-button" disabled={loading||visible.page===1} onClick={()=>setPage(visible.page-1)}>Previous</button><button className="ghost-button" disabled={loading||visible.page*10>=visible.total} onClick={()=>setPage(visible.page+1)}>Next</button><button className="ghost-button" disabled={loading||visible.page*10>=visible.total} onClick={()=>setPage(Math.ceil(visible.total/10))}>Last</button></div></nav>:null}
    </>:null}
   </>:null}
  </section>
  <nav className="owner-dock" aria-label="Owner navigation">{tabs.map(t=><button type="button" key={t.id} aria-current={tab===t.id?'page':undefined} className={tab===t.id?'active':''} onClick={()=>open(t.id)}><SidebarVectorIcon view={t.icon}/><span>{t.label}</span></button>)}</nav>
 </main>;
}
function Kpi({label,value,detail,onClick,tone='info',status}:{label:string;value:string;detail:string;onClick?:()=>void;tone?:string;status:string}){return <button className={'owner-kpi owner-health-card '+tone} type="button" onClick={onClick} disabled={!onClick}><span>{label}</span><strong>{value}</strong><small>{detail}</small><span className="owner-health-label">{status}</span></button>;}
function BacklogMetric({label,value,pending}:{label:string;value:string;pending:number}){const hasPending=pending>0;return <div className={'owner-health-card '+(hasPending?'watch':'good')}><span>{label}</span><strong>{value}</strong><small>{hasPending?'Pending action':'Clear - nothing pending'}</small></div>;}

function OrderTable({rows,side}:{rows:OwnerOrder[];side:string}){return <div className="owner-table"><table><thead><tr>{['Order / date',side==='purchase'?'Supplier':'Customer','Created by','Units',side==='purchase'?'Received':'Verified payment',side==='purchase'?'Purchase value':'Billed value','Pending','Status'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.reference}><td><strong>{r.reference}</strong><small>{formatDateTimeIst(r.createdAt)}</small></td><td>{r.party}</td><td>{r.owner}</td><td>{r.quantity}</td><td>{side==='purchase'?r.received:formatMoney(r.verified)}</td><td>{formatMoney(side==='purchase'?r.goodsValue:r.bill)}</td><td>{formatMoney(r.pending)}</td><td>{r.status}</td></tr>)}</tbody></table></div>;}
function DelayTable({rows}:{rows:OwnerDelay[]}){return <div className="owner-table"><table><thead><tr>{['Order / party','Pending action','Responsible role','Assigned person','Working age','Amount'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><strong>{r.reference}</strong><small>{r.party}</small></td><td>{r.reason}</td><td>{r.role}</td><td>{r.owner}</td><td><span className={'pending-age-badge pending-age-'+r.band}>{Math.floor(r.minutes/60)}h {r.minutes%60}m</span></td><td>{r.amount?formatMoney(r.amount):'-'}</td></tr>)}</tbody></table></div>;}
function TeamTable({rows}:{rows:OwnerPerformance[]}){return <div className="owner-table"><table><thead><tr>{['Role','Person','Recorded activity','Count','Units','Recorded value'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.role+r.username+r.name+r.metric}><td>{r.role}</td><td>{r.name}<small>{r.username}</small></td><td>{r.metric}</td><td>{r.completed}</td><td>{r.quantity||'-'}</td><td>{r.value?formatMoney(r.value):'-'}</td></tr>)}</tbody></table></div>;}

function completionTone(percent:number|null){return percent===null?'empty':percent>=90?'good':percent>=60?'watch':'low';}
function CompletionOverview({rows}:{rows:OwnerCompletion[]}){
 if(!rows.length)return null;
 return <section className="owner-completion" aria-label="Completion and efficiency">
  <h3>Order completion</h3><p className="owner-chart-note">Current status of orders created in the selected period. Payment completion requires full verified payment.</p>
  <div className="owner-completion-charts">{rows.map(r=><article key={r.stage} className={'owner-completion-card '+completionTone(r.percent)}>
   <div className="owner-completion-heading"><h4>{r.stage}</h4><strong>{r.percent===null?'N/A':r.percent.toFixed(1)+'%'}</strong></div>
   <div className="owner-completion-track" role="img" aria-label={`${r.stage}: ${r.completed} completed, ${r.pending-r.overdue} pending within one working day, ${r.overdue} overdue, out of ${r.total}`}>
    <span className="complete" style={{width:(r.total?r.completed/r.total*100:0)+'%'}}/><span className="pending" style={{width:(r.total?(r.pending-r.overdue)/r.total*100:0)+'%'}}/><span className="overdue" style={{width:(r.total?r.overdue/r.total*100:0)+'%'}}/>
   </div><small>{r.total?`${r.completed} of ${r.total} completed / ${r.pending} pending`:'No eligible orders in this period'}</small>
  </article>)}</div>
  <p className="owner-chart-legend"><span className="complete">Green: completed</span><span className="pending">Amber: pending within one working day</span><span className="overdue">Red: overdue</span></p>
  <h3>Efficiency matrix</h3><p className="owner-chart-note">Completion = completed orders / eligible orders. Overdue = pending for more than 8 working hours (11 AM to 7 PM IST daily), measured from order creation.</p>
  <div className="owner-table"><table><thead><tr>{['Stage','Eligible','Completed','Pending','Overdue','Completion','Status'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.stage}><td>{r.stage}</td><td>{r.total}</td><td className={r.completed?'owner-cell-good':''}>{r.completed}</td><td className={r.pending?'owner-cell-watch':'owner-cell-good'}>{r.pending}</td><td className={r.overdue?'owner-cell-low':'owner-cell-good'}>{r.overdue}</td><td>{r.percent===null?'N/A':r.percent.toFixed(1)+'%'}</td><td><span className={'owner-efficiency-status '+completionTone(r.percent)}>{r.percent===null?'No activity':r.percent>=90?'On track':r.percent>=60?'Watch':'Needs attention'}</span></td></tr>)}</tbody></table></div>
  <p className="owner-chart-note">Status thresholds: green at least 90%, amber 60 to 89.9%, red &lt;60%. These figures show order completion, not individual staff productivity.</p>
 </section>;
}
