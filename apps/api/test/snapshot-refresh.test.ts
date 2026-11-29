import assert from 'node:assert/strict';
import test from 'node:test';
import {waitForSnapshotRefresh} from '../src/snapshot-refresh.js';

test('concurrent cold readers wait even after the refresh removes dirty markers',async()=>{
 let dirty=true,current:Promise<void>|null=null,loaded=false,starts=0,release!:()=>void;
 const gate=new Promise<void>(resolve=>release=resolve);
 const state={dirty:()=>dirty,current:()=>current,start:()=>{
  starts++;dirty=false;
  current=gate.then(()=>{loaded=true;}).finally(()=>current=null);
  return current;
 }};
 const first=waitForSnapshotRefresh(state);
 let secondFinished=false;
 const second=waitForSnapshotRefresh(state).then(()=>{assert.equal(loaded,true);secondFinished=true;});
 await Promise.resolve();assert.equal(secondFinished,false);assert.equal(starts,1);
 release();await Promise.all([first,second]);assert.equal(secondFinished,true);
});

test('a write during refresh is loaded before any waiting reader returns',async()=>{
 let dirty=true,current:Promise<void>|null=null,starts=0,release!:()=>void;
 const gate=new Promise<void>(resolve=>release=resolve);
 const state={dirty:()=>dirty,current:()=>current,start:()=>{
  const n=++starts;dirty=false;
  current=(n===1?gate:Promise.resolve()).finally(()=>current=null);return current;
 }};
 const reading=waitForSnapshotRefresh(state);dirty=true;release();await reading;assert.equal(starts,2);
});

test('refresh errors reach waiting readers and allow a later retry',async()=>{
 let current:Promise<void>|null=null,attempts=0,dirty=true;
 const state={dirty:()=>dirty,current:()=>current,start:()=>{
  const attempt=++attempts;dirty=false;
  current=Promise.resolve().then(()=>{if(attempt===1){dirty=true;throw Error('read failed');}}).finally(()=>current=null);return current;
 }};
 await assert.rejects(Promise.all([waitForSnapshotRefresh(state),waitForSnapshotRefresh(state)]),/read failed/);
 await waitForSnapshotRefresh(state);assert.equal(attempts,2);
});

test('continuous background writes cannot starve a snapshot reader',async()=>{
 let dirty=true,current:Promise<void>|null=null,starts=0;
 const state={dirty:()=>dirty,current:()=>current,start:()=>{
  starts++;dirty=false;
  current=Promise.resolve().then(()=>{dirty=true;}).finally(()=>current=null);
  return current;
 }};
 await waitForSnapshotRefresh(state);assert.equal(starts,2);assert.equal(dirty,true);
});
