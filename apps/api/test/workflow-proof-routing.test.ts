import test from 'node:test';
import assert from 'node:assert/strict';
import {requestWorkflowKeys} from '../src/workflow-channel-access.js';
test('delivery proof upload is not interpreted as a DCO ID; task updates still resolve their lease',async()=>{
 let queries=0;
 const db={query:async()=>{queries++;return {rows:[]};}} as any;
 const actor={id:1,username:'driver',fullName:'Driver',role:'Out Delivery',roles:['Out Delivery']} as any;
 assert.deepEqual(await requestWorkflowKeys(db,'/delivery-tasks/upload-proof',{},actor),[]);
 assert.equal(queries,0,'upload is authorized by the upload endpoint; attachment is fenced on task update');
 await assert.rejects(()=>requestWorkflowKeys(db,'/delivery-tasks/missing-task',{},actor),/DCO unavailable/);
 assert.equal(queries,1);
});
