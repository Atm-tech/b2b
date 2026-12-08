import {useId,useLayoutEffect,useState,type ReactNode,type SyntheticEvent} from 'react';
import './interactive-chart.css';

/** Shared, local inspection: never changes report filters or posts work. */
export function chartDetail(text:string){return {'data-chart-detail':text,tabIndex:0,'aria-label':text};}
export function InteractiveChart({children,className,as:Tag='article'}:{children:ReactNode;className?:string;as?:'article'|'figure'}){
 const id=useId(),[active,setActive]=useState<Element|null>(null),[detail,setDetail]=useState<string|null>(null);
 useLayoutEffect(()=>{setDetail(active?.isConnected?active.getAttribute('data-chart-detail'):null);},[active,children]);
 function inspect(event:SyntheticEvent){const node=event.target as Element,target=node.closest?.('[data-chart-detail]');if(target&&event.currentTarget.contains(target))setActive(target);}
 return <Tag className={(className||'')+' interactive-chart'} onPointerOver={inspect} onPointerLeave={()=>setActive(null)} onFocus={inspect} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setActive(null);}} onClick={inspect} onKeyDown={event=>{if(event.key==='Escape'){setActive(null);return;}if(event.key==='Enter'||event.key===' '){const target=(event.target as Element).closest('[data-chart-detail]');if(target&&!target.matches('button')){event.preventDefault();inspect(event);}}}}>
  {children}
  {detail&&<div id={id} className="chart-inspection" role="status" aria-live="polite"><span>CHART INSIGHT</span><strong>{detail}</strong><button type="button" aria-label="Close chart insight" onClick={event=>{event.stopPropagation();setActive(null);}}><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" strokeWidth="2"/></svg></button></div>}
 </Tag>;
}
