import test from 'node:test';
import assert from 'node:assert/strict';
import { salesComparisonRanges } from '../src/sales-comparison.js';
test('day comparison uses IST midnight and complete business dates including date-only bookings',()=>{
 const r=salesComparisonRanges('day','2026-11-29',new Date('2026-11-29T05:00:00Z'));
 assert.equal(r.currentStart,'2026-11-28T18:30:00.000Z');assert.equal(r.currentEnd,'2026-11-29T18:30:00.000Z');assert.equal(r.previousStart,'2026-11-27T18:30:00.000Z');assert.equal(r.previousEnd,'2026-11-28T18:30:00.000Z');
});
test('week comparison starts Monday and matches previous elapsed weekdays',()=>{
 const r=salesComparisonRanges('week','2026-11-25',new Date('2026-11-29T05:00:00Z'));
 assert.equal(r.currentStart,'2026-11-22T18:30:00.000Z');assert.equal(r.currentEnd,'2026-11-25T18:30:00.000Z');assert.equal(r.previousStart,'2026-11-15T18:30:00.000Z');assert.equal(r.previousEnd,'2026-11-18T18:30:00.000Z');
});
test('month comparison handles year changes and shorter leap/non-leap months',()=>{
 const r=salesComparisonRanges('month','2026-01-15',new Date('2026-11-29T05:00:00Z'));assert.equal(r.previousStart,'2025-11-30T18:30:00.000Z');assert.equal(r.previousEnd,'2025-12-15T18:30:00.000Z');
 assert.equal(salesComparisonRanges('month','2024-03-31',new Date('2026-11-29T05:00:00Z')).previousEnd,'2024-02-29T18:30:00.000Z');
 assert.equal(salesComparisonRanges('month','2025-03-31',new Date('2026-11-29T05:00:00Z')).previousEnd,'2025-02-28T18:30:00.000Z');
});
test('comparison rejects invalid dates, modes and future periods',()=>{
 for(const [mode,date]of [['day','2026-02-30'],['year','2026-01-01'],['month','2027-01-01']])assert.throws(()=>salesComparisonRanges(mode,date,new Date('2026-11-29T05:00:00Z')));
});

test('today includes legacy noon-UTC bookings before 5:30pm IST while excluding tomorrow',()=>{
 const r=salesComparisonRanges('day','2026-12-08',new Date('2026-12-08T09:00:00Z'));
 const selected=['2026-12-08T12:00:00.000Z','2026-12-08T04:00:00.000Z','2026-12-09T04:00:00.000Z'].filter(at=>at>=r.currentStart&&at<r.currentEnd);
 assert.equal(r.basis,'business-date');assert.equal(selected.length,2);
});
