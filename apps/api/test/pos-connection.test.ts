import test from 'node:test';
import assert from 'node:assert/strict';
import {posConnectionUrl} from '../src/pos-connection.js';
test('POS derives a separate logical database and refuses the B2B database',()=>{
 const b2b='postgresql://user:password@db.example:5432/aapoorti_b2b';
 assert.equal(new URL(posConnectionUrl('',b2b)).pathname,'/aapoorti_pos');
 assert.throws(()=>posConnectionUrl(b2b,b2b),/separate database/);
 assert.throws(()=>posConnectionUrl('https://db.example/aapoorti_pos',b2b),/PostgreSQL/);
 assert.equal(new URL(posConnectionUrl('postgresql://user:password@db.example/aapoorti_pos',b2b)).pathname,'/aapoorti_pos');
});
