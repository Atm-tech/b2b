import { useState } from 'react';
import { PaginatedTable } from '../../components/PaginatedTable';
const money = (x: number) => (x / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const options = (arr: string[]) => [...new Set(arr)].sort().map((x) => <option key={x}>{x}</option>);
export type Review = {
  id: string;
  ref: string;
  name: string;
  vertical: string;
  date: string;
  amount: number;
  account: string;
  cheque?: string;
  bookRef?: string;
  brs?: string;
  through?: string;
  reason: string;
  check: string;
  stale: boolean;
  candidates: {
    proof: string;
    day: string;
    delta: number;
    label: string;
    signal: string;
    rail: string;
    tail: string;
  }[];
  saved?: { proof: string; note: string; at: string; label: string };
};
const explain: Record<string, string> = {
  'No reference': 'No cheque number or BRS date. Check the transfer reference and beneficiary.',
  Unmatched: 'No exact reference and amount match. Check NEFT / RTGS narration or cheque clearing.',
  Ambiguous: 'Several records share a key. Check repeated cheques and reversals.',
  'Conflicting details': 'Ledger and book disagree. Compare both with the statement.',
  'Outside coverage': 'Upload a full statement through the clearing date.',
  'BRS date differs': 'Check the bank posting date against the BRS date.',
};
export function BankHelper({
  rows,
  save,
  busy,
}: {
  rows: Review[];
  save: (id: string, proof: string, note: string, undo: boolean) => Promise<boolean>;
  busy: boolean;
}) {
  const [filter, by] = useState('Pending'),
    [query, find] = useState(''),
    [why, reason] = useState(''),
    [account, bank] = useState('');
  const [selected, choose] = useState(''),
    [note, write] = useState(''),
    [message, say] = useState('');
  const total = (a: Review[]) => money(a.reduce((s, x) => s + x.amount, 0));
  const pending = rows.filter((r) => r.reason !== 'Owner match');
  const groups: Record<string, Review[]> = {
    Pending: pending,
    'One option': pending.filter((r) => r.candidates.length === 1),
    'Multiple options': pending.filter((r) => r.candidates.length > 1),
    'No option': pending.filter((r) => !r.candidates.length),
    'Owner approved': rows.filter((r) => r.reason === 'Owner match'),
  };
  const list = groups[filter]
    .filter(
      (r) =>
        (!why || r.reason === why) &&
        (!account || r.account === account) &&
        [
          r.name,
          r.vertical,
          r.ref,
          r.cheque,
          r.bookRef,
          (r.amount / 100).toString(),
          ...r.candidates.flatMap((c) => [c.label, c.tail]),
        ]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.amount - a.amount);
  function clear() {
    choose('');
    write('');
    say('');
  }
  async function confirm(r: Review, undo: boolean) {
    const ok = await save(r.id, selected, note.trim(), undo);
    clear();
    say(
      ok
        ? (undo ? 'Approval removed. ' : 'Match saved. ') + r.ref
        : 'Could not save. Refresh and check for a newer upload.',
    );
  }
  return (
    <article>
      <details>
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
          Bank helper · {pending.length} outgoing to review · {total(pending)}
        </summary>
        <p>
          Listed parties with posted outgoing vouchers in the selected dates. Use the filters here
          independently of the charts. A missing match does not mean the party is unpaid.
        </p>
        <nav className="ol-tabs">
          {Object.keys(groups).map((k) => (
            <button
              key={k}
              disabled={busy}
              aria-pressed={filter === k}
              onClick={() => {
                clear();
                reason('');
                by(k);
              }}
            >
              {k} ({groups[k].length})
            </button>
          ))}
        </nav>
        <div className="ol-fields">
          <label>
            Reason
            <select
              value={why}
              onChange={(e) => {
                clear();
                reason(e.target.value);
              }}
            >
              <option value="">All reasons</option>
              {options(groups[filter].map((r) => r.reason))}
            </select>
          </label>
          <label>
            Bank account
            <select
              value={account}
              onChange={(e) => {
                clear();
                bank(e.target.value);
              }}
            >
              <option value="">All accounts</option>
              {options(rows.map((r) => r.account))}
            </select>
          </label>
          <label>
            Party, amount, voucher or reference
            <input
              value={query}
              onChange={(e) => {
                clear();
                find(e.target.value);
              }}
            />
          </label>
        </div>
        <h2>
          {list.length} vouchers · {total(list)}
        </h2>
        <p>
          Suggestions use the same account, outgoing amount and a 7-day window on either side. Check the
          beneficiary and bank reference before approving. The last four characters alone are insufficient.
          Prior approvals provide name hints only.
        </p>
        {message && <p role="status">{message}</p>}
        <div className="ol-scroll">
          <PaginatedTable
            rows={list}
            resetKey={JSON.stringify([filter, query, why, account, rows.length])}
            renderRow={(r) => (
              <tr key={r.id}>
                <td className="ol-text">
                  <strong>{r.name}</strong>
                  <small>
                    {r.vertical} · {r.date}
                  </small>
                  <small>{r.ref}</small>
                  <b>{money(r.amount)}</b>
                </td>
                <td className="ol-text">
                  Bank {r.account} · {r.reason}
                  <small>Statement through {r.through || 'unknown'}</small>
                  <small>
                    Ledger {r.cheque || '—'} · Book {r.bookRef || '—'} · BRS {r.brs || '—'}
                  </small>
                  <small>Voucher check · {r.check}</small>
                  {explain[r.reason]}
                </td>
                <td className="ol-text" style={{ minWidth: 260 }}>
                  {r.saved ? (
                    <>
                      {r.stale && <strong>Evidence changed. Approval inactive.</strong>}
                      <p>
                        {r.saved.label} · {r.saved.note}
                      </p>
                      <small>{r.saved.at.slice(0, 10)}</small>
                      <button disabled={busy} onClick={() => confirm(r, true)}>
                        Undo approval
                      </button>
                    </>
                  ) : (
                    <>
                      {!r.candidates.length && (
                        <p>
                          No unique unused row. Check the original statement for combined payments, missing
                          dates or reversals. Correct the source and upload again.
                        </p>
                      )}
                      {r.candidates.map((c) => (
                        <div key={c.proof}>
                          <strong>
                            {c.day} · {c.rail} {c.tail ? '…' + c.tail : ''}
                          </strong>
                          <p>{c.label || 'No beneficiary text'}</p>
                          <small>
                            {c.signal} · {c.delta === 0 ? 'Same date' : c.delta + ' days'}
                          </small>
                          {selected === c.proof ? (
                            <>
                              <label>
                                Verification note
                                <input
                                  value={note}
                                  maxLength={160}
                                  placeholder="How did you verify this payment?"
                                  onChange={(e) => write(e.target.value)}
                                />
                              </label>
                              <button
                                disabled={busy || note.trim().length < 4}
                                className="ol-action"
                                onClick={() => confirm(r, false)}
                              >
                                Confirm match
                              </button>
                              <button disabled={busy} onClick={clear}>
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              disabled={busy}
                              onClick={() => {
                                clear();
                                choose(c.proof);
                              }}
                            >
                              Review match
                            </button>
                          )}
                        </div>
                      ))}
                    </>
                  )}
                </td>
              </tr>
            )}
          >
            <thead>
              <tr>
                <th>Posted voucher</th>
                <th>Matching keys</th>
                <th>Bank evidence</th>
              </tr>
            </thead>
            <tbody />
          </PaginatedTable>
        </div>
      </details>
    </article>
  );
}
