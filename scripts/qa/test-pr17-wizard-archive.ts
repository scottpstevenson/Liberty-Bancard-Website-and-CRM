import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/wizard')).registerWizardRoutes(app),undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 const make=async(tag:boolean)=>(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,tags,record_class) VALUES('Wizard','Fixture',$1,'+15555550124',$2,'test') RETURNING id`,[tag?'wizard@example.test':'real@example.test',tag?['wizard_test_contact']:[]])).rows[0].id;
 const id=await make(true),real=await make(false);
 const result=await h.request('admin','DELETE','/api/wizard/test-contact/'+id);
 eq(result.status,200,'Wizard cleanup succeeds');eq(result.body.archived,true,'Wizard cleanup explicitly archives instead of deleting');
 const row=(await h.pool.query('SELECT * FROM contacts WHERE id=$1',[id])).rows[0];assert.ok(row.archived_at);checks++;
 const message=(await h.pool.query(`INSERT INTO communication_events(contact_id,direction,channel,provider,body,status) VALUES($1,'outbound','email','manual','Retained synthetic history','sent') RETURNING *`,[id])).rows[0];
 eq((await h.request('manager','DELETE','/api/wizard/test-contact/'+id)).status,200,'Archive retry succeeds with retained restricted message');
 eq((await h.pool.query('SELECT * FROM communication_events WHERE id=$1',[message.id])).rows[0],message,'Wizard cleanup retains exact message');
 eq((await h.request('admin','DELETE','/api/wizard/test-contact/'+real)).status,403,'Wizard cleanup refuses untagged contacts');
 eq((await h.request('agent','DELETE','/api/wizard/test-contact/'+id)).status,403,'Private agent cannot perform wizard cleanup');
 eq(h.externalCalls(),0,'No provider calls');console.log(`PASS ${checks} real HTTP wizard archive checks`);
}finally{await h.close()}
process.exit(0);
