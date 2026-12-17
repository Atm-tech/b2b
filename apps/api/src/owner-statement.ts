import * as XLSX from 'xlsx';

export type BankRow = { date: string; narration: string; reference: string; quantity?:number; paise: number };
const clean = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
const aliases = {
  date: [
    'date',
    'txndate',
    'transactiondate',
    'postingdate',
    'trandate',
    'transdate',
    'valuedate',
    'transactiondt',
  ],
  narration: [
    'description',
    'narration',
    'particulars',
    'transactionremarks',
    'remarks',
    'transactiondetails',
    'details',
    'transactiondescription',
    'party',
    'payee',
    'transactionparticulars',
  ],
  reference: [
    'reference',
    'referenceno',
    'chqrefno',
    'chqrefnumber',
    'refno',
    'utr',
    'transactionid',
    'chequeno',
    'chequereferenceno',
    'refnochqno',
    'ref',
  ],
  debit: [
    'debit',
    'withdrawal',
    'withdrawals',
    'withdrawalamt',
    'withdrawalamount',
    'debitamount',
    'debitamt',
    'debitinr',
    'dr',
    'paid',
    'debitamountinr',
    'withdrawalinr',
    'amountdr',
  ],
  credit: [
    'credit',
    'deposit',
    'deposits',
    'depositamt',
    'depositamount',
    'creditamount',
    'creditamt',
    'creditinr',
    'cr',
    'received',
    'creditamountinr',
    'depositinr',
    'amountcr',
  ],
  quantity:['qty','quantity','units'],
  amount: ['amount', 'amountinr', 'transactionamount', 'txnamount'],
  type: ['drcr', 'crdr', 'type', 'debitcredit', 'transactiontype', 'transactionindicator'],
};
function columns(header: string[]) {
  const names = header.map(clean);
  const c = Object.fromEntries(
    Object.entries(aliases).map(([key, labels]) => [key, names.findIndex((x) => labels.includes(x))]),
  ) as Record<keyof typeof aliases, number>;
  const preferred = names.findIndex((n) => aliases.date.includes(n) && n !== 'valuedate');
  if (preferred >= 0) c.date = preferred;
  return c.date >= 0 && c.narration >= 0 && (c.amount >= 0 || c.credit >= 0 || c.debit >= 0) ? c : null;
}
function dateOf(value: string) {
  const parts = value.trim().split(/[./\s-]+/);
  if (parts.length < 3) return '';
  let [d, m, y] = parts;
  if (d.length === 4) [y, d] = [d, y];
  if (/^[a-z]+$/i.test(m))
    m = String(
      1 +
        ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
          m.slice(0, 3).toLowerCase(),
        ),
    );
  if (y.length === 2) y = '20' + y;
  const date = y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) return '';
  return new Date(date).toISOString().slice(0, 10) === date ? date : '';
}
function money(value: string) {
  const s = value.replace(/(?:INR|Rs\.?|₹|,|\s|(?:cr|dr)\.?$)/gi, '');
  if (!s || s === '-') return 0;
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const n = Math.round(Number(s) * 100);
  return Number.isSafeInteger(n) ? n : NaN;
}
export function readStatementTable(rows: string[][]) {
  let fields: ReturnType<typeof columns> = null;
  const entries: BankRow[] = [],
    errors: number[] = [];
  for (const [i, row] of rows.entries()) {
    const header = columns(row);
    if (header) {
      fields = header;
      continue;
    }
    if (!fields) continue;
    const value = (k: keyof typeof aliases) => row[fields![k]]?.trim() || '';
    const raw = value('date'),
      date = dateOf(raw);
    const narration = value('narration'),
      reference = value('reference');
    if (!date) {
      // Ignore headers, balance lines and footers, but never silently drop a payment.
      const hasAmount = [value('debit'), value('credit'), value('amount')].some((x) => /[0-9]/.test(x));
      const summary = /^(?:grand total|total|opening balance|closing balance|statement summary)\b/i.test(
        (raw + ' ' + narration).trim(),
      );
      if (!summary && (hasAmount || /^\d+[./-]/.test(raw))) errors.push(i + 1);
      continue;
    }
    let paise = NaN;
    if (fields.debit >= 0 || fields.credit >= 0) {
      const dr = money(value('debit')),
        cr = money(value('credit'));
      if (Number.isFinite(dr) && Number.isFinite(cr) && !(dr && cr) && cr >= 0) paise = cr - Math.abs(dr);
    } else {
      const amt = value('amount'),
        type = clean(value('type') || amt.match(/(dr|cr)\.?$/i)?.[1] || '');
      const n = money(amt);
      if (['dr', 'debit', 'withdrawal', 'paid'].includes(type)) paise = -Math.abs(n);
      else if (['cr', 'credit', 'deposit', 'received'].includes(type) && n > 0) paise = n;
      else if (!type) paise = n;
    }
    const rawQuantity=value('quantity').replace(/,/g,'');
     const quantity=rawQuantity?Number(rawQuantity):undefined;
     if (quantity!==undefined&&(!Number.isFinite(quantity)||quantity<=0))errors.push(i+1);
     else if (!narration || !paise || narration.length > 1000 || reference.length > 200) errors.push(i + 1);
    else entries.push({ date, narration, reference, paise,quantity });
  }
  if (errors.length)
    throw Error(
      'Check date, description and amounts on rows ' + errors.slice(0, 8).join(', ') + '. No rows saved.',
    );
  if (!entries.length)
    throw Error(
      'No readable transactions. Use Date, Narration, Debit and Credit columns, or a signed Amount. Scanned PDFs need a text export.',
    );
  if (entries.length > 5000) throw Error('Import at most 5,000 transactions at once.');
  return entries;
}

