import { useState } from "react";
import type { Counterparty } from "@aapoorti-b2b/domain";
import { api } from "../../app/shared";
import { PaginatedTable } from "../../components/PaginatedTable";
import { WorkPage } from "../../components/WorkPage";

type ReviewedOrder = { id: string; date: string; lineCount: number; status: string; eligible: boolean };

export function BulkClosePurchaseOrders({ suppliers, token, fromDate, toDate, onBack, onClosed, inline = false }: {
  suppliers: Counterparty[];
  token: string;
  fromDate: string;
  toDate: string;
  onBack: () => void;
  onClosed: () => void;
  inline?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [from, setFrom] = useState(fromDate);
  const [to, setTo] = useState(toDate);
  const [orders, setOrders] = useState<ReviewedOrder[] | null>(null);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const matchingSuppliers = suppliers.filter(supplier => supplier.name.toLowerCase().includes(search.trim().toLowerCase()));
  const eligible = orders?.filter(order => order.eligible) ?? [];

  function resetPreview() {
    setOrders(null);
    setResult("");
    setError("");
  }

  async function submit(confirm: boolean) {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<{ orders?: ReviewedOrder[]; closedIds?: string[] }>("/purchase-orders/bulk-close", {
        supplierId, fromDate: from, toDate: to, confirmedIds: confirm ? eligible.map(order => order.id) : undefined
      }, { headers: { authorization: `Bearer ${token}` } });
      if (confirm) {
        const closed = new Set(data.closedIds);
        setOrders(current => current?.map(order => closed.has(order.id) ? { ...order, eligible: false, status: "Closed" } : order) ?? null);
        setResult(`Closed ${closed.size} ${closed.size === 1 ? "PO" : "POs"}.`);
        onClosed();
      } else {
        setResult("");
        setOrders(data.orders ?? []);
      }
    } catch (problem) {
      const failure = problem as { response?: { data?: { message?: string } } };
      setError(failure.response?.data?.message || "Could not update the purchase orders.");
      if (confirm) setOrders(null);
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <section className="list-card">
      <form className="form-grid" onSubmit={event => { event.preventDefault(); void submit(false); }}>
        <fieldset className="wide-field form-grid" disabled={busy}>
          <label>Search supplier<input type="search" value={search} onChange={event => {
            setSearch(event.target.value);
            setSupplierId("");
            resetPreview();
          }} /></label>
          <label>Supplier<select value={supplierId} required onChange={event => { setSupplierId(event.target.value); resetPreview(); }}>
            <option value="">{matchingSuppliers.length ? "Select supplier" : "No suppliers found"}</option>
            {matchingSuppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.city || supplier.id}</option>)}
          </select></label>
          <label>From date<input type="date" required value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); resetPreview(); }} /></label>
          <label>To date<input type="date" required value={to} min={from || undefined} onChange={event => { setTo(event.target.value); resetPreview(); }} /></label>
        </fieldset>
        <div className="wide-field payment-card-actions">
          <button type="submit" className="primary-button" disabled={busy || !supplierId || !from || !to || from > to}>Preview POs</button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && <p role="status">{result}</p>}
      {orders && <section className="top-gap">
        <p>{orders.length ? `${eligible.length} of ${orders.length} POs ready to close.` : "No POs found for this supplier and date range."}</p>
        {orders.length > 0 && <div className="table-wrap"><PaginatedTable rows={orders}
          resetKey={`${supplierId}/${from}/${to}`}
          renderRow={order => <tr key={order.id}><td>{order.id}</td><td>{order.date}</td><td>{order.lineCount}</td><td>{order.status}</td></tr>}>
          <thead><tr><th>PO</th><th>Order date</th><th>Lines</th><th>Status</th></tr></thead>
          <tbody />
        </PaginatedTable></div>}
        {eligible.length > 0 && <div className="payment-card-actions top-gap">
          <button type="button" className="primary-button" disabled={busy} onClick={() => void submit(true)}>
            {busy ? "Closing…" : `Close ${eligible.length} ${eligible.length === 1 ? "PO" : "POs"}`}
          </button>
        </div>}
      </section>}
    </section>
  );
  return inline ? form : <WorkPage open title="Quick PO close" reference="Purchase orders" onBack={onBack}>{form}</WorkPage>;
}
