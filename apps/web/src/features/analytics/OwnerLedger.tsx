import {MeasureSwitch} from './MeasureSwitch';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../app/shared';
import { PaginatedTable } from '../../components/PaginatedTable';
import './owner-ledger.css';
import { PaymentVisuals } from './PaymentVisuals';

type Party = { id: string; name: string; vertical: string; aliases: string[] };
type Entry = {
  id: string;
  date: string;
  narration: string;
  reference: string;
  paise: number;
  quantity?:number;
  partyId: string;
  batch: string;
  product?: string;
  statutory?: string;
};
type Batch = { id: string; file: string; at: string; account: string; count: number };
type State = { revision: number; entries: Entry[]; parties: Party[]; imports: Batch[] };
type Preview = { entries: Entry[]; duplicates: number };
const emptyParty = { id: '', name: '', vertical: '', aliases: '' };
const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
});
const money = (n: number) => currency.format(n / 100);
const dateLabel = (s: string) => s.split('-').reverse().join('/');
const units=(value:number)=>value.toLocaleString('en-IN',{maximumFractionDigits:6})+' units';
 function totals(rows: Entry[],qty=false) {
  let paid = 0,
    received = 0;
  for (const e of rows)
    if (e.paise < 0) paid += qty?(e.quantity||0):-e.paise;
    else received += qty?(e.quantity||0):e.paise;
  return { paid, received, net: received - paid };
}
function Amounts({ rows,qty=false }: { rows: Entry[];qty?:boolean }) {
 const display=qty?units:money;
  const { paid, received, net } = totals(rows,qty);
  return (
    <div className="ol-metrics">
      {[
        ['Paid out', display(paid)],
        ['Received', display(received)],
        ['Net movement', display(net)],
        ['Transactions', rows.length.toLocaleString('en-IN')],
      ].map(([title, value]) => (
        <div key={title}>
          <small>{title}</small>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
const categories = ['GST', 'TDS', 'Income tax', 'EPF', 'ESI', 'Professional tax', 'Other statutory'];
const defaults = {
  product: '',
  category: '',
  month: '',
  from: '',
  to: '',
  vertical: '',
  party: '',
  q: '',
  direction: '',
  account: '',
};
export default function OwnerLedger({
  token,
  close,
  section,
}: {
  token: string;
  close: () => void;
  section: 'Statutory' | 'Party';
}) {
  const [qty,setQty]=useState(false);
 const display=qty?units:money;
 const statutory = section === 'Statutory';
  const [view, setView] = useState('Dials');
  const [importCategory, setImportCategory] = useState(statutory ? 'Other statutory' : '');
  const [tag, setTag] = useState<{ id: string; product: string; statutory: string;quantity:string } | null>(null);
  const [data, setData] = useState<State>({ revision: 0, parties: [], entries: [], imports: [] });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const [tab, setTab] = useState('Analysis'),
    [group, setGroup] = useState(statutory ? 'Category' : 'Vertical'),
    [filters, setFilters] = useState(defaults);
  const [party, setParty] = useState(emptyParty),
    [account, setAccount] = useState(''),
    [file, setFile] = useState<File>(),
    [preview, setPreview] = useState<Preview>(),
    [fileKey, setFileKey] = useState(0);
  const config = { headers: { authorization: 'Bearer ' + token } };
  async function run(action = 'load', params: Record<string, string> = {}) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      let result;
      if (action === 'load') result = await api.get('/ana-ledger', config);
      else if (action === 'preview' || action === 'import') {
        if (!file) throw Error('Choose a statement.');
        const form = new FormData();
        form.set('statement', file);
        form.set('statutory', importCategory);
        form.set('action', action);
        form.set('revision', String(data.revision));
        form.set('account', account.trim());
        result = await api.post('/ana-ledger/statement', form, config);
        if (action === 'preview') {
          setPreview(result.data);
          return;
        }
        setFile(undefined);
        setFileKey((k) => k + 1);
        setFilters(defaults);
        setTab('Analysis');
      } else result = await api.post('/ana-ledger', { action, ...params, revision: data.revision }, config);
      setData(result.data);
      if (action === 'classify') setTag(null);
      setPreview(undefined);
      if (action === 'party') {
        setParty(emptyParty);
        setFilters(defaults);
      }
      if (action !== 'load')
        setMessage(
          action === 'import'
            ? 'Statement imported.'
            : action === 'match'
              ? 'Updated unassigned transactions with unique matches.'
              : 'Ledger saved.',
        );
    } catch (e: any) {
      setError(e.response?.data?.message || 'Unable to open or save the ledger. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run();
  }, [token]);
  const parties = useMemo(
    () =>
      [...data.parties].sort((a, b) => a.vertical.localeCompare(b.vertical) || a.name.localeCompare(b.name)),
    [data.parties],
  );
  const byId = new Map(parties.map((p) => [p.id, p]));
  const accounts = new Map(data.imports.map((i) => [i.id, i.account]));
  const verticals = [...new Set(parties.map((p) => p.vertical))];
  const accountList = [...new Set(accounts.values())];
  const sectionEntries = data.entries.filter((e) => Boolean(e.statutory) === statutory);
  const unmatched = sectionEntries.filter((e) => !e.partyId).length;
  const products = [...new Set(sectionEntries.map((e) => e.product).filter((x): x is string => !!x))].sort();
  const months = [...new Set(sectionEntries.map((e) => e.date.slice(0, 7)))].sort().reverse();
  const set = (key: keyof typeof defaults, value: string) =>
    setFilters((f) => ({ ...f, [key]: value, ...(key === 'vertical' ? { party: '' } : {}) }));
  const rows = sectionEntries
    .filter((e) => {
      const p = byId.get(e.partyId),
        f = filters;
      return (
        (!f.category || e.statutory === f.category) &&
        (!f.product || (f.product === '?' ? !e.product : f.product === e.product)) &&
        (!f.month || e.date.startsWith(f.month)) &&
        (!f.from || e.date >= f.from) &&
        (!f.to || e.date <= f.to) &&
        (!f.vertical || p?.vertical === f.vertical) &&
        (!f.party ||
          (f.party === '?'
            ? !p
            : f.party.startsWith('name:')
              ? p?.name === f.party.slice(5)
              : e.partyId === f.party)) &&
        (!f.account || accounts.get(e.batch) === f.account) &&
        (!f.direction || (f.direction === 'Paid' ? e.paise < 0 : e.paise > 0)) &&
        [e.reference, e.narration, p?.name, p?.vertical, e.product, e.statutory]
          .join(' ')
          .toLowerCase()
          .includes(f.q.trim().toLowerCase())
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const groups = new Map<string, Entry[]>();
  for (const e of rows) {
    if(qty&&!e.quantity)continue;
    const p = byId.get(e.partyId);
    const key =
      group === 'Product'
        ? e.product || ''
        : group === 'Category'
          ? e.statutory || ''
          : group === 'Month'
            ? e.date.slice(0, 7)
            : group === 'Vertical'
              ? p?.vertical || ''
              : group === 'Party'
                ? p?.name || ''
                : e.partyId;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  const summary = Array.from(groups, ([key, items]) => ({
    key,
    title:
      group === 'Party within vertical' && byId.has(key)
        ? byId.get(key)!.vertical + ' / ' + byId.get(key)!.name
        : key || 'Unassigned',
    ...totals(items,qty),
    count: items.length,
  })).sort((a, b) => b.paid + b.received - (a.paid + a.received));
  function drill(key: string) {
    if (group === 'Product') set('product', key || '?');
    else if (group === 'Category') set('category', key);
    else if (group === 'Month') set('month', key);
    else if (!key) setFilters({ ...filters, vertical: '', party: '?' });
    else if (group === 'Vertical') {
      set('vertical', key);
      setGroup('Party within vertical');
    } else if (group === 'Party') set('party', 'name:' + key);
    else set('party', key);
  }
  const largest = Math.max(1, ...summary.map((r) => r.paid + r.received));
  const options = (items: string[]) => items.map((item) => <option key={item}>{item}</option>);
  const partyOptions = (filter = false) =>
    parties
      .filter((p) => !filter || !filters.vertical || p.vertical === filters.vertical)
      .map((p) => (
        <option key={p.id} value={p.id}>
          {p.vertical} / {p.name}
        </option>
      ));
  function transactions(entries: Entry[], review = false) {
    return (
      <div className="ol-scroll">
        <PaginatedTable
          resetKey={review ? 'preview' : JSON.stringify(filters)}
          rows={entries}
          renderRow={(e) => (
            <tr key={e.id}>
              <td>
                {dateLabel(e.date)}
                <small>{review ? account : accounts.get(e.batch)}</small>
              </td>
              <td className="ol-text">
                {e.narration}
                <small>{e.reference}</small>
              </td>
              <td>
                {review ? (
                  byId.has(e.partyId) ? (
                    byId.get(e.partyId)!.vertical + ' / ' + byId.get(e.partyId)!.name
                  ) : (
                    'Unassigned'
                  )
                ) : (
                  <select
                    aria-label={'Party for ' + e.narration}
                    disabled={busy}
                    value={e.partyId}
                    onChange={(ev) => void run('assign', { id: e.id, partyId: ev.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {partyOptions()}
                  </select>
                )}
              </td>
              {!review && (
                <td>
                  {tag?.id === e.id ? (
                    <form
                      className="pv-edit"
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        void run('classify', tag);
                      }}
                    >
                      <label>
                        Section
                        <select
                          value={tag.statutory}
                          onChange={(ev) => setTag({ ...tag, statutory: ev.target.value })}
                        >
                          <option value="">Party</option>
                          {options(categories)}
                        </select>
                      </label>
                      {!tag.statutory && (
                        <label>
                          Product
                          <input
                            maxLength={100}
                            list="pv-products"
                            value={tag.product}
                            onChange={(ev) => setTag({ ...tag, product: ev.target.value })}
                          />
                        </label>
                      )}
                      <label>Quantity (optional)<input type="number" min="0" step="any" value={tag.quantity} onChange={ev=>setTag({...tag,quantity:ev.target.value})}/></label>
                       <button disabled={busy}>Save</button>
                      <button type="button" onClick={() => setTag(null)}>
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() =>
                        setTag({ id: e.id, quantity:String(e.quantity??''),product: e.product || '', statutory: e.statutory || '' })
                      }
                    >
                      {e.statutory || e.product || 'Add tag'}
                    </button>
                  )}
                </td>
              )}
              {review&&<td>{e.quantity??'--'}</td>}
               <td>{e.paise < 0 ? !review&&qty?(e.quantity?units(e.quantity):'Missing qty'): money(-e.paise) : '–'}</td>
              <td>{e.paise > 0 ? !review&&qty?(e.quantity?units(e.quantity):'Missing qty'): money(e.paise) : '–'}</td>
            </tr>
          )}
        >
          <thead>
            <tr>
              <th>Date / account</th>
              <th>Bank narration / reference</th>
              <th>Vertical / party</th>
              {review&&<th>Qty</th>}
              {!review && <th>{statutory ? 'Category' : 'Product'} / section</th>}
              <th>Paid out</th>
              <th>Received</th>
            </tr>
          </thead>
          <tbody />
        </PaginatedTable>
      </div>
    );
  }
  return (
    <section className="owner-ledger" aria-busy={busy}>
      <header>
        <div>
          <small>ANA &nbsp; / &nbsp; OWNER ACCESS</small>
          <h1>Payment Tracker / {section}</h1>
          <p>Bank payments and receipts in INR</p>
        </div>
        <button disabled={busy} onClick={close}>
          ← Payment Tracker
        </button>
      </header>
      <nav className="ol-tabs">
        {['Analysis', 'Parties & verticals', 'Statements'].map((t) => (
          <button
            key={t}
            disabled={busy}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              setError('');
              setMessage('');
            }}
          >
            {t}
          </button>
        ))}
        <button disabled={busy} onClick={() => void run()}>
          Refresh
        </button>
      </nav>
      {busy && <p role="status">Working…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <datalist id="pv-products">{options(products)}</datalist>
      {tab === 'Analysis' && !sectionEntries.length && (
        <article>
          <h2>{statutory ? 'No statutory entries yet' : 'Start with your bank statements'}</h2>
          <p>
            {statutory
              ? 'Import a dedicated statement or tag a payment from Party as GST, TDS or another statutory category.'
              : 'Set up your parties, then preview a statement. Use Add tag on a transaction to assign a product or move it to Statutory.'}
          </p>
          <button onClick={() => setTab('Parties & verticals')}>Set up parties</button>{' '}
          <button className="ol-action" onClick={() => setTab('Statements')}>
            Add statement
          </button>
        </article>
      )}
      {tab === 'Analysis' && (
        <>
          <article>
            <div className="ol-fields">
              <label>
                From
                <input
                  type="date"
                  value={filters.from}
                  max={filters.to}
                  onChange={(e) => set('from', e.target.value)}
                />
              </label>
              <label>
                To
                <input
                  type="date"
                  value={filters.to}
                  min={filters.from}
                  onChange={(e) => set('to', e.target.value)}
                />
              </label>
              <label>
                Bank account
                <select value={filters.account} onChange={(e) => set('account', e.target.value)}>
                  <option value="">All accounts</option>
                  {options(accountList)}
                </select>
              </label>
              <label>
                Vertical
                <select value={filters.vertical} onChange={(e) => set('vertical', e.target.value)}>
                  <option value="">All verticals</option>
                  {options(verticals)}
                </select>
              </label>
              <label>
                Party
                <select value={filters.party} onChange={(e) => set('party', e.target.value)}>
                  <option value="">All parties</option>
                  {!filters.vertical && <option value="?">Unassigned</option>}
                  {filters.party.startsWith('name:') && (
                    <option value={filters.party}>{filters.party.slice(5)} (all matching)</option>
                  )}
                  {partyOptions(true)}
                </select>
              </label>
              {statutory ? (
                <label>
                  Category
                  <select value={filters.category} onChange={(e) => set('category', e.target.value)}>
                    <option value="">All categories</option>
                    {options(categories)}
                  </select>
                </label>
              ) : (
                <label>
                  Product
                  <select value={filters.product} onChange={(e) => set('product', e.target.value)}>
                    <option value="">All products</option>
                    <option value="?">Unassigned</option>
                    {options(products)}
                  </select>
                </label>
              )}
              <label>
                Month
                <select value={filters.month} onChange={(e) => set('month', e.target.value)}>
                  <option value="">All months</option>
                  {options(months)}
                </select>
              </label>
              <label>
                Direction
                <select value={filters.direction} onChange={(e) => set('direction', e.target.value)}>
                  <option value="">Both directions</option>
                  {options(['Paid', 'Received'])}
                </select>
              </label>
              <label>
                Search
                <input
                  placeholder="Narration or reference"
                  value={filters.q}
                  onChange={(e) => set('q', e.target.value)}
                />
              </label>
              <button onClick={() => setFilters(defaults)}>Clear filters</button>
            </div>
          </article>
          <div className="ol-head"><MeasureSwitch qty={qty} setQty={setQty}/>
           {qty&&<small>{rows.filter(e=>!e.quantity).length} entries without quantity excluded from unit totals. Use Add tag or edit a tag to enter units.</small>}</div>
           <Amounts rows={rows} qty={qty} />
          <article>
            <div className="ol-head">
              <h2>Payment breakdown</h2>
              <nav className="ol-tabs">
                {[
                  ...(statutory ? ['Category'] : ['Product']),
                  'Vertical',
                  'Party',
                  'Party within vertical',
                  'Month',
                ].map((g) => (
                  <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
                    {g}
                  </button>
                ))}
              </nav>
            </div>
            <nav className="ol-tabs" aria-label="Display">
              {['Dials', 'Graph', 'Data'].map((v) => (
                <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                  {v}
                </button>
              ))}
            </nav>
            {summary.length ? (
              view !== 'Data' ? (
                <PaymentVisuals key={group + view} qty={qty} view={view} rows={summary} select={drill} />
              ) : (
                <div className="ol-scroll">
                  <PaginatedTable
                    resetKey={group + JSON.stringify(filters)}
                    rows={summary}
                    renderRow={(r) => {
                      return (
                        <tr key={r.key}>
                          <td>
                            <button className="ol-link" onClick={() => drill(r.key)}>
                              {r.title}
                            </button>
                            <div className="ol-bar">
                              <i style={{ width: (100 * r.paid) / largest + '%' }} />
                              <b style={{ width: (100 * r.received) / largest + '%' }} />
                            </div>
                          </td>
                          <td>{r.count}</td>
                          <td>{display(r.paid)}</td>
                          <td>{display(r.received)}</td>
                          <td>{display(r.net)}</td>
                        </tr>
                      );
                    }}
                  >
                    <thead>
                      <tr>
                        <th>{group}</th>
                        <th>Entries</th>
                        <th>Paid out</th>
                        <th>Received</th>
                        <th>Net</th>
                      </tr>
                    </thead>
                    <tbody />
                  </PaginatedTable>
                </div>
              )
            ) : (
              <p>{qty&&rows.length?'No quantities recorded for this selection.':'No payments match these filters.'}</p>
            )}
          </article>
          <article>
            <div className="ol-head">
              <h2>Transactions</h2>
              <button onClick={() => setFilters({ ...defaults, party: '?' })}>
                Review unassigned ({unmatched})
              </button>
            </div>
            {transactions(rows)}
          </article>
        </>
      )}
      {tab === 'Parties & verticals' && (
        <>
          <article>
            <h2>{party.id ? 'Edit party' : 'Add party'}</h2>
            <p>
              Type a new vertical or choose one you already use. Matching uses the party name and bank
              aliases. Ambiguous payments stay unassigned.
            </p>
            <form
              className="ol-fields"
              onSubmit={(e) => {
                e.preventDefault();
                void run('party', party);
              }}
            >
              <label>
                Vertical
                <input
                  list="ol-verticals"
                  required
                  maxLength={100}
                  placeholder="e.g. Retail"
                  value={party.vertical}
                  onChange={(e) => setParty({ ...party, vertical: e.target.value })}
                />
              </label>
              <datalist id="ol-verticals">{options(verticals)}</datalist>
              <label>
                Party name
                <input
                  required
                  maxLength={100}
                  value={party.name}
                  onChange={(e) => setParty({ ...party, name: e.target.value })}
                />
              </label>
              <label>
                Bank aliases, comma separated
                <input
                  value={party.aliases}
                  onChange={(e) => setParty({ ...party, aliases: e.target.value })}
                />
              </label>
              <button className="ol-action" disabled={busy}>
                Save party
              </button>
              {party.id && (
                <button type="button" onClick={() => setParty(emptyParty)}>
                  Cancel
                </button>
              )}
            </form>
            {party.id && <p>Editing this party updates the grouping of its existing transactions.</p>}
          </article>
          <article>
            <div className="ol-head">
              <h2>Party directory ({parties.length})</h2>
              <button disabled={busy || !unmatched || !parties.length} onClick={() => void run('match')}>
                Match unassigned ({unmatched})
              </button>
            </div>
            <div className="ol-scroll">
              <PaginatedTable
                rows={parties}
                renderRow={(p) => (
                  <tr key={p.id}>
                    <td>{p.vertical}</td>
                    <td>{p.name}</td>
                    <td>{p.aliases.join(', ')}</td>
                    <td>
                      <button
                        onClick={() => {
                          setParty({ ...p, aliases: p.aliases.join(', ') });
                        }}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                )}
              >
                <thead>
                  <tr>
                    <th>Vertical</th>
                    <th>Party</th>
                    <th>Aliases</th>
                    <th />
                  </tr>
                </thead>
                <tbody />
              </PaginatedTable>
            </div>
          </article>
        </>
      )}
      {tab === 'Statements' && (
        <>
          <article>
            <h2>Import a bank statement</h2>
            <p>
              Text-based PDF, Excel (first sheet), CSV or TXT up to 10 MB. A Qty column is optional. Include date, narration and debit /
              credit columns, or signed amounts (negative for payments). Use DD/MM/YYYY or YYYY-MM-DD.
            </p>
            <form
              className="ol-fields"
              onSubmit={(e) => {
                e.preventDefault();
                void run('preview');
              }}
            >
              <label>
                Bank account label
                <input
                  required
                  list="ol-accounts"
                  maxLength={100}
                  placeholder="e.g. HDFC 1234"
                  value={account}
                  onChange={(e) => {
                    setAccount(e.target.value);
                    setPreview(undefined);
                  }}
                />
              </label>
              <datalist id="ol-accounts">{options(accountList)}</datalist>
              <label>
                Import into
                <select
                  required={statutory}
                  value={importCategory}
                  onChange={(e) => {
                    setImportCategory(e.target.value);
                    setPreview(undefined);
                  }}
                >
                  {statutory ? options(categories) : <option value="">Party</option>}
                </select>
              </label>
              <label>
                Statement file
                <input
                  key={fileKey}
                  type="file"
                  required
                  accept=".pdf,.xlsx,.xls,.csv,.tsv,.txt"
                  onChange={(e) => {
                    setFile(e.target.files?.[0]);
                    setPreview(undefined);
                  }}
                />
              </label>
              <button disabled={busy || !file || !account.trim()}>Preview statement</button>
            </form>
            <p>
              {statutory
                ? 'All entries in this file will use the selected statutory category. For mixed statements, import through Party and tag individual entries. '
                : ''}
              Reuse the same account label to detect overlaps. Only confirmed entries and statement details
              are stored.
            </p>
          </article>
          {preview && (
            <article>
              <h2>Check against the statement</h2>
              <p>
                {preview.duplicates} duplicate entries excluded ·{' '}
                {preview.entries.filter((e) => !e.partyId).length} unassigned
              </p>
              <Amounts rows={preview.entries} />
              {transactions(preview.entries, true)}
              <button
                className="ol-action"
                disabled={busy || !preview.entries.length}
                onClick={() => void run('import')}
              >
                Import {preview.entries.length} entries
              </button>
            </article>
          )}
          <article>
            <h2>Statement history across both sections</h2>
            {!data.imports.length ? (
              <p>No statements saved.</p>
            ) : (
              <div className="ol-scroll">
                <PaginatedTable
                  rows={data.imports}
                  renderRow={(i) => (
                    <tr key={i.id}>
                      <td>{i.account}</td>
                      <td>{i.file}</td>
                      <td>{new Date(i.at).toLocaleDateString('en-IN')}</td>
                      <td>{i.count}</td>
                      <td>
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                'Remove ' + i.file + ' and its ' + i.count + ' entries from this ledger?',
                              )
                            )
                              void run('removeImport', { id: i.id });
                          }}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  )}
                >
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>File</th>
                      <th>Imported</th>
                      <th>Entries</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody />
                </PaginatedTable>
              </div>
            )}
          </article>
        </>
      )}
    </section>
  );
}
