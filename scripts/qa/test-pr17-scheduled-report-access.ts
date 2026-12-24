/** AC16. Real authenticated routes, period publisher and snapshot executor, synthetic records only. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';

applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/department-report')).registerDepartmentReports(app);
 (await import('../../server/routes/collaboration')).registerCollaboration(app);
},undefined,{backgroundProfile:'off'});
const q=async(text:string,values:unknown[]=[]) =>(await h.pool.query(text,values)).rows;
const base='/api/department-reports';
async function csv(role:string,path:string,ids:number[]){
 const result=await fetch(h.base+path,{headers:{Cookie:h.sessions.get(role)!.cookie}});
 assert.equal(result.status,200);
 assert.match(result.headers.get('cache-control')??'',/no-store/);
 const [metadata,header,...rows]=(await result.text()).trim().split(/\r?\n/);
 assert.match(metadata,/^# /);
 assert.equal(header,'Deal number,Deal,Stage now,Owner now');
 assert.deepEqual(rows.map(row=>Number(row.split(',')[0])),ids);
}
try{
 const {executeScheduledReportRequest:execute}=await import('../../server/services/report-summary-runs');
 const {publishLocalPeriods}=await import('../../server/services/department-periods');
 await q("UPDATE crm_movement_coverage SET started_at=now()-interval '1 day'");
 const definition={from:new Date(Date.now()-3600000).toISOString(),to:new Date(Date.now()+3600000).toISOString(),pipeline:'sales'};
 const view=base+'/movement?'+new URLSearchParams(definition);
 async function create(role:string,classification='production'){
  const [c]=await q("INSERT INTO contacts(first_name,last_name,phone,record_class,assigned_to) VALUES('Synthetic','Report',$1,$2,$3) RETURNING id",['555'+String(Math.floor(Math.random()*10000000)).padStart(7,'0'),classification,h.email(role)]);
  const [d]=await q("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead',$3) RETURNING id",[c.id,h.email(role),classification]);
  return d.id as number;
 }
 const a=await create('agent'),b=await create('other');
 await create('agent','test');
 const command={actorId:h.userId('agent'),accountVersion:1};
 const grant=await h.request('agent','POST','/api/collaborations',{...command,commandId:randomUUID(),action:'share',kind:'deal',recordId:a,ownerId:command.actorId,memberId:h.userId('other'),days:7});
 assert.equal(grant.status,200,JSON.stringify(grant.body));
 const grantId=grant.body.grantId,link='/api/collaborations?grantId='+grantId;
 assert.equal((await h.request('other','GET',link)).status,200);
 const saved=new Map<string,{id:string,due:string,run:string,download:string}>();
 for(const [role,ids] of [['admin',[a,b]],['manager',[a,b]],['agent',[a]],['other',[b]]] as [string,number[]][]){
  const current=await h.request(role,'GET',view);
  assert.equal(current.status,200,JSON.stringify(current.body));
  assert.deepEqual(current.body.closingIds,ids);
  const request=await h.request(role,'POST',base+'/requests',{definition,cadence:'weekly'});
  assert.equal(request.status,201,JSON.stringify(request.body));
  const {id,downloadUrl}=request.body;
  await csv(role,downloadUrl,ids);
  const due=new Date().toISOString(),snapshot=await execute(id,due);
  assert.equal(snapshot.automaticDeliveryEnabled,false);
  assert.equal(snapshot.replayed,false);
  assert.deepEqual(await execute(id,due),{...snapshot,replayed:true});
  const run=base+'/runs/'+snapshot.id;
  const summary=await h.request(role,'GET',run);
  assert.equal(summary.status,200);
  assert.deepEqual(summary.body.summary.recordIds,ids);
  assert.deepEqual(summary.body.report.closingIds,ids);
  await csv(role,run+'/export',ids);
  saved.set(role,{id,due,run,download:downloadUrl});
 }
 for(const role of ['merchant','partner','affiliate'])assert.equal((await h.request(role,'GET',view)).status,403);
 const first=saved.get('agent')!,second=saved.get('other')!;
 const denied=async(role:string,path:string)=>assert.equal((await h.request(role,'GET',path)).status,404);
 await denied('other',first.run);
 await denied('other',first.download);
 const future=(days:number)=>new Date(Date.now()+days*86400000);
 assert.equal(await publishLocalPeriods(future(14)),4);
 assert.equal(await publishLocalPeriods(future(14)),0);
 assert.equal((await h.request('agent','POST','/api/collaborations',{...command,commandId:randomUUID(),action:'revoke',grantId})).status,200);
 await denied('other',link);
 await csv('other',second.download,[b]);
 // Summary shares confer no report rights. A real transfer invalidates the old owner's entire snapshot.
 await q('UPDATE deals SET owner=$1 WHERE id=$2',[h.email('other'),a]);
 await denied('agent',first.run);
 await denied('agent',first.run+'/export');
 await assert.rejects(execute(first.id,first.due),{status:404});
 await csv('agent',first.download,[]);
 await csv('other',second.download,[a,b]);
 const next=await execute(first.id,new Date().toISOString());
 await csv('agent',base+'/runs/'+next.id+'/export',[]);
 // Rotate the account authority, then reauthenticate so the application must check the saved authority too.
 await q('UPDATE users SET account_version=account_version+1 WHERE id=$1',[h.userId('other')]);
 assert.equal((await h.login('other')).status,200);
 assert.equal((await h.request('other','GET',view)).status,200);
 for(const path of [second.run,second.run+'/export',second.download])await denied('other',path);
 for(const when of [second.due,new Date().toISOString()])await assert.rejects(execute(second.id,when),{status:404});
 assert.equal(await publishLocalPeriods(future(21)),3);
 assert.deepEqual((await h.request('other','GET',base+'/schedules')).body.items,[]);
 assert.equal((await q('SELECT count(*)::int AS n FROM crm_report_periods WHERE request_id=$1',[second.id]))[0].n,1);
 assert.equal((await q('SELECT count(*)::int AS n FROM crm_report_runs WHERE request_id=$1',[second.id]))[0].n,1);
 assert.equal(h.externalCalls(),0);
 assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS AC16: four staff scopes, three portal denials, exact report/CSV/in-app snapshot IDs, summary share isolation, transfer, replay, stale account denial at period publication, execution and download, zero providers');
}finally{await h.close()}
