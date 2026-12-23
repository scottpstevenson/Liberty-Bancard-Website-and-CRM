import assert from 'node:assert/strict';
import {readLiveChatSessions} from '../../client/src/lib/read-live-chat-sessions';
const response=(status:number,body:unknown)=>async()=>new Response(JSON.stringify(body),{status});
await assert.rejects(()=>readLiveChatSessions(undefined,response(503,{error:'private diagnostic'}) as typeof fetch),/Live chat is unavailable/);
await assert.rejects(()=>readLiveChatSessions(undefined,response(200,{items:[]}) as typeof fetch),/Live chat is unavailable/);
assert.deepEqual(await readLiveChatSessions(undefined,response(200,[]) as typeof fetch),[]);
assert.deepEqual(await readLiveChatSessions(undefined,response(200,[{id:1,lastMessageAt:'2026-12-23T12:00:00Z',status:'active'}]) as typeof fetch),[{id:1,lastMessageAt:'2026-12-23T12:00:00Z',status:'active'}]);
console.log('PASS live-chat read distinguishes failed/malformed responses from a confirmed empty population');
