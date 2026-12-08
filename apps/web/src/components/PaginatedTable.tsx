import { Children, Fragment, cloneElement, isValidElement, useId, useState } from "react";
import type { ReactElement, ReactNode, TableHTMLAttributes } from "react";

function flatten(nodes: ReactNode): ReactNode[] {
  return Children.toArray(nodes).flatMap(node => isValidElement<{children?:ReactNode}>(node) && node.type === Fragment ? flatten(node.props.children) : [node]);
}

/** Paginate rendered records only; source data and exports stay complete. */
export function PaginatedTable<T>({children, resetKey, rows:records,renderRow, ...props}: TableHTMLAttributes<HTMLTableElement> & {resetKey?:string;rows?:T[];renderRow?:(record:T,index:number)=>ReactNode}) {
  const [position,setPosition]=useState({page:1,key:resetKey});
  const id=useId();
  const parts=Children.toArray(children);
  const body=parts.find(node=>isValidElement(node)&&node.type==='tbody') as ReactElement<{children?:ReactNode}>|undefined;
  const rows=body?flatten(body.props.children):[];
  const pages=Math.max(1,Math.ceil((records?.length??rows.length)/10));
  const page=position.key===resetKey?Math.min(position.page,pages):1;
  const start=(page-1)*10,total=records?.length??rows.length;
  const visible=records&&renderRow?records.slice(start,start+10).map((record,index)=>renderRow(record,start+index)):rows.slice(start,start+10);
  const go=(next:number)=>setPosition({page:next,key:resetKey});
  return <><table {...props} id={props.id||id}>{parts.map(node=>node===body?cloneElement(body,{},visible):node)}</table>
    {pages>1?<nav className="table-pagination" aria-label="Table pagination"><span role="status">{start+1}-{Math.min(start+10,total)} of {total} records</span><div><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===1} onClick={()=>go(1)}>First</button><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===1} onClick={()=>go(page-1)}>Previous</button><label>Page {pages>200?<input aria-label="Page number" type="number" min="1" max={pages} value={page} onChange={event=>{const next=Number(event.target.value);if(Number.isInteger(next)&&next>=1&&next<=pages)go(next);}}/>:<select aria-label="Page number" value={page} onChange={event=>go(Number(event.target.value))}>{Array.from({length:pages},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select>} of {pages}</label><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===pages} onClick={()=>go(page+1)}>Next</button><button type="button" className="ghost-button" aria-controls={props.id||id} disabled={page===pages} onClick={()=>go(pages)}>Last</button></div></nav>:null}
  </>;
}
