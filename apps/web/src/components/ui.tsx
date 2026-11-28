import { useId, useMemo, useState } from "react";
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
  onOpen
}: {
  label: string;
  value: string;
  note?: string;
  size?: "small" | "large";
  tone?: "default" | "good" | "danger" | "pending";
  onOpen?: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <button
      type="button"
      className={`metric-card panel ${size} tone-${tone}${focused ? " focused" : ""}`}
      onClick={() => onOpen ? onOpen() : setFocused((current) => !current)}
    >
      <span className="small-label">{label}</span>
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
  return <section className="dashboard-grid">{left}{right}</section>;
}

export function DataTable({ headers, rows }: { headers: string[]; rows: Array<Array<string | number>> }) {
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
      <table>
        <thead>
          <tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr>
        </thead>
        <tbody>
          {filtered.length === 0
            ? <tr><td className="bconnect-empty-state" colSpan={headers.length}>{query ? "No matching records. Try another search." : "No records yet."}</td></tr>
            : filtered.map((row, index) => <tr key={`${row[0]}-${index}`}>{row.map((cell, cellIndex) => <td key={`${index}-${cellIndex}`}>{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
    </div>
  );
}
