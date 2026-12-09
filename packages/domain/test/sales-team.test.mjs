import assert from 'node:assert/strict';
import test from 'node:test';
import {emptyGenesisB2bSnapshot,scopeSalesTeamSnapshot,isSalesTeamManager,isManagedSalesAccount,isStockControlledSalesAccount} from '../dist/index.js';
test('salespeople are scoped by account ID and SM sees only the managed team',()=>{
 const base=emptyGenesisB2bSnapshot();base.users=[{id:1,username:'s1',role:'Sales'},{id:2,username:'s2',role:'Sales'},{id:3,username:'sm',role:'Sales'},{id:4,username:'legacy',role:'Sales'},{id:5,username:'s',role:'Sales'}];
 base.salesOrders=base.users.map(u=>({id:'SO'+u.id,cartId:'C'+u.id,salesmanId:u.id,salesmanName:'Same name',shopId:'SHOP'}));base.payments=base.salesOrders.map(o=>({side:'Sales',linkedOrderId:o.cartId}));base.purchaseOrders=[{id:'PO1'}];
 const own=scopeSalesTeamSnapshot(base,base.users[0]);assert.deepEqual(own.salesOrders.map(o=>o.id),['SO1']);assert.equal(own.payments.length,1);assert.equal(own.purchaseOrders.length,0);
 const team=scopeSalesTeamSnapshot(base,base.users[2]);assert.deepEqual(team.salesOrders.map(o=>o.id),['SO1','SO2','SO3','SO5']);assert.ok(isSalesTeamManager({...base.users[2],username:'SM'}));
 assert.equal(isManagedSalesAccount(base.users[4]),false);
 assert.equal(scopeSalesTeamSnapshot(base,base.users[4]),base);
 assert.equal(scopeSalesTeamSnapshot(base,{id:99,username:'admin',role:'Admin'}),base);
});

test('managed sales snapshots omit the unused historical Accounts shortage ledger',()=>{
 const base=emptyGenesisB2bSnapshot();
 base.users=[{id:1,username:'s1',role:'Sales'},{id:2,username:'sm',role:'Sales'}];
 base.probationarySales=[{id:'historic-shortage',salesmanId:1}];
 assert.deepEqual(scopeSalesTeamSnapshot(base,base.users[0]).probationarySales,[]);
 assert.deepEqual(scopeSalesTeamSnapshot(base,base.users[1]).probationarySales,[]);
 assert.equal(scopeSalesTeamSnapshot(base,{id:3,username:'admin',role:'Admin'}).probationarySales.length,1);
});

test('named sales staff retain SM supervision and see only their own records',()=>{
 const base=emptyGenesisB2bSnapshot();base.users=[{id:10,username:'amar',role:'Sales'},{id:11,username:'ashish',role:'Sales'},{id:12,username:'gaurav',role:'Sales'},{id:13,username:'sachin',role:'Sales'},{id:14,username:'sm',role:'Sales'},{id:15,username:'unrelated',role:'Sales'}];base.salesOrders=base.users.map(u=>({id:'SO'+u.id,salesmanId:u.id,shopId:'SHOP'}));
 for(const person of base.users.slice(0,4)){assert.ok(isManagedSalesAccount(person));assert.deepEqual(scopeSalesTeamSnapshot(base,person).salesOrders.map(o=>o.salesmanId),[person.id]);}assert.deepEqual(scopeSalesTeamSnapshot(base,base.users[4]).salesOrders.map(o=>o.salesmanId),[10,11,12,13,14]);
});

test('shared s uses stock-controlled booking without changing its legacy scope or becoming SM',()=>{
 const s={id:5,username:'s',role:'Sales',roles:['Sales']};assert.equal(isStockControlledSalesAccount(s),true);assert.equal(isManagedSalesAccount(s),false);assert.equal(isSalesTeamManager(s),false);const snapshot=emptyGenesisB2bSnapshot();assert.equal(scopeSalesTeamSnapshot(snapshot,s),snapshot);assert.equal(isStockControlledSalesAccount({...s,username:'S'}),true);assert.equal(isStockControlledSalesAccount({...s,role:'Accounts',roles:['Accounts']}),false);assert.equal(isStockControlledSalesAccount({...s,username:'unrelated'}),false);
});
