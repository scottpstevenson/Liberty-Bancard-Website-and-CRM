/** Local protocol fixtures only. Never invokes the default provider transport. */
import assert from 'node:assert/strict';
import * as adapter from '../server/services/sdr/zerobounce';
const readCredits=(adapter as typeof adapter & {readZeroBounceCredits:(key:string,send:typeof fetch)=>Promise<number|null>}).readZeroBounceCredits;
assert.equal(typeof readCredits,'function','Credit protocol belongs to the approved ZeroBounce adapter');
let calls=0;
const respond=(body:unknown,status=200)=>(async(input:RequestInfo|URL,init?:RequestInit)=>{
 calls++;const url=new URL(String(input));
 assert.equal(url.hostname,'api.zerobounce.net');assert.equal(url.pathname,'/v2/getcredits');
 assert.equal(init?.method,'POST');assert.equal(new URLSearchParams(String(init?.body)).get('api_key'),'synthetic-key');
 assert.equal(url.searchParams.has('email'),false);assert.ok(init?.signal instanceof AbortSignal);
 return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
}) as typeof fetch;
assert.equal(await readCredits('synthetic-key',respond({Credits:'25'})),25);
assert.equal(await readCredits('synthetic-key',respond({credits:24})),24);
assert.equal(await readCredits('synthetic-key',respond({Credits:0})),0);
for(const body of [{},{Credits:-1},{Credits:'NaN'},{Credits:'Infinity'},{Credits:null},{Credits:''},{error:'private provider detail'}])assert.equal(await readCredits('synthetic-key',respond(body)),null);
assert.equal(await readCredits('synthetic-key',respond({Credits:100},503)),null);
assert.equal(await readCredits('synthetic-key',(async()=>new Response('invalid json')) as typeof fetch),null);
assert.equal(await readCredits('synthetic-key',(async()=>{throw Error('sensitive transport detail')}) as typeof fetch),null);
const before=calls;assert.equal(await readCredits('',respond({Credits:25})),null);assert.equal(calls,before,'Missing key performs no I/O');
console.log('PASS ZeroBounce credit adapter protocol: bounded fake credit reads, invalid/error refusal, no recipient validation or live provider calls');
