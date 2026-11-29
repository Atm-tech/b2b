import { Children, Fragment, cloneElement, isValidElement, useId, useState } from "react";
import type { ReactElement, ReactNode, TableHTMLAttributes } from "react";

function flatten(nodes: ReactNode): ReactNode[] {
  return Children.toArray(nodes).flatMap(node => isValidElement<{children?:ReactNode}>(node) && node.type === Fragment ? flatten(node.props.children) : [node]);
}

/** Paginate rendered records only; source data and exports stay complete. */
export function PaginatedTable({children, resetKey, ...props}: TableHTMLAttributes<HTMLTableElement> & {resetKey?:string}) {
  const [position,setPosition]=useState({page:1,key:resetKey});
  const id=useId();
  const parts=Children.toArray(children);
  const body=parts.find(node=>isValidElement(node)&&node.type==='tbody') as ReactElement<{children?:ReactNode}>|undefined;
  const rows=body?flatten(body.props.children):[];
  const pages=Math.max(1,Math.ceil(rows.length/10));
  const page=position.key===resetKey?Math.min(position.page,pages):1;
  const start=(page-1)*10;
  const go=(next:number)=>setPosition({page:next,key:resetKey});
  return <><table {...props} id={props.id||id}>{parts.map(node=>node===body?cloneElement(body,{},rows.slice(start,start+10)):node)}</table>
    {pages>1?<nav className="table-pagination" aria-label="Table pagination"><span role="status">{start+1}?{Math.min(start+10,rows.length)} of {rows.length} records</span><div><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===1} onClick={()=>go(1)}>First</button><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===1} onClick={()=>go(page-1)}>Previous</button><label>Page <select aria-label="Page number" value={page} onChange={event=>go(Number(event.target.value))}>{Array.from({length:pages},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select> of {pages}</label><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===pages} onClick={()=>go(page+1)}>Next</button><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===pages} onClick={()=>go(pages)}>Last</button></div></nav>:null}
  </>;
}
