import assert from 'node:assert/strict';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/admin')).registerAdminRoutes(app),undefined,{backgroundProfile:'off'});
try{
 const agent=(await h.pool.query(`INSERT INTO agents(first_name,last_name,email,status) VALUES('Retained','Rep','retained-rep@example.test','active') RETURNING *`)).rows[0];
 const session=h.sessions.get('admin')!;
 const removed=await h.originalFetch(h.base+'/api/agents/'+agent.id,{method:'DELETE',headers:{Cookie:session.cookie,'X-CSRF-Token':session.token}});assert.equal(removed.status,404,'Unsupported agent DELETE is removed');
 const initial=(await h.request('admin','GET','/api/agents/'+agent.id)).body;
 const result=await h.request('admin','PATCH','/api/agents/'+agent.id,{status:'inactive',expectedUpdatedAt:initial.updatedAt});assert.equal(result.status,200);assert.equal(result.body.status,'inactive');
 assert.equal((await h.pool.query('SELECT first_name FROM agents WHERE id=$1',[agent.id])).rows[0].first_name,'Retained');
 assert.equal((await h.request('agent','PATCH','/api/agents/'+agent.id,{status:'active',expectedUpdatedAt:result.body.updatedAt})).status,403);
 assert.equal(h.externalCalls(),0);console.log('PASS 6 real HTTP rep profile deactivation checks');
}finally{await h.close()}
process.exit(0);
