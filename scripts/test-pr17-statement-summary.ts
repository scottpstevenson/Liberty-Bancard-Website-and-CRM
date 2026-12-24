/** Execute the actual formatter with the nested JSON stored by the existing synthetic browser fixture. */
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const file='client/src/pages/dashboard/StatementReview.tsx',source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let formatter:ts.FunctionDeclaration|undefined;source.forEachChild(n=>{if(ts.isFunctionDeclaration(n)&&n.name?.text==='summaryFields')formatter=n});assert.ok(formatter);
const js=ts.transpileModule(formatter.getText(source),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const summarize=vm.runInNewContext(js+';summaryFields');
const stored={processor:'Synthetic fixture analysis',documentId:9,monthlyVolume:10000,current:{processor:'Synthetic fixture'},summary:'Synthetic durable fixture evidence; no provider was invoked'};
const rows:Array<[string,string]>=JSON.parse(JSON.stringify(summarize(stored)));assert.ok(rows.some(([key,value])=>key==='current · processor'&&value==='Synthetic fixture'));assert.ok(rows.every(([,value])=>typeof value==='string'&&!value.includes('[object Object]')));
assert.deepEqual(JSON.parse(JSON.stringify(summarize({password:'hidden',routingNumber:'hidden',nested:{fee:10,verified:true}}))),[['nested · fee','10'],['nested · verified','Yes']]);
console.log('PASS current StatementReview formatter flattens the existing nested synthetic JSON without object coercion; exact reported record/build remains unverified');
