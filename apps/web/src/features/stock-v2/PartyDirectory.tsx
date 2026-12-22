import { useState } from 'react';
import { canEditCounterparty, type AppSnapshot, type AppUser, type Counterparty } from '@aapoorti-b2b/domain';
import { PartyVitalsList } from '../admin/AdminAndSupportViews';

const fields = [
  ['name', 'Name'],
  ['contactPerson', 'Contact person'],
  ['mobileNumber', 'Mobile number'],
  ['gstNumber', 'GSTIN'],
  ['city', 'City'],
  ['address', 'Address'],
  ['bankName', 'Bank name'],
  ['bankAccountNumber', 'Bank account number'],
  ['ifscCode', 'IFSC code'],
] as const;
export function PartyDirectory({
  snapshot,
  master,
  user,
  type,
  change,
  save,
  create,
}: {
  snapshot: AppSnapshot;
  master: Counterparty[];
  user: AppUser;
  type: Counterparty['type'];
  change: (type: Counterparty['type']) => void;
  create: (values: Record<string, string>) => Promise<unknown>;
  save: (id: string, values: Record<string, string>) => Promise<void>;
}) {
  const [query, search] = useState(''),
    [draft, set] = useState<Pick<Counterparty, 'id' | (typeof fields)[number][0]>>(),
    [busy, wait] = useState(false),
    [message, say] = useState(''),
    [error, fail] = useState('');
  const label = type === 'Shop' ? 'customer' : 'supplier';
  const q = query.trim().toLowerCase();
  const parties = snapshot.counterparties.filter(
    (p) =>
      p.type === type &&
      [p.name, p.contactPerson, p.mobileNumber, p.city, p.gstNumber].some((v) =>
        v?.toLowerCase().includes(q),
      ),
  );
  const editable = canEditCounterparty(user.roles, type);
  const canCreate = type === 'Shop' && user.roles.includes('Sales');
  const creating = draft?.id === '';
  function startCustomer() {
    set({ id: '', name: '', contactPerson: '', mobileNumber: '', gstNumber: '', city: '',
      address: '', bankName: '', bankAccountNumber: '', ifscCode: '' });
    say('');
    fail('');
  }
  const records = new Map(master.filter((p) => p.type === type).map((p) => [p.id, p]));
  function edit(id: string) {
    const record = records.get(id);
    if (!editable || !record) return;
    set({ ...record });
    say('');
    fail('');
  }
  async function submit() {
    if (!draft || busy || (creating ? !canCreate : !editable || !records.has(draft.id))) return;
    const values = Object.fromEntries(fields.map(([key]) => [key, (draft[key] || '').trim()]));
    values.gstNumber = values.gstNumber.toUpperCase();
    values.ifscCode = values.ifscCode.toUpperCase();
    wait(true);
    fail('');
    try {
      if (creating) await create({ ...values, type: 'Shop' });
      else await save(draft.id, values);
      say((type === 'Shop' ? 'Customer' : 'Supplier') + (creating ? ' created' : ' updated') + ' · ' + values.name);
      set(undefined);
      search('');
    } catch (e: any) {
      fail(e.response?.data?.message || e.message || 'Could not save changes. Try again.');
    } finally {
      wait(false);
    }
  }
  if (draft && (creating ? canCreate : editable))
    return (
      <section className="panel">
        <h2>{creating ? 'Create' : 'Edit'} {label}</h2>
        <p>Use N/A for an unregistered GSTIN or unavailable bank details.</p>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {fields.map(([key, title]) => (
            <label key={key} className={key === 'address' ? 'wide-field' : ''}>
              {title}
              <input
                required
                disabled={busy}
                type={key === 'mobileNumber' ? 'tel' : 'text'}
                value={draft[key] || ''}
                onChange={(e) => set({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          {error && (
            <p className="wide-field" role="alert">
              {error}
            </p>
          )}
          <div className="payment-card-actions wide-field">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? 'Saving…' : creating ? 'Save customer' : 'Save changes'}
            </button>
            <button
              type="button"
              className="ghost-button"
              disabled={busy}
              onClick={() => {
                set(undefined);
                fail('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      </section>
    );
  return (
    <>
      <div className="segmented-tabs">
        {(['Shop', 'Supplier'] as const).map((t) => (
          <button
            type="button"
            key={t}
            className={type === t ? 'primary-button' : 'ghost-button'}
            onClick={() => {
              change(t);
              search('');
              say('');
            }}
          >
            {t === 'Shop' ? 'Customers' : 'Suppliers'}
          </button>
        ))}
      </div>
      {canCreate && (
        <button type="button" className="primary-button" onClick={startCustomer}>
          + Create Party
        </button>
      )}
      {message && (
        <p role="status" className="message success">
          {message}
        </p>
      )}
      <label>
        Search {label}s
        <input
          type="search"
          value={query}
          placeholder="Name, mobile, city or GSTIN"
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <PartyVitalsList
        key={type + q}
        snapshot={snapshot}
        parties={parties}
        type={type}
        actions={
          editable
            ? (id) =>
                records.has(id) ? (
                  <button type="button" className="ghost-button" onClick={() => edit(id)}>
                    Edit {label}
                  </button>
                ) : (
                  <small>Order history only · no saved {label} record</small>
                )
            : undefined
        }
      />
    </>
  );
}
