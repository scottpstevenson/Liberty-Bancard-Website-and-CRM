import assert from 'node:assert/strict';import {build} from 'esbuild';import {readFile} from 'node:fs/promises';
const bundle=await build({entryPoints:['client/src/lib/record-origin.ts'],bundle:true,write:false,platform:'browser',format:'esm',minify:true,logLevel:'silent'});
assert.ok(bundle.outputFiles[0].contents.byteLength<100000,'record origin must not ship the audit registry to the browser');
const full=JSON.parse(await readFile('client/src/lib/crm-route-registry.generated.json','utf8'));const slim=JSON.parse(await readFile('client/src/lib/crm-route-access.generated.json','utf8'));
assert.deepEqual(slim,full.map(({id,pattern,wrapperRoles}:any)=>({id,pattern,wrapperRoles})),'browser access facts must match every registered wrapper exactly');
console.log('PASS bounded browser route bundle and exact route-wrapper parity:',bundle.outputFiles[0].contents.byteLength,'bytes');
