import {createContext,useContext,useEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
export const WorkPageHome=createContext<{label:string;onHome:()=>void;onRefresh?:()=>void}|null>(null);
/** A job occupies its own browser-history entry; the queue remains mounted with its drafts. */
export function WorkPage({open,title,reference,onBack,children}:{open:boolean;title:string;reference:string;onBack:()=>void;children:ReactNode}){
 const home=useContext(WorkPageHome);
 const host=useRef<HTMLElement|null>(null),back=useRef(onBack);back.current=onBack;
 const entry=useRef('work-'+Math.random().toString(36).slice(2));
 useEffect(()=>{if(!open)return;const current={state:window.history.state,url:window.location.href};window.history.pushState({...current.state as object,bconnectWorkPage:entry.current},'',window.location.pathname+window.location.search+'#work/'+encodeURIComponent(reference));
 const pop=()=>{if(window.history.state?.bconnectWorkPage!==entry.current)back.current();};window.addEventListener('popstate',pop);
 const scrollY=window.scrollY,overflow=document.body.style.overflow;document.body.style.overflow='hidden';
 const siblings=Array.from(document.body.children).filter(el=>el!==host.current?.parentElement&&el instanceof HTMLElement) as HTMLElement[];const inert=siblings.map(el=>[el,el.inert] as const);for(const[el]of inert)el.inert=true;
 const active=document.activeElement;
 const frame=window.requestAnimationFrame(()=>{const target=host.current?.querySelector<HTMLElement>('[data-bill-work-form]')||host.current?.querySelector<HTMLElement>('[data-bill-action-body]')||host.current;target?.focus({preventScroll:true});});
 return()=>{window.removeEventListener('popstate',pop);window.cancelAnimationFrame(frame);document.body.style.overflow=overflow;for(const[el,value]of inert)el.inert=value;if(window.history.state?.bconnectWorkPage===entry.current)window.history.replaceState(current.state,'',current.url);if(active instanceof HTMLElement&&active.isConnected)active.focus({preventScroll:true});if(window.scrollY!==scrollY)window.scrollTo(0,scrollY);};
 },[open,reference]);
 if(!open)return null;
 const close=()=>{if(window.history.state?.bconnectWorkPage===entry.current)window.history.back();else back.current();};
 return createPortal(<div className="job-work-page-root"><main ref={host} className="job-work-page" tabIndex={-1} aria-label={title+' / '+reference}><header className="job-work-page-header"><button type="button" className="ghost-button" onClick={close}>Back to list</button>{<button type="button" className="ghost-button" onClick={()=>{back.current();if(home)home.onHome();else window.dispatchEvent(new CustomEvent('bconnect-work-page-home'));}}>{home?.label||'Module home'}</button>}{home?.onRefresh&&<button type="button" className="ghost-button" onClick={home.onRefresh}>Refresh status</button>}<div><span className="eyebrow">Work page</span><h1>{title}</h1><strong>{reference}</strong></div></header><div className="job-work-page-content">{children}</div></main></div>,document.body);
}