type Cell = { text: string; x: number; y: number };
async function pdfRows(bytes: Buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: Uint8Array.from(bytes), useSystemFonts: true });
  const rows: string[][] = [];
  let starts: number[] = [];
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 80) throw Error('Split the PDF into files of up to 80 pages.');
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const cells: Cell[] = (await page.getTextContent()).items.flatMap((i) =>
        'str' in i && i.str.trim() ? [{ text: i.str.trim(), x: i.transform[4], y: i.transform[5] }] : [],
      );
      const lines: Cell[][] = [];
      for (const c of cells.sort((a, b) => b.y - a.y)) {
        const last = lines.at(-1);
        if (last && Math.abs(last[0].y - c.y) < 2.5) last.push(c);
        else lines.push([c]);
      }
      for (const line of lines) {
        line.sort((a, b) => a.x - b.x);
        const labels = line.map((c) => c.text);
        if (columns(labels)) {
          starts = line.map((c) => c.x);
          rows.push(labels);
          continue;
        }
        if (!starts.length) continue;
        if (line.length === 1 && rows.length && dateOf(line[0].text.split(' ')[0]))
          throw Error('Column positions missing');
        const row = starts.map(() => '');
        for (const cell of line) {
          let index = 0;
          while (index + 1 < starts.length && cell.x >= starts[index + 1] - 8) index++;
          row[index] = (row[index] + ' ' + cell.text).trim();
        }
        rows.push(row);
      }
    }
    return rows;
  } finally {
    await task.destroy();
  }
}
export async function parseStatement(file: { originalname: string; buffer: Buffer }) {
  const ext = file.originalname.split('.').pop()?.toLowerCase();
  let rows: string[][];
  try {
    if (ext === 'pdf') rows = await pdfRows(file.buffer);
    else if (['xlsx', 'xls', 'csv', 'txt', 'tsv'].includes(ext || '')) {
      const isText = ['csv', 'tsv', 'txt'].includes(ext!);
      const raw = isText ? file.buffer.toString('utf8').replace(/^\uFEFF/, '') : '';
      const lines = raw.split(/\r?\n/);
      const delim = ['\t', '|', ';', ','].find((d) => lines.some((line) => columns(line.split(d))));
      if (isText && !delim) rows = lines.map((line) => line.trim().split(/\s{2,}/));
      else {
        const book = XLSX.read(isText ? raw : file.buffer, {
          type: isText ? 'string' : 'buffer',
          FS: delim,
          raw: true,
          cellDates: false,
          cellNF: true,
          sheets: 0,
          sheetRows: 12001,
        });
        const sheet = book.Sheets[book.SheetNames[0]];
        const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
        if (range.e.c > 100 || range.e.r >= 12000) throw Error();
        // Excel dates are calendar serials. Converting via JS Date shifts midnight in IST.
        const date1904 = book.Workbook?.WBProps?.date1904;
        rows = [];
        for (let r = range.s.r; r <= range.e.r; r++) {
          const row: string[] = [];
          for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = sheet[XLSX.utils.encode_cell({ r, c })];
            const x = cell?.v;
            if (typeof x !== 'number') row.push(String(x ?? ''));
            else if (cell.z && XLSX.SSF.is_date(String(cell.z)))
              row.push(XLSX.SSF.format('yyyy-mm-dd', x, { date1904 }));
            else row.push(String(Number(x.toFixed(2))));
          }
          rows.push(row);
        }
      }
    } else throw Error();
  } catch {
    throw Error('Cannot read this statement. Use an unlocked text-based PDF, Excel, CSV or TXT file.');
  }
  return readStatementTable(rows);
}
