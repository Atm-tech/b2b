import test from 'node:test';
import assert from 'node:assert/strict';
import {stockRateReference,stockRateSpread} from '../dist/index.js';
test('advisory purchase-plus-three reference rounds upward to a currency step',()=>{assert.equal(stockRateReference(73.5),75.71);assert.equal(stockRateReference(8.154297619047618),8.4);assert.equal(stockRateReference(100),103);assert.equal(stockRateReference(0),0);});
test('spread follows the entered rate and can be negative without becoming a blocker',()=>{assert.deepEqual(stockRateSpread(100,103),{amount:3,percent:3});assert.deepEqual(stockRateSpread(100,95),{amount:-5,percent:-5});assert.deepEqual(stockRateSpread(0,10),{amount:10,percent:null});});
