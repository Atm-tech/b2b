import {pendingUrgency,pendingUrgencyLabel} from './pendingUrgency';
import { PaginatedTable } from "./PaginatedTable";
import { Children, Fragment, cloneElement, isValidElement, useId, useMemo, useState, useEffect } from "react";
import type { ReactNode } from "react";

export function PendingBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return <span className="pending-count-badge">{count > 99 ? "99+" : count}</span>;
}

export function LabelWithBadge({ label, count }: { label: string; count: number }) {
  return <span className="button-badge-label"><span>{label}</span><PendingBadge count={count} /></span>;
}

export function MetricCard({
  label,
  value,
  note,
  size = "small",
  tone = "default",
  onOpen,
  pendingCount
}: {
  label: string;
  value: string;
  note?: string;
  size?: "small" | "large";
  tone?: "default" | "good" | "danger" | "pending";
  onOpen?: () => void;
  pendingCount?: number;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <button
      type="button"
      className={`metric-card panel ${size} tone-${tone}${pendingCount!==undefined?' queue-urgency queue-'+pendingUrgency(pendingCount):''}${focused ? " focused" : ""}`}
      onClick={() => onOpen ? onOpen() : setFocused((current) => !current)}
    >
      <span className="small-label">{label}</span>
      {pendingCount!==undefined&&<small className="queue-urgency-label">{pendingUrgencyLabel(pendingCount)} / {pendingCount} pending</small>}
      <strong>{value}</strong>
      {note ? <p>{note}</p> : null}
      <span className="metric-card-hint">{onOpen ? "Open details" : focused ? "Tap to reduce" : "Tap to zoom"}</span>
    </button>
  );
}

export function Panel({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  const id = useId();
  return <article className="panel" aria-labelledby={id}><div className="section-head"><div><span className="eyebrow">{eyebrow}</span><h2 id={id}>{title}</h2></div></div>{children}</article>;
}

export function CollapsiblePanel({ eyebrow, title, open, onToggle, children }: { eyebrow: string; title: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <article className={open ? "panel collapsible-panel open" : "panel collapsible-panel"}>
      <button className="collapsible-trigger" type="button" onClick={onToggle} aria-expanded={open} aria-controls={id}>
        <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
        <span className="collapsible-icon">{open ? "Close" : "Open"}</span>
      </button>
      {open ? <div id={id} className="collapsible-body">{children}</div> : null}
    </article>
  );
}

export function TwoCol({ left, right }: { left: ReactNode; right: ReactNode }) {
  return <WorkspaceTabs>{left}{right}</WorkspaceTabs>;
}

/** Keep each workspace on one task, while retaining drafts in inactive sections. */
export function WorkspaceTabs({ children, focusTitle, focusKey }: { children: ReactNode; focusTitle?:string; focusKey?:string }) {
  const id=useId();
  const flatten=(nodes:ReactNode,prefix=''):ReactNode[]=>Children.toArray(nodes).flatMap((node,index)=>{
    if(!isValidElement<{children?:ReactNode}>(node))return [node];
    const key=prefix+String(node.key??index);
    return node.type===Fragment?flatten(node.props.children,key+'/'):[cloneElement(node,{key})];
  });
  const nodes=flatten(children);
  type SectionProps={title?:ReactNode;eyebrow?:string;children?:ReactNode};
  const sections=nodes.filter(node=>isValidElement<SectionProps>(node)&&typeof node.props.title==='string');
  const keyFor=(node:ReactNode,index:number)=>isValidElement<SectionProps>(node)?String(node.key??node.props.title??index):String(index);
  const [selected,setSelected]=useState<string|null>(null);
  const [visited,setVisited]=useState<Set<string>>(()=>new Set());
  useEffect(()=>{if(!focusTitle)return;const index=sections.findIndex(node=>isValidElement<SectionProps>(node)&&node.props.title===focusTitle);if(index>=0)setSelected(keyFor(sections[index],index));},[focusTitle,focusKey]);
  const active=sections.findIndex((node,index)=>keyFor(node,index)===selected);
  const current=active<0?0:active;
  const choose=(index:number)=>{setVisited(old=>new Set([...old,keyFor(sections[current],current),keyFor(sections[index],index)]));setSelected(keyFor(sections[index],index));};
  if(sections.length<2)return <section className="workspace-focus">{children}</section>;
  return <section className="workspace-focus">
    <div className="workspace-tabs" role="tablist" aria-label="Workspace sections">{sections.map((node,index)=>{
      if(!isValidElement<SectionProps>(node))return null;
      return <button key={keyFor(node,index)} type="button" role="tab" id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`} aria-selected={current===index} tabIndex={current===index?0:-1} className={current===index?'primary-button':'ghost-button'} onClick={()=>choose(index)} onKeyDown={event=>{
        const next=event.key==='ArrowRight'?(index+1)%sections.length:event.key==='ArrowLeft'?(index+sections.length-1)%sections.length:event.key==='Home'?0:event.key==='End'?sections.length-1:-1;
        if(next<0)return;event.preventDefault();choose(next);event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
      }}>{node.props.title}</button>;
    })}</div>
    {nodes.map((node,index)=>{
      const tab=sections.indexOf(node);
      if(tab<0)return <Fragment key={index}>{node}</Fragment>;
      if(!isValidElement<SectionProps>(node))return null;
      const content=node.type===CollapsiblePanel?<Panel title={String(node.props.title)} eyebrow={node.props.eyebrow||''}>{node.props.children}</Panel>:node;
      return <div className="workspace-tab-panel" key={keyFor(node,tab)} id={`${id}-panel-${tab}`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} hidden={current!==tab}>{current===tab||visited.has(keyFor(node,tab))?content:null}</div>;
    })}
  </section>;
}

export function DataTable({ headers, rows, rowClassName }: { headers: string[]; rows: Array<Array<string | number>>; rowClassName?: (row: Array<string | number>) => string | undefined }) {
  const [query, setQuery] = useState("");
  const id = useId();
  const filtered = useMemo(() => {
    const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    return words.length ? rows.filter(row => { const text = row.join(" ").toLocaleLowerCase(); return words.every(word => text.includes(word)); }) : rows;
  }, [query, rows]);
  return (
    <div className="bconnect-data-table">
      <div className="bconnect-table-tools">
        <label htmlFor={id}>Search records<input id={id} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search any column..." /></label>
        <span role="status">{filtered.length} of {rows.length} records</span>
        {query ? <button type="button" className="ghost-button" onClick={() => setQuery("")}>Clear search</button> : null}
      </div>
    <div className="table-wrap" role="region" aria-label={`${headers[0] || "Records"} table`} tabIndex={0}>
      <PaginatedTable resetKey={query} rows={filtered.length?filtered:undefined} renderRow={(row,index)=><tr key={`${row[0]}-${index}`} className={rowClassName?.(row)}>{row.map((cell,cellIndex)=><td key={`${index}-${cellIndex}`}>{cell}</td>)}</tr>}>
        <thead>
          <tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr>
        </thead>
        <tbody>
          {filtered.length === 0
            ? <tr><td className="bconnect-empty-state" colSpan={headers.length}>{query ? "No matching records. Try another search." : "No records yet."}</td></tr>
            : null}
        </tbody>
      </PaginatedTable>
    </div>
    </div>
  );
}
