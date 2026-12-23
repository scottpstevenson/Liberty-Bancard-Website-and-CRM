/** Full profile fields must remain reviewable after an authorized edit. */
import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/contacts')).registerContactsRoutes(app),undefined,{backgroundProfile:'off'});
try{
 const {rows:[contact]}=await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class,title,lead_source) VALUES('History','Synthetic','5550005003',$1,'production','Before title','Before source') RETURNING id",[h.email('agent')]);
 const current=await h.request('agent','GET','/api/contacts/'+contact.id);assert.equal(current.status,200);
 const updated=await h.request('agent','PUT','/api/contacts/'+contact.id,{expectedVersion:current.body.editVersion,title:'After title',leadSource:'After source'});
 assert.equal(updated.status,200,JSON.stringify(updated.body));
 const {rows:[persisted]}=await h.pool.query('SELECT title,lead_source FROM contacts WHERE id=$1',[contact.id]);
 assert.deepEqual(persisted,{title:'After title',lead_source:'After source'});
 const history=await h.request('agent','GET','/api/contacts/'+contact.id+'/field-history');assert.equal(history.status,200);
 const fields=history.body.items.flatMap((row:any)=>row.fields);
 for(const [key,before,after] of [['title','Before title','After title'],['leadSource','Before source','After source']]){
  const entry=fields.find((field:any)=>field.key===key);
  assert.ok(entry,'A confirmed '+key+' change must not disappear from field history');
  assert.deepEqual([entry.before,entry.after],[before,after]);
 }
 assert.equal((await h.request('other','GET','/api/contacts/'+contact.id+'/field-history')).status,404);
 assert.equal(h.externalCalls(),0);
 console.log('PASS profile title/source edits persist and appear as authorized before/after history; unrelated rep denied');
}finally{await h.close()}
