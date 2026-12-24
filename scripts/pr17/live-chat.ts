import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/live-chat')).registerLiveChatRoutes(app),undefined,{backgroundProfile:'off'});
try{
 const contacts=(await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('ScopeNeedle','Own','+15555550211',$1,'production'),('ScopeNeedle','Unassigned','+15555550212',null,'production'),('ScopeNeedle','Other','+15555550213',$2,'production') RETURNING id",[h.email('agent'),h.email('other')])).rows;
 const chats=[];for(const contact of contacts)chats.push((await h.pool.query("INSERT INTO live_chats(session_id,contact_id,status) VALUES($1,$2,'active') RETURNING id",['synthetic-session-'+contact.id,contact.id])).rows[0]);
 const list=await h.request('agent','GET','/api/live-chat/sessions?status=active');assert.equal(list.status,200);assert.deepEqual(list.body.map((row:any)=>row.id),[chats[0].id],'Agents must not discover unassigned or other-owner sessions');
 const search=await h.request('agent','GET','/api/live-chat/contacts/search?q=ScopeNeedle');assert.equal(search.status,200);assert.deepEqual(search.body.map((row:any)=>row.id),[contacts[0].id]);
 assert.equal((await h.request('agent','GET','/api/live-chat/sessions/'+chats[1].id+'/messages')).status,404);
 await h.pool.query('UPDATE contacts SET assigned_to=$2 WHERE id=$1',[contacts[0].id,h.email('other')]);assert.equal((await h.request('agent','GET','/api/live-chat/sessions?status=active')).body.length,0);
 assert.equal(h.externalCalls(),0);console.log('PASS native chat list/search hide unassigned and foreign contacts; detail and current reassignment remain fenced without provider calls');
}finally{await h.close();}
