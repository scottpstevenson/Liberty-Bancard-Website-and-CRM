import assert from 'node:assert/strict';
import type {Express} from 'express';
import type {SalesMailboxReadDeps} from '../../server/services/sfp-sales-imap-reader';
/** Queue walkthrough only: real authorized route + native list reader, an
 * in-memory read-only IMAP transport, no credential or process-flag changes. */
export async function registerCommunicationsMailboxFixture(app:Express){
 const target=new URL(process.env.DATABASE_URL??'');
 assert.equal(process.env.NODE_ENV,'test');assert.match(target.pathname,/^\/test_[a-z0-9_]+$/i);
 assert.ok(['localhost','127.0.0.1'].includes(target.hostname)||target.searchParams.get('host')?.startsWith('/'));
 const calls={connect:0,search:0,fetch:0};
 const dependencies:SalesMailboxReadDeps={config:()=>({host:'synthetic.invalid',account:'sales@fixture.test',pass:'unused-in-memory-fixture',key:'private-queue-fixture'}),client:()=>({
  mailbox:{uidValidity:24n,uidNext:2},connect:async()=>{calls.connect++;},close:()=>{},
  getMailboxLock:async(_path:string,options:any)=>{assert.equal(options.readOnly,true);return {release(){}};},
  search:async(query:any)=>{calls.search++;return query.body?[]:[1];},
  fetchAll:async()=>{calls.fetch++;return [{uid:1,flags:new Set(['\\Seen']),internalDate:new Date('2026-01-01T00:00:00Z'),headers:Buffer.from('From: Synthetic <sender@fixture.test>\r\nSubject: Synthetic mailbox observation\r\nMessage-ID: <queue-fixture@fixture.test>\r\n'),envelope:{subject:'Synthetic mailbox observation',from:[{address:'sender@fixture.test',name:'Synthetic sender'}],messageId:'<queue-fixture@fixture.test>'},bodyStructure:{type:'text/plain'}}];},
 } as any)};
 const {registerSalesInboxRoutes}=await import('../../server/routes/sales-inbox');registerSalesInboxRoutes(app,dependencies);
 return calls;
}
