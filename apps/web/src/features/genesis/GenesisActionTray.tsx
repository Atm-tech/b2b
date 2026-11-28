import { useEffect, useRef, type CSSProperties } from "react";
type TrayAction = { label:string; icon:"scan"|"hold"|"save"|"list"|"plus"|"review"; onClick:()=>void; disabled?:boolean };
function Icon({name}:{name:TrayAction["icon"]}){
  const paths={scan:"M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M8 7v10M11 7v10M15 7v10M18 7v10",hold:"M9 5v14M15 5v14",save:"M4 3h13l4 4v14H3V3h1M7 3v6h10V3M7 21v-8h10v8",list:"M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1",plus:"M12 4v16M4 12h16",review:"M8 4h8l4 4v13H4V4h4M8 12l3 3 6-6"};
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
export function GenesisActionTray({title,detail,actions,primary,onHeight}:{title:string;detail:string;actions:TrayAction[];primary:TrayAction;onHeight:(height:number)=>void}){
  const root=useRef<HTMLElement>(null);
  useEffect(()=>{const element=root.current;if(!element)return;const measure=()=>onHeight(Math.ceil(element.getBoundingClientRect().height));measure();const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();},[onHeight]);
  return <footer ref={root} className={"genesis-action-tray"+(actions.length===2?" genesis-action-tray--idle":"")} aria-label="DCO action tray" style={{"--tray-columns":actions.length+2} as CSSProperties}>
    <div className="genesis-tray-context"><strong>{title}</strong><span role="status">{detail}</span></div>
    <div className="genesis-tray-buttons" role="toolbar" aria-label="DCO actions">{actions.map(action=><button type="button" key={action.label} disabled={action.disabled} onClick={action.onClick}><Icon name={action.icon}/><span>{action.label}</span></button>)}<button type="button" className="genesis-tray-primary" disabled={primary.disabled} onClick={primary.onClick}><Icon name={primary.icon}/><span>{primary.label}</span></button></div>
  </footer>;
}
