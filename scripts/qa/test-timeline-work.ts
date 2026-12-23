/** Targeted real-owner AC probes on a fresh full-chain DB. All transports are local fakes. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL='https://liberty.example.test';
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/inbox-ownership')).registerInboxOwnershipRoutes(app);
 (await import("../../server/routes/contacts")).registerContactsRoutes(app);
},undefined,{backgroundProfile:'off'});
const q=async(sql:string,args:unknown[]=[]) => (await h.pool.query(sql,args)).rows as any[];
const one=async(sql:string,args:unknown[]=[]) =>(await q(sql,args))[0];
const createContact=async(name:string)=>one("INSERT INTO contacts(first_name,last_name,email,phone,company_name,assigned_to,record_class) VALUES($1,'Scenario',$2,'+15555550131','Scenario Example',$3,'production') RETURNING id,email",[name,randomUUID()+'@example.test',h.email('agent')]);
try{
 const person=await createContact('Morgan');
  const {recordCommunicationEvent}=await import('../../server/services/communication-events');
  const account='scenario@example.test',message='native-'+randomUUID();
  await one("INSERT INTO website_inbound_evidence(account_email,provider_message_id,thread_id,kind,state,reason,evidence_hash) VALUES($1,$2,'thread-one','reply','unapplied','QA_NO_ADMISSION','qa') RETURNING id",[account,message]);
  const event={contactId:person.id,channel:'email',direction:'inbound',provider:'gmail',externalMessageId:message,subject:'Same subject',metadata:{providerAccountId:account,nativeAccountId:account,nativeMessageId:message,nativeThreadId:'thread-one'}};
  const id=await recordCommunicationEvent(event as never);assert.ok(id);
  assert.equal(await recordCommunicationEvent(event as never),id);
  const links=await q('SELECT canonical_event_id FROM crm_communication_identity_links l JOIN crm_communication_receipts r ON r.id=l.observation_id WHERE r.source=$1 AND r.account_id=$2 AND r.provider_message_id=$3',['gmail',account,message]);
  assert.equal(links.length,2);assert.ok(links.every(r=>r.canonical_event_id===id));
  const different=await recordCommunicationEvent({...event,externalMessageId:message+'-two',metadata:{...event.metadata,nativeMessageId:message+'-two',nativeThreadId:'thread-two'}} as never);
  assert.notEqual(different,id,'same subject is never a deduplication key');
 const path='/api/contacts/'+person.id+'/communication-timeline';
 const read=()=>h.request('manager','GET',path);
 const before=await read();
 assert.equal(before.status,200,JSON.stringify(before.body));
 const events=before.body.events;
 assert.equal(events.filter((e:any)=>e.subject==='Same subject').length,2);
 assert.equal(events.find((e:any)=>e.id===id).review.references.length,2);
 assert.equal(events.find((e:any)=>e.id===different).review,undefined);
 const command={expectedActorId:h.userId('manager'),expectedAccountVersion:1,commandId:randomUUID()};
 const url='/api/inbox/timeline/'+person.id+'/'+id+'/review';
 const post=()=>h.request('manager','POST',url,command);
 const pair=await Promise.all([post(),post()]);
 assert.ok(pair.every(r=>r.status===200),JSON.stringify(pair.map(r=>r.body)));
 const task=pair[0].body.taskId;
 assert.ok(task);assert.equal(task,pair[1].body.taskId);
 assert.equal((await h.request('agent','POST',url,command)).status,403);
 assert.equal((await h.request('manager','POST',url,{...command,commandId:randomUUID()})).status,409);
 assert.equal((await read()).body.events.find((e:any)=>e.id===id).review.taskId,task);
 assert.equal(Number((await one("select count(*) n from tasks where contact_id=$1",[person.id])).n),1);
 assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log("PASS duplicate Gmail + CRM receipts, two same-subject timeline events, one review task, retry, role denial");
}finally{await h.close()}
