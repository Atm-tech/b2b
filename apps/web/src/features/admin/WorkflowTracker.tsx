import {useEffect,useRef,useState} from 'react';
import type {WorkflowStop,WorkflowTrack,WorkflowSearchResult} from '@aapoorti-b2b/domain';
import {api,formatDateTimeIst,formatMoney} from '../../app/shared';
import {useFeedbackState} from '../../app/feedback';
import {Panel} from '../../components/ui';
import {PaginatedList} from '../../components/PaginatedList';
import {CopyOrderReference} from '../../components/CopyOrderReference';

const labels:Record<WorkflowStop['state'],string>={complete:'Complete',current:'Action due',waiting:'Upcoming',partial:'Partial',blocked:'Blocked',unknown:'Review evidence','not-required':'Not required'};
export function WorkflowTracker({token}:{token:string}){
 const [reference,setReference]=useState(''),[side,setSide]=useState('Auto');
 const [lookup,setLookup]=useState<{reference:string;side:string}|null>(null),[refresh,setRefresh]=useState(0);
 const [report,setReport]=useState<WorkflowTrack|null>(null),[loading,setLoading]=useState(false),[error,setError]=useFeedbackState('error',{highlight:false});
 const [laneId,setLaneId]=useState('goods'),[stopId,setStopId]=useState('');
 const [searchOpen,setSearchOpen]=useState(false),[searchPage,setSearchPage]=useState(1),[matches,setMatches]=useState<WorkflowSearchResult|null>(null),[searching,setSearching]=useState(false),[searchError,setSearchError]=useState('');
 const searchArea=useRef<HTMLDivElement>(null),matchArea=useRef<HTMLDivElement>(null);
 function track(value:string,type:string){setReference(value);setSearchOpen(false);setReport(null);setLaneId('goods');setStopId('');setLookup({reference:value,side:type});}
 useEffect(()=>{
  if(!searchOpen||reference.trim().length<2){setSearching(false);return;}
  let active=true;const abort=new AbortController();setSearching(true);setSearchError('');
  const timer=window.setTimeout(()=>{void api.get<WorkflowSearchResult>('/admin/workflow-tracker/search',{params:{q:reference.trim(),side,page:searchPage},headers:{authorization:'Bearer '+token},signal:abort.signal}).then(({data})=>{if(active){setMatches(data);if(!data.items.length&&searchPage>1)setSearchPage(1);}}).catch(e=>{if(active){setMatches(null);setSearchError(e.response?.data?.message||'Unable to search orders.');}}).finally(()=>{if(active)setSearching(false);});},250);
  return()=>{active=false;window.clearTimeout(timer);abort.abort();};
 },[reference,side,searchPage,searchOpen,token]);
 useEffect(()=>{if(!searchOpen)return;const close=(e:PointerEvent)=>{if(!searchArea.current?.contains(e.target as Node))setSearchOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[searchOpen]);
 useEffect(()=>{
  if(!lookup)return;let active=true;const abort=new AbortController();setLoading(true);setError('');
  void api.get<WorkflowTrack>('/admin/workflow-tracker',{params:lookup,headers:{authorization:'Bearer '+token},signal:abort.signal}).then(({data})=>{if(active)setReport(data);}).catch(e=>{if(active){setReport(null);setError(e.response?.data?.message||'Unable to load workflow.');}}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;abort.abort();};
 },[token,lookup,refresh]);
 useEffect(()=>{if(!lookup)return;const timer=window.setInterval(()=>{if(document.visibilityState==='visible')setRefresh(n=>n+1);},30000);return()=>clearInterval(timer);},[lookup]);
 const lane=report?.lanes.find(l=>l.id===laneId)||report?.lanes[0];
 const selected=lane?.stops.find(s=>s.id===stopId)||lane?.stops.find(s=>['current','partial','blocked','unknown'].includes(s.state))||lane?.stops[0];
 return <Panel title="Workflow tracker" eyebrow="Admin">
  <div ref={searchArea} className="workflow-search-area" onKeyDown={e=>{if(e.key==='Escape')setSearchOpen(false);}}><form className="workflow-tracker-search" onSubmit={e=>{e.preventDefault();const value=reference.trim();if(!value)return;const exact=matches?.items.find(m=>m.reference.toLowerCase()===value.toLowerCase());if(exact)track(exact.reference,exact.side);else if(/^(?:SO|PO|SCART|PCART)[-_\d]/i.test(value))track(value,side);else if(matches?.total===1&&matches.page===1&&!searching)track(matches.items[0].reference,matches.items[0].side);else setSearchOpen(true);}}>
   <label>Dealer / SO / PO<input type="search" autoComplete="off" value={reference} onFocus={()=>{if(reference.trim().length>=2)setSearchOpen(true);}} onChange={e=>{setReference(e.target.value);setSearchOpen(true);setSearchPage(1);setMatches(null);}} onKeyDown={e=>{if(e.key==='ArrowDown'){const first=matchArea.current?.querySelector<HTMLButtonElement>('[data-track-choice]');if(first){e.preventDefault();first.focus();}}}} placeholder="Dealer name or last 4 digits of SO / PO" required minLength={2} maxLength={160}/></label>
   <label>Order type<select value={side} onChange={e=>{setSide(e.target.value);setSearchPage(1);setMatches(null);setSearchOpen(true);}}><option value="Auto">Auto detect</option><option value="Sales">Sales order</option><option value="Purchase">Purchase order</option></select></label>
   <button type="submit" className="primary-button" disabled={loading}>Track order</button>
   {lookup?<button type="button" className="ghost-button" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Refresh</button>:null}
  </form>
  {searchOpen&&reference.trim().length>=2?<section className="workflow-search-matches" aria-label="Matching orders"><div className="workflow-matches-heading"><strong>Matching orders{matches?' ('+matches.total+')':''}</strong><button type="button" className="ghost-button" onClick={()=>setSearchOpen(false)}>Close</button></div>{searching?<p role="status">Searching...</p>:null}{searchError?<p role="alert">{searchError}</p>:null}<div ref={matchArea} className="workflow-match-list">{matches?.items.map(hit=><div className="workflow-match-row" key={hit.side+hit.reference}><button type="button" className="workflow-match-choice" data-track-choice onClick={()=>track(hit.reference,hit.side)} onKeyDown={e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;const buttons=[...(matchArea.current?.querySelectorAll<HTMLButtonElement>('[data-track-choice]')||[])],index=buttons.indexOf(e.currentTarget);e.preventDefault();buttons[(index+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length]?.focus();}}><strong>{hit.party}</strong><CopyOrderReference value={hit.reference} showButton={false}/><small>{hit.side==='Sales'?'SO':'PO'} · {formatDateTimeIst(hit.createdAt)} · {hit.statuses.join(' / ')}</small></button><CopyOrderReference value={hit.reference} showNumber={false}/></div>)}</div>{!searching&&matches&&!matches.items.length?<p>No matching SO / PO.</p>:null}{matches&&matches.total>10?<nav className="table-pagination" aria-label="Matching order pages"><span>Page {matches.page} / {Math.ceil(matches.total/10)}</span><div><button type="button" className="ghost-button" disabled={searching||searchPage<=1} onClick={()=>setSearchPage(p=>p-1)}>Previous</button><button type="button" className="ghost-button" disabled={searching||searchPage*10>=matches.total} onClick={()=>setSearchPage(p=>p+1)}>Next</button></div></nav>:null}</section>:null}</div>
  {error?<p role="alert" className="message error">{error}</p>:null}
  {loading?<p role="status">{report?'Updating workflow...':'Finding order and evidence...'}</p>:null}
  {!report&&!loading&&!error?<div className="empty-card">Enter an SO or PO number.</div>:null}
  {report&&lane&&selected?<div className="workflow-tracker-result">
   <header className="workflow-order-header"><div><span className="eyebrow">{report.side==='Sales'?'Sales order':'Purchase order'}</span><h3><CopyOrderReference value={report.reference}/></h3><p>{report.party}</p><small>{report.warehouses.join(' / ')} · Created {formatDateTimeIst(report.createdAt)}</small></div><div className="workflow-order-status"><strong>{report.cancelled?'Cancelled':report.statuses.join(' / ')}</strong><small>Updated {formatDateTimeIst(report.asOf)}</small><span className="workflow-cohort">Flow cohort: {report.cohort}</span></div></header>
   <div className="workflow-lane-tabs" role="group" aria-label="Workflow route">{report.lanes.map(l=><button key={l.id} type="button" aria-pressed={lane.id===l.id} className={lane.id===l.id?'primary-button':'ghost-button'} onClick={()=>{setLaneId(l.id);setStopId('');}}>{l.title}{report.nextActions.some(a=>a.laneId===l.id)?<span className="workflow-action-count">{report.nextActions.filter(a=>a.laneId===l.id).length}</span>:null}</button>)}</div>
   {lane.id==='money'?<dl className="workflow-money-summary"><div><dt>Current bill</dt><dd>{formatMoney(report.amounts.bill)}</dd></div><div><dt>Submitted / verified</dt><dd>{formatMoney(report.amounts.submitted)}</dd></div><div><dt>Accounts verified</dt><dd>{formatMoney(report.amounts.verified)}</dd></div><div><dt>Ledger pending</dt><dd>{report.amounts.ledgerPending===null?'No ledger record':formatMoney(report.amounts.ledgerPending)}</dd></div></dl>:null}
   <div className="workflow-metro-scroll"><ol className="workflow-metro" aria-label={lane.title}>{lane.stops.map((s,index)=><li key={s.id} className={'workflow-station state-'+s.state+(s.id===selected.id?' is-selected':'')}><button type="button" onClick={()=>setStopId(s.id)} aria-pressed={s.id===selected.id} aria-label={`${s.title}: ${labels[s.state]}. ${s.role}`}><span className="workflow-station-dot" aria-hidden="true">{s.state==='complete'?'✓':s.state==='not-required'?'–':index+1}</span><strong>{s.title}</strong><span className="workflow-stage-state">{labels[s.state]}</span><small>{s.role}</small></button></li>)}</ol></div>
   <section className={'workflow-stop-detail state-'+selected.state} aria-label="Selected milestone"><div className="workflow-stop-heading"><div><span className="eyebrow">Selected milestone</span><h3>{selected.title}</h3></div><span className="status-pill">{labels[selected.state]}</span></div><p>{selected.summary}</p><dl className="workflow-owner"><div><dt>Responsible role</dt><dd>{selected.role}</dd></div><div><dt>Assigned owner</dt><dd>{selected.owner}</dd></div><div><dt>Next milestone</dt><dd>{selected.nextMilestone?.title||'End of this route'}</dd></div></dl>
    {selected.actions.length?<><h4>Steps to complete</h4><ol className="workflow-action-list">{selected.actions.map(action=><li key={action}>{action}</li>)}</ol></>:null}
    {selected.evidence.length?<details className="workflow-evidence"><summary>Recorded evidence ({selected.evidence.length})</summary><PaginatedList key={selected.id} searchable={false} items={selected.evidence} getKey={e=>e.reference+'-'+e.status} renderItem={e=><div className="workflow-proof"><strong>{e.reference}</strong><span>{e.status}</span>{e.at?<time>{formatDateTimeIst(e.at)}</time>:null}</div>}/></details>:null}
    {report.channels.length?<details className="workflow-evidence"><summary>App / WhatsApp ownership</summary>{report.channels.map(ch=><p key={ch.kind+ch.reference}>{ch.reference} · {ch.channel} · Version {ch.version}</p>)}</details>:null}
   </section>
  </div>:null}
 </Panel>;
}
