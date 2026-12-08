import {PaginatedList} from '../../components/PaginatedList';
import { PaginatedTable } from "../../components/PaginatedTable";
import { useEffect, useState, type FormEvent } from "react";
import type { StaffDesignAccount, StaffDesignEntry, StaffDesignPerson, StaffDesignSnapshot, StaffDesignValues } from "@aapoorti-b2b/domain";
import { notify } from "../../app/feedback";
import "./staff-design.css";

const base = "http://127.0.0.1:8091";
const date = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const stamp = (value: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }).format(new Date(value)) + " IST";
const empty = (): StaffDesignValues => ({ party: "", product: "", quantity: 1, rate: 1, note: "", businessDate: date() });

export default function StaffDesignWorkspace() {
  const [catalog, setCatalog] = useState<{ accounts: StaffDesignAccount[]; people: StaffDesignPerson[] }>({ accounts: [], people: [] });
  const [snapshot, setSnapshot] = useState<StaffDesignSnapshot | null>(null);
  const [token, setToken] = useState("");
  const [tab, setTab] = useState<"entries" | "people" | "history">("entries");
  const [owner, setOwner] = useState("");
  const [staffId, setStaffId] = useState("");
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState<StaffDesignEntry | null>(null);
  const [auditEntry, setAuditEntry] = useState("");
  const [busy, setBusy] = useState(false);
  async function request<T>(path: string, body?: object, method = "POST", bearer = token): Promise<T> {
    const response = await fetch(base + path, { method: body === undefined ? "GET" : method, headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Local preview request failed.");
    return data;
  }
  useEffect(() => { let active = true; void request<typeof catalog>("/accounts").then((data) => { if (active) setCatalog(data); }).catch(() => { if (active) notify("Local design API is offline. Start npm run dev:staff-design from the project folder.", "error"); }); return () => { active = false; }; }, []);
  async function switchAccount(accountId: string) {
    if (!accountId || busy) return;
    if ((editing || draft.party || draft.product || draft.note || draft.quantity !== 1 || draft.rate !== 1) && !window.confirm("Discard the unfinished entry changes?")) return;
    setBusy(true);
    try {
      const result = await request<{ token: string; snapshot: StaffDesignSnapshot }>("/preview-session", { accountId });
      setToken(result.token); setSnapshot(result.snapshot); setEditing(null); setDraft(empty()); setOwner(""); setAuditEntry(""); setTab("entries");
      const accounts = await request<typeof catalog>("/accounts"); setCatalog(accounts);
      notify(`Preview identity: ${result.snapshot.actor.name}`, "info");
    } catch (error) { notify(error instanceof Error ? error.message : "Cannot switch account.", "error"); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!snapshot || busy) return;
    setBusy(true);
    try {
      const result = await request<StaffDesignSnapshot>(editing ? `/entries/${editing.id}` : "/entries", { ...draft, ...(editing ? { revision: editing.revision } : {}) }, editing ? "PATCH" : "POST");
      setSnapshot(result); setDraft(empty()); setEditing(null);
      notify("Local entry saved with user and time stamps.", "success");
    } catch (error) { notify(error instanceof Error ? error.message : "Cannot save entry.", "error"); }
    finally { setBusy(false); }
  }
  async function addPurchaser(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true);
    try {
      const result = await request<StaffDesignSnapshot>("/purchaser-accounts", { staffId });
      setSnapshot(result); setCatalog({ accounts: result.accounts, people: result.people }); setStaffId("");
      notify("Purchaser preview account added locally. Live permissions are unchanged.", "success");
    } catch (error) { notify(error instanceof Error ? error.message : "Cannot add account.", "error"); }
    finally { setBusy(false); }
  }
  const name = (accountId: string) => catalog.people.find((person) => person.id === catalog.accounts.find((account) => account.id === accountId)?.staffId)?.name || accountId;
  const entries = [...(snapshot?.entries || [])].filter((entry) => !owner || entry.ownerAccountId === owner).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const historyEntry = snapshot?.entries.find((entry) => entry.id === auditEntry);
  return <main className="staff-design">
    <div className="sd-local-banner"><strong>LOCAL DESIGN WORKSPACE</strong><span>Separate preview identities and sample entries · no live database · roles are provisional</span></div>
    <header className="sd-header"><div><span className="sd-eyebrow">AAPOORTI / ACCOUNT DESIGN</span><h1>One team. Clear ownership.</h1><p>Individual Sales and Purchase accounts, with a master view and a traceable entry history.</p></div>
      <label>Preview identity<select value={snapshot?.account.id || ""} disabled={busy} onChange={(event) => void switchAccount(event.target.value)}><option value="">Choose an account</option>{catalog.accounts.map((account) => <option key={account.id} value={account.id}>{name(account.id)} · {account.master ? "Master Sales" : account.area} · {account.username}</option>)}</select><small>Identity switcher for local review; these are not production logins.</small></label>
    </header>
    {!snapshot ? <section className="sd-card sd-welcome"><h2>Start with the master Sales preview</h2><p>The current <strong>sales</strong> identity is reserved for <strong>AMAR SINGH BORILE</strong>. Ashish, Gaurav and Sachin each have their own preview account. No purchaser assignments have been assumed.</p><button type="button" disabled={busy || !catalog.accounts.length} onClick={() => void switchAccount("sales-master")}>Open Amar’s master view</button><p>Existing production account IDs and historical orders remain unchanged.</p></section> : <>
      <section className="sd-summary"><div><small>Signed in as</small><strong>{snapshot.actor.name}</strong><span>@{snapshot.actor.username}</span></div><div><small>Account scope</small><strong>{snapshot.account.master ? "All Sales accounts" : `Own ${snapshot.account.area} entries`}</strong><span>Provisional local visibility</span></div><div><small>Visible entries</small><strong>{snapshot.entries.length}</strong><span>Sorted newest first</span></div><div><small>Time standard</small><strong>India · IST</strong><span>Actual timestamps + business date</span></div></section>
      <nav className="sd-tabs" aria-label="Design views"><button className={tab === "entries" ? "active" : ""} onClick={() => setTab("entries")}>Entries & ownership</button>{snapshot.account.master ? <button className={tab === "people" ? "active" : ""} onClick={() => setTab("people")}>Team & account plan</button> : null}<button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>Entry audit history</button></nav>
      {tab === "entries" ? <div className="sd-grid"><section className="sd-card"><h2>{editing ? `Update ${editing.reference}` : `New ${snapshot.account.area === "Sales" ? "sales" : "purchase"} sample entry`}</h2><p className="sd-muted">Created and updated stamps come from the selected server session. The business date is separate.</p><form onSubmit={save}>
        <label>{snapshot.account.area === "Sales" ? "Customer" : "Supplier"}<input required value={draft.party} onChange={(event) => setDraft({ ...draft, party: event.target.value })} /></label>
        <label>Product<input required value={draft.product} onChange={(event) => setDraft({ ...draft, product: event.target.value })} /></label>
        <div className="sd-two"><label>Quantity<input required type="number" min="0.001" step="any" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.valueAsNumber })} /></label><label>Rate<input required type="number" min="0.01" step="any" value={draft.rate} onChange={(event) => setDraft({ ...draft, rate: event.target.valueAsNumber })} /></label></div>
        <label>Business date<input required type="date" value={draft.businessDate} onChange={(event) => setDraft({ ...draft, businessDate: event.target.value })} /></label><label>Delivery / order note<textarea value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} /></label>
        <div className="sd-actions"><button disabled={busy} type="submit">{busy ? "Saving…" : editing ? "Save local update" : "Create local entry"}</button>{editing ? <button type="button" className="sd-secondary" onClick={() => { setEditing(null); setDraft(empty()); }}>Cancel edit</button> : null}</div>
      </form></section><section className="sd-card"><div className="sd-section-head"><h2>{snapshot.account.master ? "Master Sales monitor" : "My entries"}</h2>{snapshot.account.master ? <select aria-label="Filter by salesperson" value={owner} onChange={(event) => setOwner(event.target.value)}><option value="">All salespeople</option>{snapshot.accounts.filter((account) => account.area === "Sales").map((account) => <option value={account.id} key={account.id}>{name(account.id)}</option>)}</select> : null}</div>
        {!entries.length ? <div className="sd-empty">No local entries yet. Switch to an individual account and create one to test attribution.</div> : <PaginatedList items={entries} getKey={entry=>entry.id} renderItem={(entry) => <article className="sd-entry" key={entry.id}><div className="sd-section-head"><strong>{entry.reference}</strong><span className="sd-tag">Revision {entry.revision}</span></div><h3>{entry.party}</h3><p>{entry.product} · {entry.quantity} × ₹{entry.rate.toFixed(2)}</p><dl><dt>Owner</dt><dd>{name(entry.ownerAccountId)}</dd><dt>Created by</dt><dd>{entry.createdBy.name} · @{entry.createdBy.username}<small>{stamp(entry.createdAt)}</small></dd><dt>Last updated by</dt><dd>{entry.updatedBy.name} · @{entry.updatedBy.username}<small>{stamp(entry.updatedAt)}</small></dd><dt>Business date</dt><dd>{entry.businessDate}</dd></dl>{entry.note ? <p className="sd-note">{entry.note}</p> : null}<div className="sd-actions"><button type="button" className="sd-secondary" onClick={() => { if (editing && !window.confirm("Discard the unfinished changes?")) return; setEditing(entry); setDraft({ party: entry.party, product: entry.product, quantity: entry.quantity, rate: entry.rate, businessDate: entry.businessDate, note: entry.note }); }}>Edit locally</button><button type="button" className="sd-secondary" onClick={() => { setAuditEntry(entry.id); setTab("history"); }}>View history</button></div></article>}/>}
      </section></div> : null}
      {tab === "people" && snapshot.account.master ? <section className="sd-card"><h2>Team roster & account plan</h2><p>Roster labels are copied from your list. Only Sales identities are initially assigned; final roles and operational access will be designed later.</p><div className="sd-table-wrap"><PaginatedTable rows={snapshot.people} renderRow={(person) => <tr key={person.id}><td>{person.name}</td><td>{person.mobile}</td><td>{person.rosterRole}</td><td>{snapshot.accounts.filter((account) => account.staffId === person.id).map((account) => <span className="sd-account" key={account.id}>@{account.username}<small>{account.master ? "Master Sales" : account.area}</small></span>)}{!snapshot.accounts.some((account) => account.staffId === person.id) ? <span className="sd-muted">Role assignment pending</span> : null}</td></tr>}><thead><tr><th>Staff member</th><th>Contact</th><th>Roster label</th><th>Preview account</th></tr></thead><tbody></tbody></PaginatedTable></div><form className="sd-purchaser-plan" onSubmit={addPurchaser}><label>Plan a purchaser preview account<select required value={staffId} onChange={(event) => setStaffId(event.target.value)}><option value="">Choose staff member after deciding</option>{snapshot.people.filter((person) => !snapshot.accounts.some((account) => account.staffId === person.id && account.area === "Purchase")).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><button disabled={busy} type="submit">Add locally</button></form><p className="sd-muted">Purchaser accounts see their own purchase entries. A Purchase master has not been assigned.</p></section> : null}
      {tab === "history" ? <section className="sd-card"><h2>Who entered it. Who changed it. When.</h2><label>Select entry<select value={auditEntry} onChange={(event) => setAuditEntry(event.target.value)}><option value="">Choose an entry</option>{snapshot.entries.map((entry) => <option key={entry.id} value={entry.id}>{entry.reference} · {entry.party}</option>)}</select></label>{!historyEntry ? <div className="sd-empty">Choose a local entry to inspect its history.</div> : [...historyEntry.history].reverse().map((event) => <article className="sd-audit" key={event.id}><div className="sd-section-head"><strong>{event.action} by {event.actor.name}</strong><time dateTime={event.at}>{stamp(event.at)}</time></div><p>@{event.actor.username} · Account ID: {event.actor.accountId}</p><div className="sd-changes">{(Object.keys(event.after) as (keyof StaffDesignValues)[]).filter((key) => !event.before || event.before[key] !== event.after[key]).map((key) => <div key={key}><strong>{key}</strong><span>{event.before ? String(event.before[key] || "—") : "New entry"}</span><span>→ {String(event.after[key] || "—")}</span></div>)}</div></article>)}</section> : null}
    </>}
  </main>;
}
