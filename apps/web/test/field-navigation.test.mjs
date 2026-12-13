import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';

const source=readFileSync(new URL('../src/app/shared.tsx',import.meta.url),'utf8');
const ast=ts.createSourceFile('shared.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const names=new Set(['roleViews','simpleRoleViews','getVisibleViews','getVisibleViewsForMode','shouldForceSimpleMode']);
const selected=ast.statements.filter(node=>ts.isFunctionDeclaration(node)?names.has(node.name?.text):ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>names.has(d.name.getText(ast)))).map(node=>node.getText(ast)).join('\n');
const code=ts.transpileModule('const isManagedSalesAccount=()=>false, isStockControlledSalesAccount=()=>false;\n'+selected,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {getVisibleViews,getVisibleViewsForMode}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('combined outbound and collection account has only operational navigation',()=>{
 const user={username:'out',role:'Out Delivery',roles:['Out Delivery','Collection Agent']};
 const expected=['Overview','CurrentDelivery','NewAssignment','Payments','SalesReturns'];
 for(const mode of [true,false])assert.deepEqual(getVisibleViewsForMode(user,mode),expected);
 for(const view of ['Sales','SalesOrders','Ledger'])assert.ok(!getVisibleViews(user).includes(view));
 const collector={role:'Collection Agent',roles:['Collection Agent']};
 for(const mode of [true,false])for(const view of ['Sales','SalesOrders','Ledger'])assert.ok(!getVisibleViewsForMode(collector,mode).includes(view));
 const accounts={role:'Accounts',roles:['Accounts']};
 assert.ok(getVisibleViewsForMode(accounts,true).includes('Ledger'));
 for(const mode of [true,false]){
  assert.ok(getVisibleViewsForMode({role:'Admin',roles:['Admin']},mode).includes('WorkflowTracker'));
  for(const role of ['Sales','Accounts','Warehouse Manager','Out Delivery','Collection Agent'])assert.ok(!getVisibleViewsForMode({role,roles:[role]},mode).includes('WorkflowTracker'));
 }
});
