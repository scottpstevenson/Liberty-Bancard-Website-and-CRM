import assert from 'node:assert/strict';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/contacts')).registerContactsRoutes(app),undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 const c=(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Before','Fixture','history@example.test','+15555550131',$1,'production') RETURNING id`,[h.email('agent')])).rows[0];
 const session=h.sessions.get('agent')!;const history=await h.originalFetch(h.base+`/api/contacts/${c.id}/field-history`,{headers:{Cookie:session.cookie}});eq(history.status,200,'Authorized contact has field-history endpoint');
 const current=(await h.request('agent','GET','/api/contacts/'+c.id)).body;
 eq((await h.request('agent','PUT','/api/contacts/'+c.id,{firstName:'After',title:'Account lead',leadSource:'Recorded referral',expectedVersion:current.editVersion})).status,200,'Actual profile update succeeds');
 const changes=(await h.request('agent','GET',`/api/contacts/${c.id}/field-history`)).body.items;
 const field=changes.flatMap((r:any)=>r.fields).find((f:any)=>f.key==='firstName');eq(field.before,'Before','Field history records prior value');eq(field.after,'After','Field history records confirmed new value');
 for(const [key,value] of [['title','Account lead'],['leadSource','Recorded referral']])eq(changes.flatMap((r:any)=>r.fields).find((f:any)=>f.key===key)?.after,value,'Shared profile history includes '+key);
 eq((await h.request('other','GET',`/api/contacts/${c.id}/field-history`)).status,404,'Unrelated private rep cannot read field history');
 await h.pool.query('UPDATE contacts SET assigned_to=NULL WHERE id=$1',[c.id]);eq((await h.request('agent','GET',`/api/contacts/${c.id}/field-history`)).status,404,'Unassigned history is hidden from former rep');
 eq(h.externalCalls(),0,'No provider calls');console.log(`PASS ${checks} real HTTP contact field-history checks`);
}finally{await h.close()}
process.exit(0);
