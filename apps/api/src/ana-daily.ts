import express from 'express';
import multer from 'multer';
import * as X from 'xlsx';
import { createHash } from 'node:crypto';

type Db = { query: (sql: string, args?: any[]) => Promise<{ rows: any[] }> };
type Line = {
  date: string;
  name: string;
  value: number;
  kind: string;
  ref: string;
  cheque?: string;
  brs?: string;
  head?: string;
  account?: string;
  status?: string;
  qty?: number;
};
type Pack = {
  master: Record<string, string[]>;
  ledger: Record<string, Line>;
  reports: Record<string, Line>;
  sales: Record<string, number>;
  bank: Record<string, string[]>;
  coverage: Record<string, string[]>;
  excluded: Record<string, boolean>;
  asOf: string;
};
const empty = (): Pack => ({
  master: {},
  ledger: {},
  reports: {},
  sales: {},
  bank: {},
  coverage: {},
  excluded: {},
  asOf: '',
});
const clean = (x: unknown) => String(x ?? '').trim();
const norm = (x: unknown) =>
  clean(x)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
const hash = (s: string) => createHash('sha256').update(s).digest('base64url');
class Invalid extends Error {}
function date(x: unknown) {
  if (typeof x === 'number' && x > 30000 && x < 80000) return X.SSF.format('yyyy-mm-dd', Math.floor(x));
  const m = clean(x).match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  const d = m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : clean(x);
  return /^20\d\d-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().startsWith(d)
    ? d
    : '';
}
function money(x: unknown) {
  const n = Math.round(Number(clean(x).replace(/,/g, '')) * 100);
  if (!Number.isSafeInteger(n)) throw new Invalid('Invalid amount in report.');
  return n;
}
const cheque = (x: unknown) =>
  norm(x)
    .replace(/^CHEQUE/, '')
    .replace(/^0+/, '');
