/** Disposable PostgreSQL only. Emit cardinalities and plans, never query text or identities. */
import assert from "node:assert/strict";
import {writeFileSync} from "node:fs";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {assertDisposableTestInfrastructure} from "../test-infrastructure-guard";
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from "../certification-provider-deny";

await assertDisposableTestInfrastructure({operation:"PR17 synthetic read scale",requireRedis:true});
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL="https://liberty.example.test";
assert.ok(process.argv[2],"Pass a new private JSON evidence path");
const h=await stage3BHttpFixture(async app=>{
 (await import("../../server/routes/imports")).registerImportsRoutes(app);
 (await import("../../server/routes/lead-ops")).registerLeadOpsRoutes(app);
 (await import("../../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
 (await import("../../server/routes/deals")).registerDealsRoutes(app);
 (await import("../../server/routes/analytics")).registerAnalyticsRoutes(app);
 (await import("../../server/routes/records-workspace")).registerRecordsWorkspaceRoutes(app);
 (await import("../../server/routes/crm-operations")).registerCrmOperationsRoutes(app);
},undefined,{backgroundProfile:"off"});
const sql=async(q:string,v:unknown[]=[]) =>(await h.pool.query(q,v)).rows;
const counts={leads:100000,deals:10000,dailyStats:300000,trashed:10000};
const times:Record<string,number[]>={},plans:Record<string,unknown>={};
const queries=new Map<string,{text:string,values:any[]}>();
let phase="";
try{
 {
  await sql(`INSERT INTO sunbiz_entities(entity_name,vertical,score,enrichment_status) SELECT 'Synthetic corpus '||i,CASE WHEN i%2=0 THEN 'Retail' ELSE 'Other' END,'warm','pending' FROM generate_series(1,100000)i`);
  await sql(`INSERT INTO deals(name,owner,stage,pipeline,record_class,mid) SELECT 'Synthetic page '||i,CASE WHEN i%5=0 THEN $2 ELSE $1 END,'New Lead','sales','production','MID'||i FROM generate_series(1,10000)i`,[h.email("manager"),h.email("agent")]);
  for(let start=1;start<=30;start+=3)await sql(`INSERT INTO mid_daily_stats(deal_id,mid,date,volume,tx_count,chargeback_count) SELECT d.id,d.mid,to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-n,'YYYY-MM-DD'),CASE WHEN d.id%2=0 THEN 0 ELSE 10 END,0,0 FROM deals d CROSS JOIN generate_series($1::int,$1::int+2)n`,[start]);
  await sql(`WITH inserted AS(INSERT INTO tasks(title,assigned_to,deleted_at) SELECT 'Retained local work '||i,$1,now() FROM generate_series(1,10000)i RETURNING id) INSERT INTO crm_work_trash(object_kind,object_id,trashed_by,reason) SELECT 'task',id,$2,'Synthetic retained work' FROM inserted`,[h.email('manager'),h.userId('manager')]);
  for(const table of ['sunbiz_entities','deals','mid_daily_stats','tasks','crm_work_trash','crm_deal_movements'])await sql('ANALYZE '+table);
 }
 const wrapped=new WeakSet();
 h.pool.on("acquire",(client:any)=>{
  if(wrapped.has(client))return;
  wrapped.add(client);
  const query=client.query.bind(client);
  client.query=(...a:any[])=>{
   const text=typeof a[0]==="string"?a[0]:a[0]?.text;
   if(phase&&/^\s*(SELECT|WITH)\b/i.test(text)&&!/(INSERT|DELETE|UPDATE|set_config)\b/i.test(text)){
    const key=text.includes("processing_days")?text.includes('page_as_of')?'page':'signal':text.includes('crm_deal_movements')?'movement':text.includes('crm_work_trash')?'trash':text.includes('sunbiz_entities')?'lead'+text.length:text.includes('jsonb_object_agg(stage')?'counts':'';
    if(key)queries.set(phase+'-'+key,{text,values:a[0]?.values??(Array.isArray(a[1])?a[1]:[])});
   }
   return query(...a);
  };
 });
 const get=async(label:string,url:string,n=1,role="manager")=>{
  phase=label;
  const start=performance.now();
  const responses=await Promise.all(Array.from({length:n},()=>h.request(role,"GET",url)));
  (times[label]??=[]).push(Math.round(performance.now()-start));phase="";
  for(const r of responses)assert.equal(r.status,200,label+" "+r.status);
  return responses[0].body;
 };
 const {storage}=await import("../../server/storage");let scans=0;
 const original=storage.getSunbizAggregateStats.bind(storage);
 storage.getSunbizAggregateStats=async()=>{scans++;return original()};
 for(let i=0;i<3;i++)await get("outreach4","/api/outreach/status",4);
 assert.equal(scans,1);
 for(let i=0;i<3;i++){
  const stats=await get("lead4","/api/lead-ops/stats",4);
  if(stats.statsAvailable)assert.equal(stats.total,counts.leads);
  else assert.equal(i,0);
 }
 const opening=new Date().toISOString();
 await sql("UPDATE deals SET stage='Closed Won' WHERE id=(SELECT min(id) FROM deals)");
 for(let i=0;i<3;i++){
  const movement=await get("movement","/api/department-reports/movement?"+new URLSearchParams({from:opening,to:new Date(Date.now()+1000).toISOString(),owner:h.email('agent')}));
  assert.equal(movement.closing,2000);assert.ok(movement.reconciles);
  const trash=await get("trash","/api/work-trash?limit=20");assert.equal(trash.items.length,20);assert.ok(trash.next);
 }
 for(const [label,role,filters,total] of [["pipeline","manager","",10000],["owned","agent","",2000],["filtered","manager","&processingSignal=no_activity",5000]] as const){
  for(let i=0;i<3;i++){
   const page=await get(label,"/api/deals?pipeline=sales&limit=50&offset="+(50*i)+filters,1,role);
   assert.equal(page.total,total);assert.equal(page.data.length,50);
   if(label==="filtered")assert.ok(page.data.every((d:any)=>d.processingSummary.totalVolume===0));
  }
 }
 function nodes(p:any):any[]{
  return [{node:p["Node Type"],relation:p["Relation Name"],index:p["Index Name"],cte:p["Subplan Name"],rows:p["Actual Rows"],loops:p["Actual Loops"],ms:p["Actual Total Time"],blocks:p["Shared Hit Blocks"],temp:p["Temp Written Blocks"]},...(p.Plans??[]).flatMap(nodes)];
 }
 for(const [key,{text,values}] of queries){
  const plan=(await sql("EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) "+text,values))[0]["QUERY PLAN"][0];
  const tree=nodes(plan.Plan);
  plans[key]={ms:plan["Execution Time"],tree};
  if(key.endsWith("-page"))assert.equal(tree.find(x=>x.cte==="CTE scoped")?.rows,50);
 }
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 for(const key of ["pipeline-page","owned-page","filtered-signal","filtered-page","trash-trash","movement-movement"])assert.ok(plans[key],key);
 writeFileSync(process.argv[2],JSON.stringify({counts,times,scans,plans,externalCalls:0},null,2),{mode:0o600,flag:"wx"});
}finally{await h.close()}
