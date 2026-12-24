/** Real Passport/CSRF HTTP fixture, existing source authority and socket-only disposable DB. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{
 (await import('../server/routes/search')).registerSearchRoutes(app);
 (await import('../server/routes/inbox')).registerInboxRoutes(app);
},undefined,{backgroundProfile:'off'});
const one=async(q:string,values:unknown[]=[]) =>(await h.pool.query(q,values)).rows[0];
const marker='SearchScope'+randomUUID().slice(0,8);
const search=async(role:string,q:string)=>{const r=await h.request(role,'GET','/api/search?q='+encodeURIComponent(q));assert.equal(r.status,200,JSON.stringify(r.body));assert.match(r.headers.get('cache-control')??'',/no-store/);return r.body.results as any[]};
const only=(rows:any[],type:string)=>rows.filter(row=>row.type===type);
try{
 const owner=await one("INSERT INTO contacts(first_name,last_name,email,phone,company_name,record_class,assigned_to) VALUES($1,'Owner',$2,'+15555550122',$1,'production',$3) RETURNING id",[marker,marker+'@merchant.example',h.email('agent')]);
 const other=await one("INSERT INTO contacts(first_name,last_name,phone,company_name,record_class,assigned_to) VALUES($1,'Private','+15555550124',$1,'production',$2) RETURNING id",[marker,h.email('other')]);
 const test=await one("INSERT INTO contacts(first_name,last_name,phone,company_name,record_class,assigned_to) VALUES($1,'Synthetic','+15555550125',$1,'test',$2) RETURNING id",[marker,h.email('agent')]);
 const deal=await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id",[owner.id,h.email('agent')]);
 const otherDeal=await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id",[other.id,h.email('other')]);
 const business=await one("INSERT INTO businesses(canonical_name,normalized_name,record_class) VALUES($1,$1,'production') RETURNING id",[marker]);
 const testBusiness=await one("INSERT INTO businesses(canonical_name,normalized_name,record_class) VALUES($1,$1,'test') RETURNING id",[marker+'Hidden']);
 const location=await one("INSERT INTO business_locations(business_id,location_name,street_address,city,state,postal_code,email,phone) VALUES($1,$2,'12 Harbor Lane','Miami','FL','33101',$3,'+15555550123') RETURNING id",[business.id,marker+' Branch',marker+'@location.example']);
 await one("INSERT INTO business_locations(business_id,location_name) VALUES($1,$2) RETURNING id",[testBusiness.id,marker+' Hidden Branch']);
 const rawMid='876543210123';
 const mid=await one("INSERT INTO merchant_mids(contact_id,deal_id,mid,processor_name,status) VALUES($1,$2,$3,'payarc','active') RETURNING id",[owner.id,deal.id,rawMid]);
 const hiddenMid=await one("INSERT INTO merchant_mids(contact_id,mid,processor_name,status) VALUES($1,'876543210124','payarc','active') RETURNING id",[test.id]);
 const mismatchedMid=await one("INSERT INTO merchant_mids(contact_id,deal_id,mid,status) VALUES($1,$2,'876543210125','active') RETURNING id",[owner.id,otherDeal.id]);
 const source=await one("INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,contact_id,source_body) VALUES('mail:owned','same-id','email','provider-thread',$1,$2) RETURNING id",[owner.id,marker+' body '+rawMid]);
 await one("INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,contact_id,source_body) VALUES('mail:private','same-id','email',$1,$2) RETURNING id",[other.id,marker+' secret']);
 const site=await one("INSERT INTO live_chats(session_id,visitor_name,contact_id) VALUES($1,$2,$3) RETURNING id",[randomUUID(),marker,owner.id]);
 await one("INSERT INTO live_chats(session_id,visitor_name,contact_id) VALUES($1,$2,$3) RETURNING id",[randomUUID(),marker,other.id]);
 for(let n=0;n<8;n++)await one("INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,contact_id,source_body) VALUES('mail:private',$1,'email',$2,$3) RETURNING id",['private-'+n,other.id,marker+' private message']);
 const agent=await search('agent',marker);assert.ok(!JSON.stringify(agent).includes(rawMid),'owned conversation snippet masks a known full MID');
 const threads=only(agent,'conversation');assert.equal(threads.length,2,'hidden newer conversations are filtered before limit');
 assert.ok(threads.some(row=>row.id==='mail:owned::same-id'));assert.ok(threads.some(row=>row.id===`live_chat:local::session:${site.id}`));
 assert.equal(only(agent,'location').length,0);assert.equal(only(agent,'mid').length,0);
 for(const row of threads){const u=new URL(row.href,'http://localhost');assert.equal(u.pathname,'/dashboard/comms-hub');const exact=await h.request('agent','GET','/api/inbox/items/'+encodeURIComponent(u.searchParams.get('thread')!));assert.equal(exact.status,200,JSON.stringify(exact.body));assert.equal(exact.body.id,u.searchParams.get('thread'));}
 for(const role of ['admin','manager']){
  const result=await search(role,marker);assert.equal(only(result,'location').length,1);assert.deepEqual(only(result,'mid').map(row=>row.id),[mid.id]);assert.ok(only(result,'conversation').length<=5);
  assert.ok(!JSON.stringify(result).includes(rawMid),'raw MID does not appear in results or message snippet');
  const loc=only(result,'location')[0];assert.ok(loc.href.endsWith(`?locationId=${location.id}`));
  const selected=await h.request(role,'GET',`/api/search/records/location/${location.id}?businessId=${business.id}`);assert.equal(selected.status,200);assert.equal(selected.body.id,location.id);
  assert.equal((await h.request(role,'GET',`/api/search/records/location/${location.id}?businessId=${testBusiness.id}`)).status,404);
  const mids=only(await search(role,rawMid),'mid');assert.equal(mids.length,1);assert.equal(mids[0].id,mid.id);assert.ok(mids[0].href.endsWith('midRecord='+mid.id));assert.match(mids[0].title,/\*+0123$/);
  const selectedMid=await h.request(role,'GET','/api/search/records/mid/'+mid.id);assert.equal(selectedMid.status,200);assert.ok(!JSON.stringify(selectedMid.body).includes(rawMid));
  assert.equal((await h.request(role,'GET','/api/search/records/mid/'+hiddenMid.id)).status,404);
  assert.equal((await h.request(role,'GET','/api/search/records/mid/'+mismatchedMid.id)).status,404);
 }
 assert.equal(only(await search('manager',marker+'@location.example'),'location').length,1);
 assert.equal(only(await search('manager','12 Harbor Lane'),'location').length,1);
 assert.equal(only(await search('manager','1 (555) 555-0123'),'location').length,1);
 assert.equal(only(await search('agent','1 (555) 555-0122'),'conversation').length,2);
 assert.equal(only(await search('manager','0123'),'mid').length,1);
 const alphaMid=await one("INSERT INTO merchant_mids(contact_id,mid,status) VALUES($1,'AB87654321XY','active') RETURNING id",[owner.id]);
 assert.equal(only(await search('manager','AB87654321XY'),'mid')[0].id,alphaMid.id,'case-sensitive source identifiers retain the original query');

 assert.equal(only(await search('agent','mail:owned::same-id'),'conversation')[0].id,'mail:owned::same-id');
 assert.equal(only(await search('agent',`live_chat:local::session:${site.id}`),'conversation')[0].id,`live_chat:local::session:${site.id}`);
 const alternativeBusiness=await one("INSERT INTO businesses(canonical_name,normalized_name,record_class) VALUES('Alternative sites','alternative sites','production') RETURNING id");
 for(let n=0;n<8;n++)await one("INSERT INTO business_locations(business_id,location_name,postal_code) VALUES($1,$2,$3) RETURNING id",[alternativeBusiness.id,'Alternative branch '+n,'prefix'+location.id]);
 assert.equal(only(await search('manager',String(location.id)),'location')[0].id,location.id,'exact location ID ranks ahead of newer partial matches');

 assert.equal((await h.request('agent','GET','/api/search/records/location/'+location.id)).status,404);
 assert.equal((await h.request('agent','GET','/api/search/records/mid/'+mid.id)).status,404);
 assert.equal((await h.request('manager','GET','/api/search/records/location/not-an-id')).status,400);
 assert.equal((await h.request('other','GET','/api/inbox/items/'+encodeURIComponent('mail:owned::same-id'))).status,404,'namespace and contact scope are preserved at destination');
 for(const role of ['merchant','affiliate','partner'])assert.equal((await h.request(role,'GET','/api/search?q='+marker)).status,403);
 await h.pool.query('UPDATE contacts SET assigned_to=$1 WHERE id=$2',[h.email('other'),owner.id]);
 assert.equal(only(await search('agent',marker),'conversation').length,0,'revoked assignment removes both sources immediately');
 assert.equal((await h.request('agent','GET','/api/inbox/items/'+encodeURIComponent('mail:owned::same-id'))).status,404);
 await h.pool.query('UPDATE contacts SET archived_at=now() WHERE id=$1',[owner.id]);
 assert.equal((await h.request('manager','GET','/api/search/records/mid/'+mid.id)).status,404,'selected MID rechecks current contact authority');
 await h.pool.query("UPDATE businesses SET record_class='test' WHERE id=$1",[business.id]);
 assert.equal((await h.request('manager','GET','/api/search/records/location/'+location.id)).status,404,'saved location link rechecks class');
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log(JSON.stringify({result:'PASS',ticket:'LB-UX-33',checks:['three dedicated types','SQL filtering before limits','exact Inbox namespaces and local site routes','management-only location and MID selections','masked MID and snippet values','live assignment/class/archive revocation','real role denial'],externalCalls:0}));
}finally{await h.close()}
