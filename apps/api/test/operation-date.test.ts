import test from 'node:test';
import assert from 'node:assert/strict';
import {operationTimestamp} from '../src/operation-date.js';
test('today date-only orders retain save time instead of being shifted into the future',()=>{
 const clock=new Date('2026-12-08T08:00:00.000Z');
 assert.equal(operationTimestamp('2026-12-08',clock),clock.toISOString());
 assert.equal(operationTimestamp('2026-12-07',clock),'2026-12-07T12:00:00.000Z');
 assert.equal(operationTimestamp('2026-12-08T04:30:00Z',clock),'2026-12-08T04:30:00.000Z');
 assert.equal(operationTimestamp(undefined,clock),clock.toISOString());
 const earlyIst=new Date('2026-12-07T20:00:00Z');assert.equal(operationTimestamp('2026-12-08',earlyIst),earlyIst.toISOString());
});
