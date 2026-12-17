import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import express from 'express';
import { createOwnerLedgerRouter, initializeOwnerLedger, matchParty } from '../src/owner-ledger.js';
import { parseStatement, readStatementTable } from '../src/owner-statement.js';
const rows = [
  ['Date', 'Narration', 'Debit', 'Credit', 'Balance'],
  ['16/12/2026', 'NEFT ACME LTD', '1,200.15', '', '2000'],
  ['17/12/2026', 'UPI OTHER', '', '125.50', '2125.50'],
];
const expected = [-120015, 12550];
const txt = rows.map((r) => r.join('\t')).join('\n');
test('TXT and Excel read Indian dates, exact paise and separate debit and credit columns', async () => {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet.A2 = { t: 'n', v: 46372, z: 'dd/mm/yyyy' };
  XLSX.utils.book_append_sheet(book, sheet, 'Statement');
  for (const ext of ['txt', 'xlsx', 'xls']) {
    const result = await parseStatement({
      originalname: 'bank.' + ext,
      buffer:
        ext === 'txt'
          ? Buffer.from(txt)
          : XLSX.write(book, { type: 'buffer', bookType: ext as 'xlsx' | 'xls' }),
    });
    assert.deepEqual(
      result.map((e) => e.paise),
      expected,
    );
    assert.equal(result[0].date, '2026-12-16');
  }
});
test('explicit Qty is independent of bank amount',()=>{
  const entries=readStatementTable([['Date','Narration','Amount','Qty'],['16/12/2026','Vendor','-25.60','4.5']]);
  assert.equal(entries[0].quantity,4.5);
  assert.equal(entries[0].paise,-2560);
 });
 test('comma-separated statements retain quoted Indian amounts and reject malformed dates', async () => {
  const buffer = Buffer.from(
    'Txn Date,Description,Withdrawal Amt.,Deposit Amt.\n17/12/2026,UPI-ABC,"1,25,000.25",\n',
  );
  const result = await parseStatement({ originalname: 'test.csv', buffer });
  assert.equal(result[0].paise, -12500025);
  assert.throws(() => readStatementTable([rows[0], rows[1], ['unknown', 'XYZ', '250', '']]), /No rows saved/);
});
test('PDF uses positioned text, including blank amount cells', async () => {
  const doc = new jsPDF();
  rows.forEach((line, i) =>
    line.forEach((text, j) => {
      if (text) doc.setFontSize(9).text(text, [10, 45, 105, 145, 175][j], 20 + i * 8);
    }),
  );
  const entries = await parseStatement({
    originalname: 'sample.pdf',
    buffer: Buffer.from(doc.output('arraybuffer')),
  });
  assert.deepEqual(
    entries.map((e) => e.paise),
    expected,
  );
});
test('reject invalid dates and two-sided rows; parse signed and DR/CR amounts', () => {
  assert.throws(() => readStatementTable([rows[0], ['01/13/2026', 'Test', '1', '']]), /No rows saved/);
  assert.throws(() => readStatementTable([rows[0], ['01/12/2026', 'Test', '1', '2']]), /No rows saved/);
  assert.deepEqual(
    readStatementTable([
      ['Txn Date', 'Particulars', 'Amount'],
      ['17-Dec-26', 'One', '-200'],
      ['2026-12-17', 'Two', '100 CR'],
      ['17.12.26', 'Three', '0.25 DR'],
    ]).map((r) => r.paise),
    [-20000, 10000, -25],
  );
  const p = { name: 'ACME Ltd', aliases: ['ACM'], vertical: 'Retail', id: 'a' };
  assert.equal(matchParty('UPI/ACM/REF', [p]), 'a');
  assert.equal(matchParty('UPI/ACM/REF', [p, { ...p, vertical: 'Trade', id: 'b' }]), '');
  assert.equal(matchParty('ACMEX', [p]), '');
});
const url = process.env.OWNER_LEDGER_TEST_DATABASE_URL;
test(
  'ANA only: preview, import, duplicate, manual assignment, stale edit and undo in an isolated database',
  { skip: !url },
  async () => {
    assert.ok(['localhost', '127.0.0.1'].includes(new URL(url!).hostname));
    const pool = new Pool({ connectionString: url }),
      db = await pool.connect();
    await db.query('BEGIN');
    await db.query(
      'CREATE TEMP TABLE ana_bank_ledgers(owner_id bigint PRIMARY KEY, revision bigint NOT NULL DEFAULT 0, ledger jsonb NOT NULL)',
    );
    await db.query('CREATE TEMP TABLE ana_daily_packs(owner_id bigint PRIMARY KEY, revision integer NOT NULL, pack jsonb NOT NULL, history jsonb NOT NULL)');
    await initializeOwnerLedger(db);
    const app = express();
    app.use(express.json());
    app.use(
      '/ana-ledger',
      createOwnerLedgerRouter({
        getUser: async (username) =>
          ({ id: 1, username, role: 'Data Analyst', roles: ['Data Analyst'] }) as any,
        transaction: async (fn) => fn(db),
      }),
    );
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', r));
    const base = 'http://127.0.0.1:' + (server.address() as any).port + '/ana-ledger';
    const call = (body?: any, user = 'ana') =>
      fetch(base + (body instanceof FormData ? '/statement' : ''), {
        headers: {
          authorization: 'Bearer ' + user,
          ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }),
        },
        method: body ? 'POST' : 'GET',
        body: body instanceof FormData ? body : JSON.stringify(body),
      });
    const statement = (revision: number, action: string) => {
      const form = new FormData();
      form.set('statement', new Blob([txt]), 'sample.txt');
      form.set('account', 'Bank One');
      form.set('revision', String(revision));
      form.set('action', action);
      return form;
    };
    try {
      const pack = (confirm?:string,user='ana')=>{
        const form=new FormData();
        for(const rows of [
          [['Supplier Name','Remarks'],['Acme','Packing']],
          [['Ledger','Type','Entry No','Entry Date','CHQ DATE','CHQ NO.','BRS DATE','Debit','Credit'],
           ['Acme','PAY','VP1',46371,null,null,null,121.51,0],
           ['Acme','Purchase Service','EX1',46371,null,null,null,88,0]]
        ]){
          const book=XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Data');
          form.append('files',new Blob([XLSX.write(book,{type:'buffer',bookType:'xlsx'})]),'test.xlsx');
        }
        form.set('asOf','2026-12-15');
        if(confirm) form.set('confirm',confirm);
        return fetch(base+'/daily',{method:'POST',headers:{authorization:'Bearer '+user},body:form});
      };
      assert.equal((await pack(undefined,'other')).status,403);
      const check=await (await pack()).json() as any;
      assert.equal(check.entries.length,1);
      assert.equal(check.entries[0].vertical,'Groceries');
      assert.equal(check.entries[0].value,12151);
      assert.equal(check.revision,0);
      assert.equal((await pack(check.preview.token)).status,200);
      assert.equal((await pack(check.preview.token)).status,400);
      assert.equal(((await (await pack()).json()) as any).preview.changed,false);
      assert.equal((await call(undefined, 'other')).status, 403);
      assert.equal((await call(statement(0, 'preview'), 'other')).status, 403);
      const party = (await (
        await call({ action: 'party', revision: 0, name: 'ACME LTD', vertical: 'Trade' })
      ).json()) as any;
      const preview = (await (await call(statement(1, 'preview'))).json()) as any;
      assert.equal(preview.entries[0].partyId, party.parties[0].id);
      assert.equal(((await (await call()).json()) as any).entries.length, 0);
      const saved = (await (await call(statement(1, 'import'))).json()) as any;
      assert.equal(saved.entries.length, 2);
      assert.equal((await call(statement(1, 'import'))).status, 400);
      assert.equal(((await (await call(statement(2, 'preview'))).json()) as any).duplicates, 2);
      const edited = (await (
        await call({ action: 'assign', revision: 2, id: saved.entries[1].id, partyId: party.parties[0].id })
      ).json()) as any;
      assert.equal(edited.entries[1].partyId, party.parties[0].id);
      const tagged = (await (
        await call({
          action: 'classify',
          id: saved.entries[0].id,
          revision: 3,
          product: 'Tea',quantity:'8',
          statutory: '',
        })
      ).json()) as any;
      assert.equal(tagged.entries[0].product, 'Tea');assert.equal(tagged.entries[0].quantity,8);
      const moved = (await (
        await call({
          action: 'classify',
          id: saved.entries[1].id,
          revision: 4,
          product: '',
          statutory: 'GST',
        })
      ).json()) as any;
      assert.equal(moved.entries[1].statutory, 'GST');
      assert.equal(moved.entries.length, 2);
      const undone = (await (
        await call({ action: 'removeImport', revision: 5, id: saved.imports[0].id })
      ).json()) as any;
      assert.equal(undone.entries.length, 0);
      assert.equal(undone.parties.length, 1);
    } finally {
      server.close();
      await db.query('ROLLBACK');
      db.release();
      await pool.end();
    }
  },
);
