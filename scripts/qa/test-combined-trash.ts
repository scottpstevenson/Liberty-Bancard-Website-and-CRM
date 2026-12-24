import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app),undefined,{backgroundProfile:'off'});
try{
 const id=h.userId('admin'),q=h.prefix;
 const run=async(s:string,p:unknown[])=>(await h.pool.query(s,p)).rows;
 const [{id:person}]=await run("INSERT INTO contacts(first_name,last_name,phone,record_class,archived_at) VALUES($1,'Person','5551113333','production',now()) RETURNING id",[q]);
 await run("INSERT INTO crm_recovery_state(kind,record_id,state,changed_by) VALUES('contact',$1,'trash',$2)",[person,id]);
 await run("WITH added AS (INSERT INTO tasks(title) SELECT $1||' Task '||i FROM generate_series(1,28) i RETURNING id) INSERT INTO crm_work_trash(object_kind,object_id,trashed_by,reason) SELECT 'task',id,$2,'Duplicate record' FROM added",[q,id]);
 const read=(role:string,search:string)=>h.request(role,'GET','/api/operations/trash?q='+encodeURIComponent(q)+search);
 assert.equal((await read('agent','')).status,403);
 assert.equal((await read('admin','&from=2099-01-01')).body.rows?.length,0);
 assert.equal((await read('admin','&until=1999-12-31')).body.rows?.length,0);
 assert.equal((await read('admin','&from=2026-02-29')).status,400);
 assert.equal((await read('admin','&from=2026-12-31&until=2026-12-30')).status,400);
 const first=await read('admin',''),next=await read('admin','&offset=25');
 assert.equal(first.status,200,JSON.stringify(first.body));assert.equal(first.body.rows.length,25);
 assert.equal(next.body.rows.length,4);assert.ok(first.body.hasNext&&!next.body.hasNext);
 const all=[...first.body.rows,...next.body.rows];
 assert.equal(new Set(all.map(r=>r.kind+r.id)).size,29);
 assert.ok(all.every(r=>r.deletedAt&&r.deletedBy));
 assert.equal((await read('manager','&kind=contact')).body.rows[0].id,String(person));
 assert.equal((await read('manager','%20Task%2028')).body.rows.length,1);
 console.log('PASS unified staff Trash, administrator/manager scope, rep exclusion, name search, actor, time and pagination');
}finally{await h.close()}
