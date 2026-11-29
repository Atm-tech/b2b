import test from 'node:test';import assert from 'node:assert/strict';
import {isAssignedOperationsTask,isFieldReturnUser} from '../dist/index.js';
test('operations assignment uses exact logins and rejects ambiguous display-name aliases',()=>{
const user={id:1,username:'out1',fullName:'Shared Name'},users=[{...user,active:true},{id:2,fullName:'Shared Name',active:true}];assert.equal(isAssignedOperationsTask('out10',user,users),false);assert.equal(isAssignedOperationsTask('other, OUT1',user,users),true);assert.equal(isAssignedOperationsTask('Shared Name',user,users),false);assert.equal(isAssignedOperationsTask('Shared Name',user,[users[0]]),true);assert.equal(isAssignedOperationsTask('',user,users),false);
});
test('outbound staff and collectors can request assigned returns; inbound-only staff cannot',()=>{assert.equal(isFieldReturnUser({role:'Out Delivery',roles:['Out Delivery']}),true);assert.equal(isFieldReturnUser({role:'Collection Agent',roles:['Collection Agent']}),true);assert.equal(isFieldReturnUser({role:'In Delivery',roles:['In Delivery']}),false);});
