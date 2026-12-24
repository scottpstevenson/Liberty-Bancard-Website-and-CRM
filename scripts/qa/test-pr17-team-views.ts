import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/records-workspace')).registerRecordsWorkspaceRoutes(app);(await import('../../server/routes/contacts')).registerContactsRoutes(app)},undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 await h.pool.query(`INSERT INTO crm_staff_directory(user_id,team,updated_by) SELECT id,CASE WHEN id=$1 OR id=$2 THEN 'Sales' ELSE 'Operations' END,$3 FROM users`,[h.userId('agent'),h.userId('other'),h.userId('admin')]);
 const view=await h.request('agent','POST','/api/records/views',{name:'Shared Sales preferences',entityType:'contact',filters:{},layout:{version:1,columns:[],sorts:[],viewType:'table'},commandId:randomUUID()});eq(view.status,200,'Private rep creates own view');
 const session=h.sessions.get('agent')!;const command={team:'Sales',revoke:false,commandId:randomUUID()};
 const shared=await h.originalFetch(h.base+`/api/records/views/${view.body.id}/share-team`,{method:'POST',headers:{Cookie:session.cookie,'X-CSRF-Token':session.token,'Content-Type':'application/json'},body:JSON.stringify(command)});eq(shared.status,200,'Owner explicitly shares with their team');
 eq((await h.request('other','GET','/api/records/views?entityType=contact')).body.some((r:any)=>r.id===view.body.id&&!r.editable),true,'Current team member reads presentation as nonowner');
 await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Private','Owner','team-private@example.test','+15555550130',$1,'production')`,[h.email('agent')]);
 eq((await h.request('other','GET','/api/contacts?limit=50')).body.data.length,0,'Team view does not grant access to owner contacts');
 eq((await h.request('agent','POST',`/api/records/views/${view.body.id}/share-team`,{team:'Operations',revoke:false,commandId:randomUUID()})).status,404,'Private rep cannot target another team');
 await h.pool.query(`UPDATE crm_staff_directory SET team='Operations' WHERE user_id=$1`,[h.userId('other')]);
 eq((await h.request('other','GET','/api/records/views?entityType=contact')).body.some((r:any)=>r.id===view.body.id),false,'Leaving team revokes view visibility dynamically');
 eq((await h.request('other','POST',`/api/records/views/${view.body.id}/duplicate`,{name:'Unauthorized copy',commandId:randomUUID()})).status,404,'Former team member cannot duplicate retained view ID');
 await h.pool.query(`UPDATE crm_staff_directory SET team='Operations' WHERE user_id=$1`,[h.userId('agent')]);
 eq((await h.request('agent','POST',`/api/records/views/${view.body.id}/share-team`,{team:'Sales',revoke:true,commandId:randomUUID()})).status,200,'Owner revokes team grant');eq(h.externalCalls(),0,'No provider calls');console.log(`PASS ${checks} real HTTP team view checks`);
}finally{await h.close()}
process.exit(0);
