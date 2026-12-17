import { parseStatement } from './owner-statement.js';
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
  document?: string;
  cheque?: string;
  brs?: string;
  head?: string;
  account?: string;
  status?: string;
  qty?: number;
};
type Pack = {
  bills: Record<string, Bill[]>;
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
  bills: {},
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
const fy = (d: string) => Number(d.slice(0, 4)) - (d.slice(5, 7) < '04' ? 1 : 0);
const channelNames = ['Best Price card', 'Market 2', 'Market 4'];
type Bill = { name: string; vertical: string; ref: string; due: string; value: number };
export function parseMarket(file: Buffer, asOf: string, source = 'Market ledger') {
  if (!asOf || date(asOf) !== asOf) throw new Invalid('Choose a reporting date.');
  const p = empty();
  p.asOf = asOf;
  const book = X.read(file, { type: 'buffer', sheets: 0, sheetRows: 100002 });
  const sheet = book.Sheets[book.SheetNames[0]];
  const range = X.utils.decode_range(sheet['!fullref'] || sheet['!ref'] || 'A1');
  if (range.e.r > 100000 || range.e.c > 100) throw new Invalid('Split large reports before uploading.');
  const rows = X.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: null, blankrows: true });
  const start = rows.findIndex(
    (r) =>
      r.map(norm).join(',') ===
      'OWNERSITE,LEDGER,SUBLEDGER,TYPE,ENTRYNO,ENTRYDATE,REFNO,REFDATE,NARRATION,PARTICULARS,CHQDATE,CHQNO,BRSDATE,DEBIT,CREDIT',
  );
  if (start < 0) throw new Invalid('Use the original Ledger Detail export for both markets.');
  let skipped = 0;
  for (let i = start + 1; i < rows.length; i++) {
    const r = rows[i];
    if (norm(r[3]) !== 'DEBITJOURNAL') {
      skipped++;
      continue;
    }
    const ledger = norm(r[1]),
      kind = ledger === 'MKTATM2' ? 'Market 2' : ledger.startsWith('MKT4GOVINDPURA') ? 'Market 4' : '';
    if (!kind) throw new Invalid('Unknown market at row ' + (i + 1));
    const d = date(r[5]),
      ref = clean(r[4]),
      match = clean(r[9]).match(/^([^\n]+?)\s*\(SUNDRY CREDITORS FOR \[([^\]]+)\]\)/i);
    if (!d || !ref || !match) throw new Invalid('Check supplier journal at row ' + (i + 1));
    if (d > asOf || excluded.test(match[0]) || (source !== 'Market ledger' && source !== kind)) {
      skipped++;
      continue;
    }
    const id = kind + '|' + fy(d) + '|' + ref,
      value = money(r[14]);
    if (value <= 0 || money(r[13]) !== 0 || p.ledger[id])
      throw new Invalid('Repeated reference or unexpected cash direction at row ' + (i + 1));
    p.ledger[id] = {
      kind,
      date: d,
      ref,
      name: match[1].trim(),
      value,
      head: match[2],
      document: clean(r[6]),
      status: 'Posting not verified',
    };
  }
  if (!Object.keys(p.ledger).length) throw new Invalid('No supplier journals for this market and date.');
  return { p, sources: [source], skipped };
}
export async function parseFeed(
  files: { originalname: string; buffer: Buffer }[],
  asOf: string,
  source: string,
) {
  if (!source || source === 'Daily reports')
    return parseDaily(
      files.map((f) => f.buffer),
      asOf,
    );
  if (!asOf || date(asOf) !== asOf || files.length !== 1)
    throw new Invalid('Choose one file and a reporting date.');
  const p = empty();
  p.asOf = asOf;
  let skipped = 0;
  if (source === 'Market ledger') return parseMarket(files[0].buffer, asOf);
  if (source === 'Open bills') {
    const book = X.read(files[0].buffer, { type: 'buffer', raw: true, sheetRows: 50002 });
    const [h, ...rows] = X.utils.sheet_to_json<any[]>(book.Sheets[book.SheetNames[0]], {
      header: 1,
      defval: null,
      blankrows: false,
    });
    if (h?.map(norm).join(',') !== 'PARTY,VERTICAL,BILLNO,DUEDATE,OUTSTANDING' || rows.length > 50000)
      throw new Invalid('Use the open bills template, up to 50,000 rows.');
    const bills: Bill[] = [],
      seen = new Set<string>();
    for (const [i, row] of rows.entries()) {
      const [name, v, ref] = row.map(clean),
        due = date(row[3]),
        value = money(row[4]);
      if (excluded.test(name + ' ' + v)) {
        skipped++;
        continue;
      }
      const id = JSON.stringify([norm(name), norm(vertical(v)), ref]);
      if (!norm(name) || !ref || !due || !clean(row[4]) || value < 0 || seen.has(id))
        throw new Invalid('Invalid or duplicate open bill on row ' + (i + 2));
      seen.add(id);
      if (value) bills.push({ name, vertical: vertical(v), ref, due, value });
    }
    if (!seen.size) throw new Invalid('Include at least one bill. Use zero for a settled balance.');
    p.bills[asOf] = bills;
  } else {
    if (!channelNames.includes(source)) throw new Invalid('Unknown payment feed.');
    const card = source === channelNames[0];
    let rows;
    try {
      // Market teams can also export the standard accounting ledger.
      const excel = !card && /\.xlsx?$/i.test(files[0].originalname);
      const book = excel ? X.read(files[0].buffer, { type: 'buffer', sheets: 0, sheetRows: 2 }) : undefined;
      if (book && /ledger detail/i.test(book.SheetNames[0]))
        return parseMarket(files[0].buffer, asOf, source);
      if (book && norm(book.Sheets[book.SheetNames[0]].A1?.v) === 'LEDGER') {
        const batch = parseDaily([files[0].buffer], asOf);
        const lines = Object.values(batch.p.ledger);
        rows = lines
          .filter((r) => r.kind === 'CASH')
          .map((r) => ({ date: r.date, reference: r.ref, narration: r.name, paise: -r.value }));
        skipped += batch.skipped + lines.length - rows.length;
      } else rows = await parseStatement(files[0]);
    } catch (e) {
      throw new Invalid(e instanceof Error ? e.message : 'Unreadable statement.');
    }
    const occurrences = new Map<string, number>();
    for (const row of rows) {
      if (
        row.date > asOf ||
        excluded.test(row.narration) ||
        (card && !/BESTPRICE/.test(norm(row.narration)))
      ) {
        skipped++;
        continue;
      }
      const name = card ? 'BEST PRICE' : row.narration.trim();
      const digest = hash(JSON.stringify([row.date, norm(row.narration), row.paise]));
      const n = (occurrences.get(digest) || 0) + 1;
      occurrences.set(digest, n);
      const ref = row.reference || 'auto-' + digest.slice(0, 16) + '-' + n;
      const id = source + '|' + fy(row.date) + '|' + ref;
      if (p.ledger[id]) throw new Invalid('Repeated transaction reference. Supply distinct references.');
      p.ledger[id] = { kind: source, date: row.date, ref, name, value: -row.paise };
    }
    if (!Object.keys(p.ledger).length)
      throw new Invalid(
        card
          ? 'No Best Price transactions found through this date.'
          : 'No cash entries found through this date.',
      );
  }
  return { p, sources: [source], skipped };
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
          const span = (p.coverage[year + ' / ' + account] ??= [d, d]);
          if (d < span[0]) span[0] = d;
          if (d > span[1]) span[1] = d;
          // No account balances, descriptions or raw bank records enter storage.
          for (const token of [d, ...(c ? ['#' + c] : [])]) {
            const k = year + ' / ' + key(account, v, token);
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
        const id = year + '|' + kind + '|' + ref;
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
    const market = l.document !== undefined;
    const cash = market ? p.ledger[fy(l.date) + '|CASH|' + l.ref] : undefined;
    const grc = market && l.document ? p.reports[fy(l.date) + '|GRC|' + l.document] : undefined;
    const sameParty = (x?: Line) => x && norm(x.name) === norm(l.name) && x.value === l.value;
    const linked = !!(cash && sameParty(cash) && cash.date === l.date);
    const r = market ? cash : p.reports[id],
      names = p.master[norm(l.name)] || [],
      h = hint(market ? (sameParty(grc) ? grc?.head || l.head || '' : l.head || '') : r?.head || '');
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
        prefix = fy(l.date) + ' / ',
        span = p.coverage[prefix + account],
        brs = l.brs || r?.brs,
        ref = r?.cheque || l.cheque;
      const matches = (t: string) =>
        (p.bank[prefix + key(account, l.value, t)] || []).filter((x) => x.slice(0, 10) <= p.asOf);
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
        linked,
        check: market
          ? linked
            ? 'CASH matched'
            : cash
              ? 'CASH mismatch'
              : 'Missing CASH'
          : issues.join(', ') || (checks ? 'Matched' : ''),
        report: r?.value,
        detail: market
          ? [
              l.document,
              grc ? (sameParty(grc) ? 'GRC matched' : 'Check GRC') : '',
              norm(l.name) === 'BESTPRICE' ? 'Check card overlap' : '',
            ]
              .filter(Boolean)
              .join(' / ')
          : issues.length && r
            ? r.date + ' / ' + r.name
            : '',
        status: l.status || r?.status,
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
    bills: Object.fromEntries(
      Object.entries(p.bills || {}).map(([day, bills]) => [
        day,
        bills.map((b) => {
          const list = p.master[norm(b.name)] || [];
          return { ...b, vertical: b.vertical || (list.length === 1 ? list[0] : 'Needs review') };
        }),
      ]),
    ),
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
  // Upgrade legacy fiscal keys in memory. Only persist with a confirmed upload.
  if (!pack.bills) {
    pack.bills = {};
    const prefix = fy(pack.asOf);
    for (const field of ['reports', 'ledger', 'excluded', 'coverage', 'bank'] as const) {
      const map: Record<string, unknown> = pack[field];
      for (const id of Object.keys(map)) {
        map[prefix + (['coverage', 'bank'].includes(field) ? ' / ' : '|') + id] = map[id];
        delete map[id];
      }
    }
  }
  if (!batch) return { ...project(pack), revision, history };
  const { p, sources, skipped } = batch;
  const feed =
    sources[0] === 'Market ledger' || channelNames.includes(sources[0]) || sources[0] === 'Open bills';
  if (
    !feed &&
    pack.asOf &&
    p.asOf < pack.asOf &&
    (fy(p.asOf) === fy(pack.asOf) || sources.includes('Parties'))
  )
    throw new Invalid(
      'For a past financial year upload the ledger or reports separately, without the party directory. For this year keep the latest reporting date.',
    );
  let added = 0,
    updated = 0;
  // Bank sheets are complete snapshots per account. Remove stale match keys.
  for (const k of Object.keys(pack.bank)) {
    if (p.coverage[k.split('.')[0]] && !(k in p.bank)) {
      delete pack.bank[k];
      updated++;
    }
  }
  for (const field of [
    'ledger',
    'reports',
    'sales',
    'master',
    'excluded',
    'bank',
    'coverage',
    'bills',
  ] as const) {
    const target: Record<string, any> = pack[field];
    for (const [k, v] of Object.entries(p[field])) {
      if (
        field === 'bills'
          ? JSON.stringify(target[k], ['name', 'ref', 'vertical', 'due', 'value']) ===
            JSON.stringify(v, ['name', 'ref', 'vertical', 'due', 'value'])
          : same(target[k], v)
      )
        continue;
      if (k in target) updated++;
      else added++;
      target[k] = v;
    }
  }
  const advance = !feed && p.asOf > pack.asOf;
  const changed = !!(added || updated || advance);
  if (advance || !pack.asOf) pack.asOf = p.asOf;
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
    limits: { files: 8, fileSize: 12 * 1024 * 1024, fields: 3 },
  }).array('files', 8);
  const handle: express.RequestHandler = async (req, res, next) => {
    try {
      const batch =
        req.method === 'POST'
          ? await parseFeed(req.files as Express.Multer.File[], req.body.asOf, req.body.source)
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