const key = (a: string, v: number, t: string) => a + '.' + hash([a, v, t].join('|'));
const excluded = /EXPENSE|TRANSPORT|RADIO|FIXED ASSET|PETTY CASH/i;
const vertical = (s: string) => (/^PACKING$/i.test(s) ? 'Groceries' : s);
function hint(s: string) {
  const n = norm(s);
  if (/^(GROCERY|GROCERIES|PACKING)/.test(n)) return 'Groceries';
  if (n.startsWith('GARMENT')) return 'GARMENT';
  return ['FMCG', 'HOUSEHOLD', 'FOOTMART', 'W-WEAR', 'RAIN'].find((x) => n.startsWith(norm(x)));
}
export function parseDaily(files: Buffer[], asOf: string) {
  const p = empty(),
    sources: string[] = [],
    seen = new Set<string>();
  if (!date(asOf) || date(asOf) !== asOf) throw new Invalid('Choose a valid reporting date.');
  p.asOf = asOf;
  const year = +asOf.slice(0, 4) - (asOf.slice(5, 7) < '04' ? 1 : 0),
    start = year + '-04-01',
    end = year + 1 + '-04-01';
  let skipped = 0;
  for (const file of files) {
    let b: X.WorkBook;
    try {
      b = X.read(file, { type: 'buffer', cellStyles: false, cellHTML: false, sheetRows: 100002 });
    } catch {
      throw new Invalid('Cannot open workbook. Use an unlocked Excel export.');
    }
    const bank = /^\d+ BANK$/i.test(b.SheetNames[0]);
    for (const sheet of bank ? b.SheetNames : b.SheetNames.slice(0, 1)) {
      const ws = b.Sheets[sheet];
      const range = X.utils.decode_range(ws['!fullref'] || ws['!ref'] || 'A1');
      if (range.e.r > 100000 || range.e.c > 100) throw new Invalid('Split large exports before uploading.');
      const [header, ...rows] = X.utils.sheet_to_json<any[]>(ws, {
        header: 1,
        blankrows: false,
        defval: null,
      });
      const h = header?.map(norm) || [];
      const source =
        h[0] === 'SUPPLIERNAME' && h[1] === 'REMARKS'
          ? 'Parties'
          : h.slice(0, 9).join(',') === 'LEDGER,TYPE,ENTRYNO,ENTRYDATE,CHQDATE,CHQNO,BRSDATE,DEBIT,CREDIT'
            ? 'Ledger'
            : h[3] === 'VOUCHERTYPE' && h[17] === 'CREDIT'
              ? 'Book'
              : h[5] === 'PETTYCASHHEAD'
                ? 'Petty cash'
                : h[0] === 'RECEIPTNO' && h[10] === 'RECEIVEQUANTITY'
                  ? 'GRC'
                  : h[0] === 'INVOICENO' && h[5] === 'NETAMOUNT'
                    ? 'Invoices'
                    : h[1] === 'NETAMTTOTAL'
                      ? 'Sales'
                      : bank && ['TXNDATE', 'DATE', 'TRANSACTIONID'].includes(h[1])
                        ? sheet
                        : '';
      if (!source || seen.has(source))
        throw new Invalid('Choose one export per source using the original column layout.');
      seen.add(source);
      if (source === 'Petty cash') {
        skipped += rows.length;
        continue;
      }
      sources.push(source);
      for (const [i, r] of rows.entries()) {
        const bad = () => {
          throw new Invalid(source + ' row ' + (i + 2) + ' is incomplete or duplicated.');
        };
        if (source === 'Parties') {
          const n = norm(r[0]),
            v = vertical(clean(r[1]));
          if (!n || !v) bad();
          if (excluded.test(v)) {
            skipped++;
            continue;
          }
          const list = (p.master[n] ??= []);
          if (!list.includes(v)) list.push(v);
          continue;
        }
        if (bank) {
          const account = sheet.split(' ')[0],
            ic = h[1] === 'TRANSACTIONID',
            ch = h[1] === 'DATE';
          const d = date(r[ic ? 2 : 1]);
          if (!d) bad();
          if (d < start || d > end || d > asOf) continue;
          const v = ic
            ? money(r[7]) * (norm(r[6]) === 'DR' ? 1 : -1)
            : money(r[ch ? 4 : 5]) - money(r[ch ? 5 : 6]);
          const c = cheque(r[ch ? 3 : 4]);
          const span = (p.coverage[account] ??= [d, d]);
          if (d < span[0]) span[0] = d;
          if (d > span[1]) span[1] = d;
          // No account balances, descriptions or raw bank records enter storage.
          for (const token of [d, ...(c ? ['#' + c] : [])]) {
            const k = key(account, v, token);
            (p.bank[k] ??= []).push(d + hash(account + ':' + d + ':' + v + ':' + c));
          }
          continue;
        }
        if (source === 'Sales') {
          if (norm(r[0]) === 'GRANDTOTAL') continue;
          const d = date(r[0]);
          if (!d || d in p.sales || !clean(r[1])) bad();
          if (d >= start && d < end) p.sales[d] = money(r[1]);
          continue;
        }
        const ledger = source === 'Ledger',
          book = source === 'Book',
          grc = source === 'GRC';
        const kind = ledger ? clean(r[1]) : book ? 'PAY' : grc ? 'GRC' : 'Sale Invoice';
        if (
          (book && clean(r[3]) !== 'Voucher (AR/AP)') ||
          !['PAY', 'GRC', 'GRT', 'CASH', 'Sale Invoice', 'Credit Journal'].includes(kind)
        ) {
          skipped++;
          continue;
        }
        const ref = clean(r[ledger || book ? 2 : 0]),
          name = clean(r[ledger ? 0 : book || grc ? 5 : 3]),
          d = date(r[ledger ? 3 : 1]);
        if (!ref && !name && !d) continue;
        if (!ref || !d || !name || (ledger && !clean(r[7]) && !clean(r[8]))) bad();
        if (d < start || d >= end) continue;
        const id = kind + '|' + ref;
        if ((book && excluded.test(clean(r[4]))) || excluded.test(name)) {
          p.excluded[id] = true;
          skipped++;
          continue;
        }
        const value = ledger
          ? (money(r[7]) - money(r[8])) * (['GRC', 'Credit Journal'].includes(kind) ? -1 : 1)
          : book
            ? money(r[17]) - money(r[16])
            : money(r[grc ? 2 : 5]);
        const dest = ledger ? p.ledger : p.reports;
        if (dest[id] || (!ledger && !book && !clean(r[grc ? 2 : 5]))) bad();
        const line: Line = (dest[id] = { kind, ref, name, date: d, value });
        if (book || ledger) {
          line.cheque = cheque(r[book ? 9 : 5]);
          line.brs = date(r[book ? 13 : 6]);
        }
        if (book) {
          line.account = clean(r[0]).split(' ').pop();
          line.head = clean(r[4]).split('[').pop()?.split(']')[0];
          line.status = clean(r[12]);
        }
        if (grc) {
          line.qty = Number(r[10]);
          if (!Number.isFinite(line.qty)) bad();
          line.head = clean(r[8]);
        }
      }
    }
  }
  if (
    !Object.keys(p.ledger).length &&
    !Object.keys(p.master).length &&
    !Object.keys(p.reports).length &&
    !Object.keys(p.sales).length &&
    !Object.keys(p.bank).length
  )
    throw new Invalid('No supported rows in the selected financial year.');
  if (!sources.length) throw new Invalid('Petty cash is excluded.');
  return { p, sources, skipped };
}

