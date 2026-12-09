import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.createSourceFile('App.tsx',readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let declaration;function visit(node){if(ts.isFunctionDeclaration(node)&&node.name?.text==='openManagedSalesEditor')declaration=node;ts.forEachChild(node,visit);}visit(source);
const code=ts.transpileModule(declaration.getText(source),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
test('SO update opens the doing page directly without requesting or fetching SM approval',async()=>{
 for(const discard of [true,false]){const changes=[];const deps={currentUser:{id:1,username:'amar',roles:['Sales']},confirmSalesEditorDiscard:()=>discard,setSalesEditorDirty:v=>changes.push(['dirty',v]),setSalesUpdateOrderId:v=>changes.push(['order',v]),setActiveView:v=>changes.push(['view',v]),api:new Proxy({},{get:()=>{throw Error('Must not contact the approval API');}})};
 const open=new Function(...Object.keys(deps),code+';return openManagedSalesEditor;')(...Object.values(deps));await open('SCART-1');assert.deepEqual(changes,discard?[['dirty',false],['order','SCART-1'],['view','Sales']]:[]);
 }
});
