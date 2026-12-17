import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import * as X from 'xlsx';
import { parseDaily, daily, decide } from '../src/ana-daily.js';
const url = process.env.OWNER_LEDGER_TEST_DATABASE_URL;
function workbook(name: string, rows: any[][]) {
  const b = X.utils.book_new();
  X.utils.book_append_sheet(b, X.utils.aoa_to_sheet(rows), name);
  return X.write(b, { type: 'buffer', bookType: 'xlsx' });
}
const files = [
  workbook('Data', [
    ['Supplier Name', 'Remarks'],
    ['ABC Traders', 'FMCG'],
  ]),
  workbook('Ledger', [
    ['Ledger', 'Type', 'Entry No', 'Entry Date', 'CHQ DATE', 'CHQ NO.', 'BRS DATE', 'Debit', 'Credit'],
    ...[1, 2].map((i) => ['ABC Traders', 'PAY', 'VP' + i, 46370, '', '', '', 110, 0]),
  ]),
  workbook('Book', [
    [
      'Bank/Cash',
      'Voucher Date',
      'Voucher No',
      'Voucher Type',
      'AR-AP Ledger',
      'AR-AP Sub Ledger',
      '',
      '',
      '',
      '',
      '',
      '',
      'Status',
      '',
      '',
      '',
      'Debit',
      'Credit',
    ],
    ...[1, 2].map((i) => [
      'Bank 31',
      46370,
      'VP' + i,
      'Voucher (AR/AP)',
      '[FMCG]',
      'ABC Traders',
      '',
      '',
      '',
      '',
      '',
      '',
      'POSTED',
      '',
      '',
      '',
      0,
      110,
    ]),
  ]),
  workbook('31 BANK', [
    ['NO', 'TXN DATE', 'VALUE DATE', 'DESCRIPTION', 'REFERENCE', 'DEBITS', 'CREDITS'],
    [1, 46370, 46370, 'NEFT/123456789/ABC Traders', null, 110, 0],
    [2, 46370, 46370, 'Incoming', null, 0, 110],
    [3, 46350, 46350, 'Too early', null, 110, 0],
  ]),
];
test('review is explicit, exclusive, revision checked and reversible', { skip: !url }, async () => {
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(url!).hostname));
  const pool = new Pool({ connectionString: url }),
    db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(
      'CREATE TEMP TABLE ana_daily_packs(owner_id bigint PRIMARY KEY, revision integer NOT NULL, pack jsonb NOT NULL, history jsonb NOT NULL)',
    );
    const batch = parseDaily(files, '2026-12-15');
    const preview = await daily(db, 1, batch);
    const saved = await daily(db, 1, batch, ('preview' in preview && preview.preview?.token) || '');
    const [a, b] = saved.bankReview;
    assert.equal(a.candidates.length, 1);
    assert.equal(a.candidates[0].signal, 'Party text found');
    assert.equal(a.reason, 'No reference');
    const request = { revision: 1, id: a.id, proof: a.candidates[0].proof, note: 'Verified UTR' };
    await assert.rejects(decide(db, 1, { ...request, proof: 'bogus' }));
    const approved = await decide(db, 1, request);
    assert.equal(approved.entries.filter((e) => e.bank === 'Owner match').length, 1);
    assert.equal(approved.bankReview.find((e) => e.id === b.id)?.candidates.length, 0);
    await assert.rejects(decide(db, 1, request));
    await assert.rejects(decide(db, 1, { ...request, id: b.id, proof: b.candidates[0].proof, revision: 2 }));
    const undone = await decide(db, 1, { id: a.id, revision: 2, undo: true });
    assert.equal(undone.bankReview.filter((e) => e.candidates.length === 1).length, 2);
    assert.equal(undone.entries.filter((e) => e.bank === 'Owner match').length, 0);
    const map = { action: 'mapping', party: 'ABC Traders', beneficiary: 'ABC Traders', revision: 3 };
    const mapped = await decide(db, 1, map);
    assert.equal(mapped.bankReview[0].candidates[0].signal, 'Mapped beneficiary');
    assert.equal(
      mapped.entries.some((e) => e.bank === 'Owner match'),
      false,
    );
    await assert.rejects(decide(db, 1, { ...map, revision: 4, beneficiary: 'abc traders' }));
    await assert.rejects(decide(db, 1, { ...map, revision: 4, beneficiary: 'PARTY PAYMENT' }));
    const second = await decide(db, 1, { ...map, revision: 4, beneficiary: 'ABC Store' });
    assert.equal(second.mappings.length, 2);
    const removed = await decide(db, 1, { ...map, revision: 5, remove: true });
    assert.equal(removed.mappings.length, 1);
    assert.equal(removed.bankReview[0].candidates[0].signal, 'Party text found');
  } finally {
    await db.query('ROLLBACK');
    db.release();
    await pool.end();
  }
});
