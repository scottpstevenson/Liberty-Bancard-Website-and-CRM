import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';
export async function pipelinePopulationProbe(h:Awaited<ReturnType<typeof stage3BHttpFixture>>){
 const ids:number[]=[],contacts:number[]=[];
 const one=async(sql:string,p:unknown[]=[]) => (await h.pool.query(sql,p)).rows[0];
 try{
  const seed=async(company:string,kind:'idle'|'decline'|'sparse',owner='agent',volume='100')=>{
   const c=await one("INSERT INTO contacts(first_name,last_name,phone,company_name,assigned_to,record_class) VALUES('Sort','Probe','+15555550149',$1,$2,'production') RETURNING id",[company,h.email(owner)]);contacts.push(c.id);
   const mid='QA-'+randomUUID();const d=await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class,mid,total_volume) VALUES($1,$2,'sales','New Lead','production',$3,$4) RETURNING id",[c.id,h.email(owner),mid,volume]);ids.push(d.id);
   await h.pool.query(`INSERT INTO mid_daily_stats(mid,deal_id,contact_id,date,volume)
    SELECT $1,$2,$3,to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-n,'YYYY-MM-DD'),
     CASE WHEN $4='decline' THEN CASE WHEN n>15 THEN 100 ELSE 50 END ELSE 0 END
    FROM generate_series(1,$5::int)n`,[mid,d.id,c.id,kind,kind==='sparse'?29:30]);
   return d.id;
  };
  const z=await seed('Zebra zero','idle','agent','2'),a=await seed('Alpha zero','idle','agent','100');
  const decline=await seed('Declining','decline'),sparse=await seed('Unknown sparse','sparse');
  await seed('Foreign idle','idle','other');
  const get=async(role:string,query:Record<string,string>)=>{
   const r=await h.request(role,'GET','/api/deals?'+new URLSearchParams({pipeline:'sales',...query}));
   assert.equal(r.status,200,JSON.stringify(r.body));return r.body;
  };
  for(const field of ['name','stage','owner','volume','nextFollowUp','updatedAt'])for(const direction of ['asc','desc'])
   await get('agent',{savedSort:field+'.'+direction,limit:'1'});
  const query={processingSignal:'no_activity',savedSort:'name.asc',limit:'1'};
  const first=await get('agent',{...query,offset:'0'}),second=await get('agent',{...query,offset:'1'}),empty=await get('agent',{...query,offset:'2'});
  assert.deepEqual([first.data[0].id,second.data[0].id],[a,z]);
  for(const p of [first,second,empty]){assert.equal(p.total,2);assert.equal(p.stageDistribution['New Lead'],2);assert.equal(p.snapshotConsistency,'count_snapshot_and_current_page');
   assert.deepEqual(p.countSnapshot,{asOf:p.asOf,maxAgeMs:0,revisionBound:false});
   assert.ok(Date.parse(p.pageAsOf)>=Date.parse(p.asOf));}
  assert.deepEqual(empty.data,[]);
  const management=await get('admin',{...query,limit:'25'});
  assert.equal(management.total,3);
  assert.deepEqual(management.countSnapshot,{asOf:management.asOf,maxAgeMs:10000,revisionBound:true});
  const declining=await get('agent',{processingSignal:'trending_down',limit:'25'});
  assert.equal(declining.total,1);assert.equal(declining.data[0].id,decline);assert.ok(declining.data[0].processingSummary.trendPct<0);
  assert.ok(!declining.data.some((v:any)=>v.id===sparse));
  assert.deepEqual((await get('agent',{processingSignal:'no_activity',savedSort:'volume.desc,name.asc',limit:'25'})).data.map((v:any)=>v.id),[a,z]);
  const bad=await h.request('agent','GET','/api/deals?pipeline=sales&savedSort=name.asc,missing.desc');assert.equal(bad.status,400);
  await h.pool.query('UPDATE deals SET owner=$1 WHERE id=$2',[h.email('other'),a]);
  assert.equal((await get('agent',{processingSignal:'no_activity',limit:'25'})).total,1);
  return 'All six saved keys both directions execute; exact name/numeric compound order before paging; 30-day zero/decline cohorts, 29-day unknown exclusion, role and owner-revocation counts, stage distribution and empty-offset totals use fresh private counts and a revision-bound management snapshot with reauthorized page rows.';
 }finally{
  if(ids.length)await h.pool.query('UPDATE deals SET archived_at=now() WHERE id=ANY($1::int[])',[ids]);
  if(contacts.length)await h.pool.query('UPDATE contacts SET archived_at=now() WHERE id=ANY($1::int[])',[contacts]);
 }
}
