import { useState } from 'react';
import { PaginatedTable } from '../../components/PaginatedTable';
import type { Review } from './BankHelper';

export type Mapping = { party: string; beneficiary: string; at: string };
const key = (name: string) =>
  name
    .toUpperCase()
    .replace(/&/g, 'AND')
    .replace(/[^A-Z0-9]/g, '');
export function PartyMappings({
  parties,
  mappings,
  rows,
  busy,
  save,
}: {
  parties: string[];
  mappings: Mapping[];
  rows: Review[];
  busy: boolean;
  save: (party: string, beneficiary: string, remove: boolean) => Promise<string>;
}) {
  const [party, pick] = useState(''),
    [name, type] = useState(''),
    [search, find] = useState(''),
    [msg, say] = useState(''),
    [remove, ask] = useState<Mapping>();
  const shared = mappings.filter((m) => key(m.beneficiary) === key(name) && m.party !== party);
  const list = mappings.filter((m) =>
    (m.party + ' ' + m.beneficiary).toLowerCase().includes(search.toLowerCase().trim()),
  );
  const examples = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.name !== party) continue;
    for (const c of r.candidates)
      for (const part of c.label.split('/')) {
        const label = part.trim();
        if (
          key(label).length < 3 ||
          /^(PARTYPAYMENT|PAYMENT|NEFT|RTGS|INF|IMPS|UPI|CTS|CASH|BANK|TRANSFER)$/.test(key(label))
        )
          continue;
        if (!examples.has(label)) examples.set(label, new Set());
        examples.get(label)!.add(r.ref);
      }
  }
  async function submit(p: string, b: string, del: boolean) {
    const error = await save(p, b, del);
    say(error || (del ? 'Removed ' : 'Saved ') + b + ' for ' + p);
    if (!error) {
      ask(undefined);
      type('');
      find('');
    }
  }
  return (
    <article>
      <details>
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
          Party Mapping Master · {mappings.length} names saved
        </summary>
        <p>
          Link one ledger party to multiple bank names. The Bank helper checks each name against complete
          sections of the bank narration. Saving a name never approves a payment.
        </p>
        <div className="ol-fields">
          <label>
            Ledger party
            <select
              value={party}
              disabled={busy}
              onChange={(e) => {
                pick(e.target.value);
                type('');
                say('');
                ask(undefined);
              }}
            >
              <option value="">Choose party</option>
              {parties.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Beneficiary as shown by bank
            <input
              maxLength={72}
              value={name}
              disabled={busy}
              onChange={(e) => {
                type(e.target.value);
                say('');
              }}
              placeholder="One bank name"
            />
          </label>
        </div>
        {party && examples.size > 0 && (
          <>
            <p>Possible names from bank entries. Verify the relationship before saving.</p>
            <div className="ol-tabs">
              {[...examples].map(([label, refs]) => (
                <button
                  disabled={busy}
                  key={label}
                  aria-pressed={label === name}
                  onClick={() => {
                    type(label);
                    say('');
                  }}
                >
                  {label} · {refs.size}
                </button>
              ))}
            </div>
          </>
        )}
        {shared.length > 0 && (
          <p role="alert">
            Already linked to {shared.map((m) => m.party).join(', ')}. Shared names require extra
            verification.
          </p>
        )}
        <button
          className="ol-action"
          disabled={busy || !party || !name.trim()}
          onClick={() => submit(party, name.trim(), false)}
        >
          Save verified name
        </button>
        {msg && <p role="status">{msg}</p>}
        {mappings.length > 0 && (
          <>
            <label>
              Search saved names
              <input value={search} onChange={(e) => find(e.target.value)} />
            </label>
            <div className="ol-scroll">
              <PaginatedTable
                rows={list}
                resetKey={search + mappings.length}
                renderRow={(m) => (
                  <tr key={JSON.stringify([m.party, m.beneficiary])}>
                    <td>{m.party}</td>
                    <td>{m.beneficiary}</td>
                    <td>{m.at.slice(0, 10)}</td>
                    <td>
                      {remove === m ? (
                        <>
                          <button disabled={busy} onClick={() => submit(m.party, m.beneficiary, true)}>
                            Confirm removal
                          </button>
                          <button onClick={() => ask(undefined)}>Cancel</button>
                        </>
                      ) : (
                        <button disabled={busy} onClick={() => ask(m)}>
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              >
                <thead>
                  <tr>
                    <th>Party</th>
                    <th>Bank name</th>
                    <th>Added</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody />
              </PaginatedTable>
            </div>
          </>
        )}
      </details>
    </article>
  );
}
