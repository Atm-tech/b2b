import { useEffect, useState } from 'react';
import { api } from '../../app/shared';
import { PaginatedTable } from '../../components/PaginatedTable';
import { PaymentVisuals } from './PaymentVisuals';
import './owner-ledger.css';
type Line = {
  date: string;
  name: string;
  ref: string;
  kind: string;
  value: number;
  vertical: string;
  status?: string;
  bank: string;
  check: string;
  qty?: number;
  report?: number;
  detail?: string;
};
type Summary = {
  at: string;
  sources: string[];
  asOf: string;
  added: number;
  updated: number;
  skipped: number;
};
type Data = {
  entries: Line[];
  extra: Pick<Line, 'ref' | 'date' | 'kind' | 'value' | 'name'>[];
  parties: number;
  coverage: Record<string, string[]>;
  sales: Record<string, number>;
  asOf: string;
  revision: number;
  history: Summary[];
  preview?: Summary & { token: string; changed: boolean };
};
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (v: number) => currency.format(v / 100);
const sum = (rows: Line[]) => rows.reduce((a, r) => a + r.value, 0);
const options = (values: (string | undefined)[]) =>
  [...new Set(values.filter(Boolean))].sort().map((x) => <option key={x}>{x}</option>);
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const path = '/ana-ledger/daily';
const posted = (r: Line) => r.kind === 'PAY' && r.status === 'POSTED' && r.vertical !== 'Unlisted';
export default function DailyLedger({
  token,
  upload,
  go,
}: {
  token: string;
  upload: boolean;
  go: (p: 'Party' | 'Daily upload' | 'Payment Tracker' | 'Statements') => void;
}) {
  const [data, set] = useState<Data>(),
    [preview, show] = useState<Data>(),
    [files, choose] = useState<File[]>([]),
    [day, date] = useState(today),
    [busy, wait] = useState(false),
    [msg, say] = useState('');
  const [group, by] = useState('Vertical'),
    [view, display] = useState('Dials'),
    [kind, pick] = useState('Posted PAY'),
    [vertical, scope] = useState(''),
    [search, find] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState(''),
    [review, focus] = useState(''),
    [bank, match] = useState(''),
    [party, select] = useState('');
  async function request(action: string) {
    wait(true);
    say('');
    const config = { headers: { authorization: 'Bearer ' + token } };
    try {
      const form = new FormData();
      files.forEach((file) => form.append('files', file));
      form.append('asOf', day);
      if (action === 'save' && preview?.preview) form.append('confirm', preview.preview.token);
      const result: Data = (
        action === 'load' ? await api.get(path, config) : await api.post(path, form, config)
      ).data;
      if (action === 'preview') show(result);
      else {
        set(result);
        show(undefined);
        if (action === 'save') {
          choose([]);
          say('Saved to ANA. Open Party to see the updated figures.');
        }
      }
    } catch (e: any) {
      say(e.response?.data?.message || 'Could not process the reports. Check the files and try again.');
      show(undefined);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void request('load');
  }, [token]);
  const d = preview || data;
  const all = d?.entries || [],
    current = all.filter((e) => e.date <= d!.asOf);
  const checks = current.filter((e) => e.check && e.check !== 'Matched');
  const paid = current.filter(posted);
  const header = (
    <>
      <header>
        <div>
          <small>ANA / Payment Tracker</small>
          <h1>{upload ? 'Daily upload' : 'Party ledger'}</h1>
          <p>{d?.asOf ? 'Through ' + d.asOf + ' · ' + d.parties + ' parties' : 'Awaiting reports'}</p>
        </div>
        <nav className="ol-tabs">
          <button onClick={() => go('Payment Tracker')}>← Payment Tracker</button>
          <button onClick={() => go(upload ? 'Party' : 'Daily upload')}>
            {upload ? 'Party' : 'Daily upload'}
          </button>
        </nav>
      </header>
      {busy && <p role="status">Reading reports…</p>}
      {msg && <p role="status">{msg}</p>}
    </>
  );
  if (upload)
    return (
      <section className="owner-ledger">
        {header}
        <article>
          <h2>Import Excel reports</h2>
          <p>
            Upload the daily ledger alone or include the party list, cash bank book, GRC, sales, invoices and
            bank workbook. Use one export per source. Petty cash and expense heads are skipped.
          </p>
          <p>
            Only the financial year containing your reporting date is imported. Matching references update
            existing entries. Missing rows stay on file. Use complete bank exports. Packing is grouped under
            Groceries.
          </p>
          <div className="ol-fields">
            <label>
              Report through
              <input
                type="date"
                max={today()}
                min={data?.asOf}
                value={day}
                disabled={busy}
                onChange={(e) => {
                  date(e.target.value);
                  show(undefined);
                }}
              />
            </label>
            <label>
              Excel files
              <input
                key={data?.revision}
                type="file"
                multiple
                accept=".xlsx,.xls"
                disabled={busy}
                onChange={(e) => {
                  choose(Array.from(e.target.files || []));
                  show(undefined);
                }}
              />
            </label>
          </div>
          <button
            className="ol-action"
            disabled={busy || !files.length || !day || day > today()}
            onClick={() => request('preview')}
          >
            Preview changes
          </button>
        </article>
        {preview?.preview && (
          <article>
            <h2>Preview · {preview.asOf}</h2>
            <p>{preview.preview.sources.join(' · ')}</p>
            <p>
              {preview.preview.added} new records or bank keys · {preview.preview.updated} changed ·{' '}
              {preview.preview.skipped} source rows skipped
            </p>
            <p>
              After import · {current.length} ledger rows · {checks.length} report exceptions ·{' '}
              {all.length - current.length} later entries · {money(sum(paid.filter((e) => e.value > 0)))}{' '}
              posted out to listed parties
            </p>
            {preview.preview.changed ? (
              <button disabled={busy} className="ol-action" onClick={() => request('save')}>
                Save to ANA
              </button>
            ) : (
              <strong>Already up to date</strong>
            )}
          </article>
        )}
        <article>
          <h2>Recent uploads</h2>
          {data?.history.map((h) => (
            <p key={h.at}>
              {new Date(h.at).toLocaleString('en-IN')} · through {h.asOf} · {h.sources.join(', ')} · {h.added}{' '}
              added / {h.updated} updated
            </p>
          ))}
        </article>
      </section>
    );
  if (!d?.asOf) return <section className="owner-ledger">{header}</section>;
  const inRange = (x: string) => x >= from && x <= (to || d.asOf);
  const range = current.filter((e) => inRange(e.date));
  const qty = kind === 'GRC units';
  const filtered = range.filter(
    (e) =>
      (kind === 'All entries' ||
        (kind === 'Posted PAY'
          ? posted(e)
          : kind === 'Unposted'
            ? e.status === 'UNPOSTED'
            : e.kind === (qty ? 'GRC' : kind))) &&
      (!vertical || e.vertical === vertical) &&
      (!party || e.name === party) &&
      (!bank || e.bank === bank) &&
      (!review || (review === 'Exceptions' ? e.check && e.check !== 'Matched' : e.check === review)) &&
      (!search || (e.name + ' ' + e.ref).toLowerCase().includes(search.toLowerCase())),
  );
  const groups = new Map<
    string,
    { key: string; title: string; paid: number; received: number; count: number }
  >();
  let positive = 0,
    negative = 0;
  for (const r of filtered) {
    const k = group === 'Party' ? r.name : r.vertical,
      row = groups.get(k) || { key: k, title: k, paid: 0, received: 0, count: 0 };
    const v = qty ? r.qty || 0 : r.value;
    if (v > 0) {
      positive += v;
      row.paid += v;
    } else {
      negative -= v;
      row.received -= v;
    }
    row.count++;
    groups.set(k, row);
  }
  const rows = [...groups.values()].sort((a, b) => b.paid + b.received - a.paid - a.received);
  const fmt = qty ? (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 5 }) + ' units' : money;
  const labels =
    kind === 'Posted PAY' || kind === 'PAY' || kind === 'Unposted'
      ? ['Paid out', 'Received']
      : ['Positive', 'Negative'];
  function reset() {
    scope('');
    find('');
    select('');
    focus('');
    match('');
    by('Vertical');
    pick('Posted PAY');
    start('');
    end('');
  }
  const drill = (k: string) => {
    if (group === 'Vertical') {
      scope(k);
      by('Party');
    } else {
      select(k);
      display('Data');
    }
  };
  const days = Object.keys(d.sales)
    .filter((x) => inRange(x) && x <= d.asOf)
    .sort();
  const invoices = range.filter((r) => r.kind === 'Sale Invoice');
  const daily = new Map<string, number>();
  for (const i of invoices) daily.set(i.date, (daily.get(i.date) || 0) + i.value);
  const key = JSON.stringify([kind, vertical, party, bank, review, search, from, to]);
  return (
    <section className="owner-ledger">
      {header}
      <article>
        <div className="ol-head">
          <h2>Explore the ledger</h2>
          <button onClick={reset}>Clear filters</button>
        </div>
        <div className="ol-fields">
          <label>
            Measure
            <select
              value={kind}
              onChange={(e) => {
                pick(e.target.value);
                focus('');
                match('');
              }}
            >
              {[
                'Posted PAY',
                'PAY',
                'Unposted',
                'CASH',
                'GRC',
                'GRC units',
                'GRT',
                'Sale Invoice',
                'Credit Journal',
                'All entries',
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={from} max={d.asOf} onChange={(e) => start(e.target.value)} />
          </label>
          <label>
            Through
            <input type="date" max={d.asOf} value={to || d.asOf} onChange={(e) => end(e.target.value)} />
          </label>
          <label>
            Vertical
            <select
              value={vertical}
              onChange={(e) => {
                scope(e.target.value);
                select('');
              }}
            >
              <option value="">All verticals</option>
              {options(current.map((r) => r.vertical))}
            </select>
          </label>
          <label>
            Party
            <select value={party} onChange={(e) => select(e.target.value)}>
              <option value="">All parties</option>
              {options(current.filter((e) => !vertical || vertical === e.vertical).map((r) => r.name))}
            </select>
          </label>
          <label>
            Party or reference
            <input value={search} onChange={(e) => find(e.target.value)} />
          </label>
          <label>
            Report check
            <select value={review} onChange={(e) => focus(e.target.value)}>
              <option value="">All checks</option>
              <option>Exceptions</option>
              {options(current.map((r) => r.check))}
            </select>
          </label>
          <label>
            Bank evidence
            <select value={bank} onChange={(e) => match(e.target.value)}>
              <option value="">Any</option>
              {options(current.map((r) => r.bank))}
            </select>
          </label>
        </div>
        <p>
          {kind === 'Posted PAY' && (
            <strong>
              {range.filter((e) => e.kind === 'PAY' && !e.status).length} PAY rows in this period await a book
              voucher. Select PAY to include them.{' '}
            </strong>
          )}
          Posted PAY includes listed parties with posted book vouchers. PAY also includes unlisted and
          unposted rows. Bank evidence is separate. Needs review means the vertical is uncertain. GRC units
          come from receipt reports.
        </p>
      </article>
      <div className="ol-metrics">
        {[
          ...(kind === 'All entries'
            ? []
            : [
                [labels[0], fmt(positive)],
                [labels[1], fmt(negative)],
              ]),
          ['Entries', filtered.length],
          ['Parties', new Set(filtered.map((r) => r.name)).size],
        ].map(([l, n]) => (
          <div key={l}>
            {l}
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <article>
        <div className="ol-head">
          {[
            ['Vertical', 'Party'],
            ['Dials', 'Graph', 'Data'],
          ].map((a, i) => (
            <nav className="ol-tabs" key={i}>
              {a.map((x) => (
                <button
                  key={x}
                  aria-pressed={x === (i ? view : group)}
                  onClick={() => (i ? display(x) : by(x))}
                >
                  {x}
                </button>
              ))}
            </nav>
          ))}
        </div>
        {kind === 'All entries' ? (
          <p>Mixed ledger types have different meanings. Select one measure for charts.</p>
        ) : !rows.length ? (
          <p>No entries for this selection.</p>
        ) : view === 'Data' ? (
          <div className="ol-scroll">
            <PaginatedTable
              rows={rows}
              resetKey={group + key}
              renderRow={(r) => (
                <tr key={r.key}>
                  <td>
                    <button className="ol-link" onClick={() => drill(r.key)}>
                      {r.title}
                    </button>
                  </td>
                  <td>{r.count}</td>
                  <td>{fmt(r.paid)}</td>
                  <td>{fmt(r.received)}</td>
                </tr>
              )}
            >
              <thead>
                <tr>
                  <th>{group}</th>
                  <th>Entries</th>
                  <th>{labels[0]}</th>
                  <th>{labels[1]}</th>
                </tr>
              </thead>
              <tbody />
            </PaginatedTable>
          </div>
        ) : (
          positive + negative > 0 && (
            <PaymentVisuals rows={rows} labels={labels} qty={qty} select={drill} view={view} />
          )
        )}
      </article>
      <article>
        <h2>Voucher details · {filtered.length}</h2>
        <div className="ol-scroll">
          <PaginatedTable
            rows={filtered}
            resetKey={key}
            renderRow={(e) => (
              <tr key={e.kind + e.ref}>
                <td>
                  {e.date}
                  <small>{e.ref}</small>
                </td>
                <td>
                  {e.name}
                  <small>{e.vertical}</small>
                </td>
                <td>
                  {e.kind}
                  <small>{e.status}</small>
                </td>
                <td>
                  {money(e.value)}
                  <small>{e.qty != null && e.qty + ' units'}</small>
                </td>
                <td>
                  {e.report != null ? money(e.report) : '—'}
                  <small>{e.detail}</small>
                </td>
                <td>{e.check}</td>
                <td>{e.bank}</td>
              </tr>
            )}
          >
            <thead>
              <tr>
                {['Date / Ref', 'Party', 'Type', 'Ledger', 'Report', 'Check', 'Bank'].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody />
          </PaginatedTable>
        </div>
      </article>

      <article>
        <h2>Cross-check · all parties in date range</h2>
        <p>Compare reference, date, party and amount. Select a count to inspect exceptions above.</p>
        <div className="ol-tabs">
          {['PAY', 'GRC', 'Sale Invoice'].map((k) => {
            const a = range.filter((e) => e.kind === k);
            return (
              <button
                key={k}
                onClick={() => {
                  reset();
                  start(from);
                  end(to);
                  pick(k);
                  focus('Exceptions');
                  display('Data');
                }}
              >
                {k} · {a.filter((e) => e.check !== 'Matched').length} of {a.length} to review
              </button>
            );
          })}
        </div>
        <p>
          {range.filter((e) => e.status === 'UNPOSTED').length} unposted ·{' '}
          {range.filter((e) => e.bank.endsWith('match')).length} unique bank matches ·{' '}
          {all.length - current.length} later ledger entries excluded
        </p>
        <p>
          Bank matches require account, direction, amount and cheque number or BRS date. Coverage by account
        </p>
        {Object.entries(d.coverage).map(([a, span]) => (
          <small key={a}>
            {' '}
            • {a} · {span.join(' to ')}
          </small>
        ))}
        <details>
          <summary>Reports without a ledger entry ({d.extra.filter((e) => inRange(e.date)).length})</summary>
          <div className="ol-scroll">
            <PaginatedTable
              rows={d.extra.filter((e) => inRange(e.date))}
              resetKey={from + to}
              renderRow={(e) => (
                <tr key={e.ref}>
                  <td>{e.date}</td>
                  <td>{e.ref}</td>
                  <td>{e.name}</td>
                  <td>{money(e.value)}</td>
                </tr>
              )}
            >
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Party</th>
                  <th>Report</th>
                </tr>
              </thead>
              <tbody />
            </PaginatedTable>
          </div>
        </details>
        <details>
          <summary>Daily sales vs ledger invoices · {days.length} sales dates</summary>
          <p>
            Separate series with different coverage. Sales report{' '}
            {money(days.reduce((s, x) => s + d.sales[x], 0))} · ledger invoices on those dates{' '}
            {money(days.reduce((s, x) => s + (daily.get(x) || 0), 0))}
          </p>
          <div className="ol-scroll">
            <PaginatedTable
              rows={days}
              resetKey={from + to}
              renderRow={(x) => (
                <tr key={x}>
                  <td>{x}</td>
                  <td>{money(d.sales[x])}</td>
                  <td>{daily.has(x) ? money(daily.get(x)!) : '—'}</td>
                </tr>
              )}
            >
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Sales report</th>
                  <th>Ledger invoices</th>
                </tr>
              </thead>
              <tbody />
            </PaginatedTable>
          </div>
        </details>
      </article>
    </section>
  );
}
