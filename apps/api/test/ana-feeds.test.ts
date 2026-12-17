import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, project } from '../src/ana-daily.js';
import * as X from 'xlsx';
const csv = (text: string) => [{ originalname: 'input.csv', buffer: Buffer.from(text) }];
const day = '2026-12-15';
test('cash and card feeds stay separate and exclude unrelated card charges', async () => {
  const f = csv(
    'Date,Party,Reference,Debit,Credit\n2026-12-10,Best Price Store,A,100,\n2026-12-12,Other,B,22,\n2026-12-14,Best Price,C,,2',
  );
  for (const source of ['Market 2', 'Market 4', 'Best Price card']) {
    const { p } = await parseFeed(f, day, source);
    const entries = project(p).entries;
    assert.deepEqual(
      entries.map((e) => e.value),
      source.includes('card') ? [10000, -200] : [10000, 2200, -200],
    );
    assert.ok(entries.every((e) => e.kind === source));
  }
});
test('standard market ledger takes only cash for selected year, references may recur in next FY', async () => {
  const book = X.utils.book_new();
  X.utils.book_append_sheet(
    book,
    X.utils.aoa_to_sheet([
      ['Ledger', 'Type', 'Entry No', 'Entry Date', 'CHQ DATE', 'CHQ NO.', 'BRS DATE', 'Debit', 'Credit'],
      ['Alpha', 'PAY', 'VP1', '2026-04-01', '', '', '', 10, 0],
      ...['2026-03-31', '2026-04-01'].map((d) => ['Alpha', 'CASH', 'DN1', d, '', '', '', 58, 0]),
    ]),
    'Data',
  );
  const files = [
    { originalname: 'market.xlsx', buffer: X.write(book, { bookType: 'xlsx', type: 'buffer' }) },
  ];
  const a = await parseFeed(files, day, 'Market 2'),
    b = await parseFeed(files, '2026-03-31', 'Market 2');
  assert.equal(Object.keys({ ...a.p.ledger, ...b.p.ledger }).length, 2);
  assert.equal(project(a.p).entries[0].value, 5800);
});
test('bill snapshot retains only remaining balances with valid due dates', async () => {
  const h = 'Party,Vertical,Bill No,Due Date,Outstanding\n';
  const f = csv(h + 'Acme,Packing,1,2026-09-20,550.10\nOther,FMCG,2,2026-08-07,0');
  const { p } = await parseFeed(f, day, 'Open bills');
  assert.deepEqual(project(p).bills[day], [
    { name: 'Acme', vertical: 'Groceries', ref: '1', due: '2026-09-20', value: 55010 },
  ]);
  await assert.rejects(parseFeed(csv(h + 'Acme,Packing,1,2026-02-30,550.10'), day, 'Open bills'));
});
test('combined market detail splits supplier credits, ignores float and expenses and links existing DN', async () => {
  const book = X.utils.book_new();
  X.utils.book_append_sheet(
    book,
    X.utils.aoa_to_sheet([
      ['Report title'],
      [
        'Owner Site',
        'Ledger',
        'Sub Ledger',
        'Type',
        'Entry No',
        'Entry Date',
        'Ref No',
        'Ref Date',
        'Narration',
        'Particulars',
        'CHQ DATE',
        'CHQ NO.',
        'BRS DATE',
        'Debit',
        'Credit',
      ],
      ['Site', 'MKT - ATM 2', '', 'Voucher', 'V1', 46371, '', '', '', 'Cash Main', '', '', '', 5000, 0],
      ['Site', 'MKT - ATM 2', '', 'Journal', 'J1', 46371, '', '', '', 'Expenses', '', '', '', 0, 500],
      ...['MKT - ATM 2', 'MKT-4 GOVINDPURA'].map((market, i) => [
        'Site',
        market,
        '',
        'Debit Journal',
        'DN' + i,
        46371,
        'GRC1',
        '',
        '',
        'Acme (SUNDRY CREDITORS FOR [FMCG])',
        '',
        '',
        '',
        0,
        100.12,
      ]),
    ]),
    '#Ledger Detail# FOR NEW',
  );
  const files = [
    { originalname: 'detail.xlsx', buffer: X.write(book, { type: 'buffer', bookType: 'xlsx' }) },
  ];
  const { p, skipped } = await parseFeed(files, day, 'Market ledger');
  assert.equal(skipped, 2);
  p.ledger['2026|CASH|DN0'] = { name: 'Acme', ref: 'DN0', date: day, kind: 'CASH', value: 10012 };
  const rows = project(p).entries;
  assert.deepEqual(
    rows.map((e) => e.kind),
    ['Market 2', 'Market 4', 'CASH'],
  );
  assert.equal(rows[0].linked, true);
  assert.equal(rows[1].check, 'Missing CASH');
  assert.equal(Object.keys((await parseFeed(files, day, 'Market 4')).p.ledger).length, 1);
});
