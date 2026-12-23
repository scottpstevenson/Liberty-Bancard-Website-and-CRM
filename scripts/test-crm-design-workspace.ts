import assert from 'node:assert/strict';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{(await import('../server/routes/records-workspace')).registerRecordsWorkspaceRoutes(app);},undefined,{backgroundProfile:'off'});
const one=async(q:string,v:unknown[]=[]) =>(await h.pool.query(q,v)).rows[0];
try{
 const c=await one("INSERT INTO companies(legal_name,created_by_user_id,record_class) VALUES('Workspace verification',$1,'production') RETURNING id",[h.userId('agent')]);
 const other=await one("INSERT INTO companies(legal_name,created_by_user_id,record_class) VALUES('Unrelated workspace',$1,'production') RETURNING id",[h.userId('other')]);
 for(const role of ['agent','other']){
  const person=await one("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Facet',$1,$2,$3,'production') RETURNING id",[role,role==='agent'?'+15555550111':'+15555550112',h.email(role)]);
  await one("INSERT INTO contact_companies(company_id,contact_id,role,is_primary) VALUES($1,$2,'employee',true) RETURNING id",[c.id,person.id]);
  await one("INSERT INTO deals(contact_id,company_id,owner,pipeline,stage,record_class) VALUES($1,$2,$3,'sales','New Lead','production') RETURNING id",[person.id,c.id,h.email(role)]);
 }
 const path='/api/records/companies/'+c.id+'/facets';
 const admin=await h.request('admin','GET',path);assert.equal(admin.status,200,JSON.stringify(admin.body));
 assert.deepEqual(Object.keys(admin.body.facets),['activity','contacts','opportunities','marketing','documents','accounts','service']);
 assert.equal(admin.body.facets.contacts.total,2);assert.equal(admin.body.facets.opportunities.total,2);
 const rep=await h.request('agent','GET',path);assert.equal(rep.status,200,JSON.stringify(rep.body));assert.equal(rep.body.facets.contacts.total,1);assert.equal(rep.body.facets.opportunities.total,1);
 for(const facet of ['marketing','documents','accounts','service']){assert.equal(rep.body.facets[facet].restricted,true);assert.equal(rep.body.facets[facet].total,null);assert.deepEqual(rep.body.facets[facet].items,[])}
 assert.equal((await h.request('agent','GET','/api/records/companies/'+other.id+'/facets')).status,404);
 for(const role of ['merchant','partner'])assert.equal((await h.request(role,'GET',path)).status,403);
 assert.match(admin.headers.get('cache-control')??'',/no-store/);assert.equal(h.externalCalls(),0);
 console.log('PASS company facets: seven authorized projections, exact counts, hidden sibling isolation, restricted facet counts and current role denial');
}finally{await h.close()}