const same = (a: any, b: any) =>
  JSON.stringify(a, Object.keys(a || {}).sort()) === JSON.stringify(b, Object.keys(b || {}).sort());
export function project(p: Pack) {
  const used = new Map<string, number>();
  const entries = Object.entries(p.ledger).flatMap(([id, l]) => {
    if (p.excluded[id]) return [];
    const r = p.reports[id],
      names = p.master[norm(l.name)] || [],
      h = hint(r?.head || '');
    const vertical =
      names.length === 1 && (!h || names.includes(h))
        ? names[0]
        : h && names.includes(h)
          ? h
          : names.length
            ? 'Needs review'
            : 'Unlisted';
    const checks = ['PAY', 'GRC', 'Sale Invoice'].includes(l.kind);
    const issues = !checks
      ? []
      : !r
        ? ['Missing report']
        : [
            ...(l.value !== r.value ? ['Amount'] : []),
            ...(norm(l.name) !== norm(r.name) ? ['Party'] : []),
            ...(l.date !== r.date ? ['Date'] : []),
          ];
    let bank = '',
      candidate = '';
    if (l.kind === 'PAY' && l.date <= p.asOf) {
      const account = r?.account || '',
        span = p.coverage[account],
        brs = l.brs || r?.brs,
        ref = r?.cheque || l.cheque;
      const matches = (t: string) =>
        (p.bank[key(account, l.value, t)] || []).filter((x) => x.slice(0, 10) <= p.asOf);
      const candidates = ref ? matches('#' + ref) : brs ? matches(brs) : [];
      if (!span) bank = 'No bank data';
      else if ((l.cheque && r?.cheque && l.cheque !== r.cheque) || (l.brs && r?.brs && l.brs !== r.brs))
        bank = 'Conflicting details';
      else if (candidates.length === 1) {
        candidate = candidates[0];
        used.set(candidate, (used.get(candidate) || 0) + 1);
        bank =
          brs && candidate.slice(0, 10) !== brs
            ? 'BRS date differs'
            : ref
              ? 'Cheque match'
              : 'BRS date match';
      } else
        bank = candidates.length
          ? 'Ambiguous'
          : (brs || l.date) > span[1] || (brs || l.date) < span[0]
            ? 'Outside coverage'
            : !ref && !brs
              ? 'No reference'
              : 'Unmatched';
    }
    return [
      {
        date: l.date,
        kind: l.kind,
        name: l.name,
        ref: l.ref,
        value: l.value,
        vertical,
        qty: r?.qty,
        check: issues.join(', ') || (checks ? 'Matched' : ''),
        report: r?.value,
        detail: issues.length && r ? r.date + ' / ' + r.name : '',
        status: r?.status,
        bank,
        candidate,
      },
    ];
  });
  const extra = Object.entries(p.reports)
    .filter(([id, r]) => !p.excluded[id] && !p.ledger[id] && r.date <= p.asOf)
    .map(([, r]) => ({ date: r.date, name: r.name, ref: r.ref, kind: r.kind, value: r.value }));
  return {
    entries: entries.map(({ candidate, ...e }) => ({
      ...e,
      bank: candidate && used.get(candidate)! > 1 ? 'Ambiguous' : e.bank,
    })),
    extra,
    asOf: p.asOf,
    parties: Object.keys(p.master).length,
    coverage: p.coverage,
    sales: p.sales,
  };
}
export async function initializeDaily(db: Db) {
  await db.query(
    'CREATE TABLE IF NOT EXISTS ana_daily_packs(owner_id bigint PRIMARY KEY, revision integer NOT NULL, pack jsonb NOT NULL, history jsonb NOT NULL)',
  );
}
export async function daily(db: Db, owner: number, batch?: ReturnType<typeof parseDaily>, confirm?: string) {
  if (confirm) await db.query('SELECT pg_advisory_xact_lock(7162,$1::int)', [owner]);
  const row = (await db.query('SELECT * FROM ana_daily_packs WHERE owner_id=$1', [owner])).rows[0];
  const pack: Pack = row?.pack || empty(),
    history = row?.history || [];
  let revision = row?.revision || 0;
  if (!batch) return { ...project(pack), revision, history };
  const { p, sources, skipped } = batch;
  if (pack.asOf && p.asOf < pack.asOf)
    throw new Invalid('Use the current reporting date or later. Filter earlier dates in Party.');
  let added = 0,
    updated = 0;
  // Bank sheets are complete snapshots per account. Remove stale match keys.
  for (const k of Object.keys(pack.bank)) {
    if (p.coverage[k.split('.')[0]] && !(k in p.bank)) {
      delete pack.bank[k];
      updated++;
    }
  }
  for (const field of ['ledger', 'reports', 'sales', 'master', 'excluded', 'bank', 'coverage'] as const) {
    const target: Record<string, any> = pack[field];
    for (const [k, v] of Object.entries(p[field])) {
      if (same(target[k], v)) continue;
      if (k in target) updated++;
      else added++;
      target[k] = v;
    }
  }
  const changed = !!(added || updated || pack.asOf !== p.asOf);
  pack.asOf = p.asOf;
  const token = hash(revision + JSON.stringify(batch));
  const info = { sources, added, updated, skipped, asOf: p.asOf, at: new Date().toISOString() };
  if (confirm) {
    if (confirm !== token || !changed) throw new Invalid('Preview the latest changes again.');
    history.unshift(info);
    history.splice(60);
    await db.query(
      'INSERT INTO ana_daily_packs(owner_id,revision,pack,history) VALUES($1,$2,$3,$4) ON CONFLICT(owner_id) DO UPDATE SET revision=excluded.revision,pack=excluded.pack,history=excluded.history',
      [owner, ++revision, pack, JSON.stringify(history)],
    );
  }
  return { ...project(pack), revision, history, preview: confirm ? undefined : { ...info, token, changed } };
}
export function createDailyRouter(deps: { transaction: <T>(run: (db: Db) => Promise<T>) => Promise<T> }) {
  const router = express.Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 8, fileSize: 12 * 1024 * 1024, fields: 2 },
  }).array('files', 8);
  const handle: express.RequestHandler = async (req, res, next) => {
    try {
      const batch =
        req.method === 'POST'
          ? parseDaily(
              (req.files as Express.Multer.File[]).map((f) => f.buffer),
              req.body.asOf,
            )
          : undefined;
      res.json(await deps.transaction((db) => daily(db, res.locals.owner, batch, req.body?.confirm)));
    } catch (e) {
      if (e instanceof Invalid) res.status(400).json({ message: e.message });
      else next(e);
    }
  };
  router.get('/', handle);
  router.post(
    '/',
    (req, res, next) =>
      upload(req, res, (e) =>
        e ? res.status(400).json({ message: 'Select up to eight files, 12 MB each.' }) : next(),
      ),
    handle,
  );
  return router;
}
