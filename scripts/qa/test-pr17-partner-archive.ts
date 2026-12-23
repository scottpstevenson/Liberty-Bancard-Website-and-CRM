import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/partner-orgs')).registerPartnerOrgsRoutes(app),undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 const org=(await h.pool.query(`INSERT INTO partner_organizations(name,slug,status) VALUES('Retained Partner','retained-partner','active') RETURNING *`)).rows[0];
 eq((await h.request('admin','DELETE','/api/partner-orgs/'+org.id,{})).status,400,'Archive requires explicit reviewed impact');
 const preview=await h.request('admin','GET',`/api/partner-orgs/${org.id}/retention-preview?action=archive`);eq(preview.status,200,'Admin can preview named archive impact');eq(preview.body.name,org.name,'Impact names exact organization');
 const child=(await h.pool.query(`INSERT INTO partner_org_users(partner_org_id,email,first_name,password_hash) VALUES($1,'retained-member@example.test','Retained','not-a-real-credential') RETURNING *`,[org.id])).rows[0];
 const command={action:'archive',fingerprint:preview.body.fingerprint,reason:'Reviewed local archive and retained partner relationships',commandId:randomUUID(),confirmed:true};
 eq((await h.request('admin','DELETE','/api/partner-orgs/'+org.id,command)).status,409,'Changed dependencies refuse stale archive');
 const fresh=(await h.request('admin','GET',`/api/partner-orgs/${org.id}/retention-preview?action=archive`)).body;
 eq(fresh.dependencies.some((d:any)=>d.kind==='partner_org_users'&&d.id===child.id),true,'Impact names retained partner member');
 const apply={...command,fingerprint:fresh.fingerprint};eq((await h.request('admin','DELETE','/api/partner-orgs/'+org.id,apply)).status,200,'Reviewed archive succeeds');
 eq((await h.request('admin','DELETE','/api/partner-orgs/'+org.id,apply)).status,200,'Archive response-loss retry replays retained receipt');
 eq((await h.pool.query('SELECT * FROM partner_org_users WHERE id=$1',[child.id])).rows[0],child,'Archive retains exact linked member');
 eq((await h.pool.query('SELECT status FROM partner_organizations WHERE id=$1',[org.id])).rows[0].status,'archived','Organization retained as archived');
 eq((await h.request('admin','PATCH','/api/partner-orgs/'+org.id,{name:'Bypass archive'})).status,409,'Archived organization cannot bypass through generic edit');
 eq((await h.request('manager','GET',`/api/partner-orgs/${org.id}/retention-preview?action=restore`)).status,403,'Manager cannot widen existing admin archive authority');
 const restore=(await h.request('admin','GET',`/api/partner-orgs/${org.id}/retention-preview?action=restore`)).body;
 eq((await h.request('admin','POST',`/api/partner-orgs/${org.id}/restore`,{...command,action:'restore',fingerprint:restore.fingerprint,commandId:randomUUID()})).status,200,'Reviewed restore succeeds');
 eq((await h.pool.query('SELECT status FROM partner_organizations WHERE id=$1',[org.id])).rows[0].status,'active','Restore returns original status');eq(h.externalCalls(),0,'No provider calls');
 console.log(`PASS ${checks} real HTTP partner archive checks`);
}finally{await h.close()}
process.exit(0);
