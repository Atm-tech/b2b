import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';
const code=ts.transpileModule(readFileSync(new URL('../src/utils/pendingAge.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {workingMinutes,pendingAge,oldestFirst,deliveryPendingSince}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const ist=s=>Date.parse(s+'+05:30');
test('godown clock pauses exactly 7 PM through 11 AM IST',()=>{
 const start='2026-11-28T18:00:00+05:30';
 for(const end of ['2026-11-28T19:00:00','2026-11-28T23:59:00','2026-11-29T10:59:00','2026-11-29T11:00:00'])assert.equal(workingMinutes(start,ist(end)),60);
 assert.equal(workingMinutes(start,ist('2026-11-29T11:01:00')),61);
});
test('one working day is eight hours and closed-time orders start at opening',()=>{
 assert.equal(workingMinutes('2026-11-28T11:00:00+05:30',ist('2026-11-29T11:00:00')),480);
 assert.equal(workingMinutes('2026-11-28T22:00:00+05:30',ist('2026-11-29T12:00:00')),60);
 assert.equal(workingMinutes('2026-11-28T09:00:00+05:30',ist('2026-11-28T12:00:00')),60);
});
test('green standard then yellow/red shades change at two working hour boundaries',()=>{
 const start='2026-11-28T11:00:00+05:30';
 assert.equal(pendingAge(start,ist('2026-11-28T19:00:00')).band,0);
 assert.equal(pendingAge(start,ist('2026-11-29T11:01:00')).band,1);
 assert.equal(pendingAge(start,ist('2026-11-29T13:00:00')).band,2);
 assert.equal(pendingAge(start,ist('2026-11-29T15:00:00')).band,3);
 assert.equal(pendingAge(start,ist('2026-11-29T17:00:00')).band,4);
 assert.equal(pendingAge(start,ist('2026-11-30T10:00:00')).band,5);
});
test('future/missing dates do not create red or NaN status; legacy spans are supported',()=>{
 assert.equal(workingMinutes('2026-12-01T11:00:00+05:30',ist('2026-11-29T12:00:00')),0);
 assert.equal(pendingAge(undefined).label,'Age unavailable');
 assert.equal(pendingAge('bad').band,-1);
 assert.equal(workingMinutes('2025-01-01T11:00:00+05:30',ist('2026-01-01T11:00:00')),365*480);
});
test('oldest dates sort first, missing dates last, original SO survives re-tagging/new DCO',()=>{
 assert.deepEqual(['2026-11-29',undefined,'2026-11-27'].sort(oldestFirst),['2026-11-27','2026-11-29',undefined]);
 const task={createdAt:'2026-11-29T12:00:00Z',lastActionAt:'2026-11-29T13:00:00Z',linkedOrderId:'SO-A',linkedOrderIds:['SO-A','SO-B'],routeStops:[]};
 const orders=[{id:'line1',cartId:'SO-A',createdAt:'2026-11-27T12:00:00Z'},{id:'SO-B',createdAt:'2026-11-28T12:00:00Z'}];
 assert.equal(deliveryPendingSince(task,orders),orders[0].createdAt);
 assert.equal(deliveryPendingSince({...task,linkedOrderId:'',linkedOrderIds:[],routeStops:[]},orders),task.createdAt);
});
