/** Execute the new SQL context owner; fixtures never infer identity from an email subject. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';
export async function nativeWorkProbe(h:Awaited<ReturnType<typeof stage3BHttpFixture>>){
 const {recordCommunicationEvent}=await import('../../server/services/communication-events');
 const {readNativeMessageWork}=await import('../../server/services/communications/native-message-work');
 const {matchesNativeWork,nativeWorkFilters}=await import('../../shared/native-mailbox-work');
 const one=async(sql:string,args:unknown[]=[]) =>(await h.pool.query(sql,args)).rows[0];
 const account='qa-native-work@example.test',otherAccount='qa-other-work@example.test',message='qa-native-'+randomUUID(),thread='thread-'+randomUUID();
 const contact=await one("INSERT INTO contacts(first_name,last_name,phone,company_name,record_class) VALUES('Native','Work','+15555550141','Exact Native Company','production') RETURNING id");
 const foreign=await one("INSERT INTO contacts(first_name,last_name,phone,company_name,record_class) VALUES('Foreign','Mailbox','+15555550143','Other Mailbox Company','production') RETURNING id");
 const deal=await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id",[contact.id,h.email('agent')]);
 const write=async(c:number,a:string,id:string,t:string,direction:'inbound'|'outbound',status?:string)=>recordCommunicationEvent({contactId:c,channel:'email',direction,provider:'gmail',externalMessageId:id,status,subject:'Same subject is not identity',metadata:{providerAccountId:a,nativeAccountId:a,nativeMessageId:id,nativeThreadId:t}} as never);
 const event=await write(contact.id,account,message,thread,'inbound');assert.ok(event);
 await write(foreign.id,otherAccount,message,thread,'inbound');
 const audit=await one("INSERT INTO audit_logs(action,entity_type,entity_id,details) VALUES('inbound_email_received','contact',$1,$2) RETURNING id",[contact.id,JSON.stringify({communicationEventId:event})]);
 await one("INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,contact_id,deal_id,owner_id,department,status) VALUES('audit:local',$1,'email',$2,$3,$4,'sales','in_progress') RETURNING id",['email:'+audit.id,contact.id,deal.id,h.userId('agent')]);
 let context=(await readNativeMessageWork('gmail',account,[message])).get(message)!;assert.ok(context);
 assert.equal(context.contactId,contact.id);assert.equal(context.company,'Exact Native Company');assert.equal(context.dealId,deal.id);assert.equal(context.lastReplyDirection,'inbound');
 assert.equal(context.workSourceKey,'audit:local::email:'+audit.id);
 const matches=(filter:object)=>matchesNativeWork({unread:true,context},nativeWorkFilters.parse(filter),h.userId('agent'));
 assert.ok(matches({owner:'me',company:'native company',state:'needs_reply'}));assert.ok(matches({owner:'team',department:'sales'}));assert.ok(!matches({owner:'unassigned'}));assert.ok(!matches({company:'Other Mailbox Company'}));
 assert.ok(!matchesNativeWork({unread:true,context:null},nativeWorkFilters.parse({owner:'unassigned'}),h.userId('agent')));
 assert.equal((await readNativeMessageWork('gmail',otherAccount,[message])).get(message)?.contactId,foreign.id);
 assert.equal((await readNativeMessageWork('sales',account,[message])).size,0);
 assert.equal((await readNativeMessageWork('gmail',account,['unlinked'])).size,0);
 await write(contact.id,account,'other-thread-'+randomUUID(),'unrelated-thread','outbound','sent');
 assert.equal((await readNativeMessageWork('gmail',account,[message])).get(message)?.lastReplyDirection,'inbound','Other-thread send cannot resolve this thread');
 await write(contact.id,account,'failed-thread-'+randomUUID(),thread,'outbound','failed');
 context=(await readNativeMessageWork('gmail',account,[message])).get(message)!;
 assert.equal(context.lastReplyDirection,'inbound','A failed outbound attempt is not an observed reply and must not clear needs-reply');
 await write(contact.id,account,'same-thread-'+randomUUID(),thread,'outbound','sent');
 context=(await readNativeMessageWork('gmail',account,[message])).get(message)!;assert.equal(context.lastReplyDirection,'outbound');assert.ok(!matches({state:'needs_reply'}));
 return 'Actual canonical writers and native context SQL preserve exact source/account/message/thread, linked Company/Contact/Deal and retained owner/team work; me/team/company/unread/needs-reply rules hold, unknown is not unassigned, other thread/account/source cannot contaminate context, and same-thread outbound clears needs-reply.';
}
