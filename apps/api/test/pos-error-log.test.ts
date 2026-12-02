import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {appendPosError,posErrorRoute,safePosError} from '../src/pos-error-log.js';
test('error messages redact PINs, credentials and mobile numbers',()=>{
 const safe=safePosError('pin=123456 password=secret token=private mobile 9876543210');
 for(const value of ['123456','secret','private','9876543210'])assert(!safe.includes(value));
});
test('only Admin can read/review logs; cashiers can report with server-derived context',()=>{
 const key=(token:string)=>createHash('sha256').update(token).digest('hex');
 const db:any={authSessions:{[key('admin')]:{user:{name:'Admin',role:'admin'},terminal:'T1',last:Date.now()},[key('cashier')]:{user:{name:'Cashier',role:'cashier'},terminal:'T2',last:Date.now()}}};
 const note=posErrorRoute(db,'/error-log','POST',{message:'Printer not responding',terminal:'forged'},'Bearer cashier',{});
 assert.equal(note.terminal,'T2');assert.equal(note.cashier,'Cashier');
 assert.throws(()=>posErrorRoute(db,'/error-log','GET',{},'Bearer cashier',{}),/Administrator/);
 assert.throws(()=>posErrorRoute(db,'/error-log/review','POST',{id:note.id},'Bearer cashier',{}),/Administrator/);
 assert.equal(posErrorRoute(db,'/error-log','GET',{},'Bearer admin',{q:'printer',review:'open'}).total,1);
 posErrorRoute(db,'/error-log/review','POST',{id:note.id,note:'Reconnected printer'},'Bearer admin',{});
 assert.equal(posErrorRoute(db,'/error-log','GET',{},'Bearer admin',{review:'open'}).total,0);
 assert.equal(db.errorLog[0].reviewedBy,'Admin');
 assert.throws(()=>posErrorRoute(db,'/error-log','POST',{message:'test'},'',{}),/Sign in/);
});
test('log retention is bounded and expired sessions cannot submit reports',()=>{
 const db:any={};for(let i=0;i<2005;i++)appendPosError(db,{source:'API',message:'error '+i});
 assert.equal(db.errorLog.length,2000);assert.equal(db.errorLog[0].message,'error 5');
 const key=createHash('sha256').update('expired').digest('hex');db.authSessions={[key]:{user:{name:'Cashier'},last:Date.now()-3600001}};
 assert.throws(()=>posErrorRoute(db,'/error-log','POST',{message:'test'},'Bearer expired',{}),/Sign in/);
});
