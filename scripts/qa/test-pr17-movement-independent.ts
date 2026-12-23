/** Actual scoped report and immutable PostgreSQL ledger; synthetic history only. */
import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
import {departmentReportBoundary,rebuildMovementReport} from '../../shared/department-report';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/department-report')).registerDepartmentReports(app),undefined,{backgroundProfile:'off'});
const q=async(text:string,values:unknown[]=[]) =>(await h.pool.query(text,values)).rows;
try{
 await q("UPDATE crm_movement_coverage SET started_at='2026-10-01T04:00:00Z'");
 const [contact]=await q("INSERT INTO contacts(first_name,last_name,phone,record_class,assigned_to) VALUES('History','Synthetic','5550005001','production',$1) RETURNING id",[h.email('agent')]);
 const [deal]=await q("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id",[contact.id,h.email('agent')]);
 const state=(stage:string,owner=h.email('agent'))=>({stage,owner,pipeline:'sales',recordClass:'production',archived:false});
 const timeline=[
  ['2026-10-31T23:59:59-04:00',null,state('New Lead')],
  ['2026-11-01T00:00:00-04:00',state('New Lead'),state('Closed Won')],
  ['2026-11-01T01:30:00-04:00',state('Closed Won'),state('New Lead')],
  ['2026-11-01T01:30:00-05:00',state('New Lead'),state('Closed Won')],
  ['2026-11-30T18:00:00-05:00',state('Closed Won'),state('Closed Won',h.email('manager'))],
  ['2026-12-01T00:00:00-05:00',state('Closed Won',h.email('manager')),state('New Lead',h.email('manager'))],
 ] as const;
 const ids:number[]=[];
 // A delayed owner event is inserted last but retains its original event date.
 for(const i of [0,1,2,3,5,4]){
  const [at,before,after]=timeline[i];
  const [event]=await q('INSERT INTO crm_deal_movements(deal_id,recorded_at,event_kind,before_state,after_state) VALUES($1,$2,$3,$4,$5) RETURNING id',[deal.id,at,before?'changed':'baseline',JSON.stringify(before),JSON.stringify(after)]);
  ids.push(Number(event.id));
 }
 const rows=await q('SELECT id,deal_id AS "dealId",recorded_at AS "recordedAt",event_kind AS "eventKind",before_state AS before,after_state AS after FROM crm_deal_movements WHERE id=ANY($1::bigint[])',[ids]);
 const events=rows.map(r=>({...r,id:Number(r.id),recordedAt:new Date(r.recordedAt).toISOString()}));
 const definition={from:departmentReportBoundary('2026-11-01')!,to:departmentReportBoundary('2026-12-01')!,timezone:'America/New_York' as const,stage:'Closed Won',pipeline:'sales',owner:''};
 const pure=rebuildMovementReport([...events,events[2]],definition);
 assert.deepEqual([pure.opening,pure.entered.length,pure.exited.length,pure.closing,pure.reconciles],[0,2,1,1,true]);
 for(const [role,owner,expected] of [['manager','',1],['manager',h.email('agent'),0],['manager',h.email('manager'),1],['other','',0]] as const){
  const response=await h.request(role,'GET','/api/department-reports/movement?'+new URLSearchParams({...definition,owner}));
  assert.equal(response.status,200,JSON.stringify(response.body));
  assert.equal(response.body.closing,expected);assert.equal(response.body.reconciles,true);
  assert.equal(response.body.closingIds.includes(deal.id),expected===1);
  assert.ok(response.body.movements.every((m:any)=>m.at<definition.to));
  assert.equal(response.body.opening+response.body.net,response.body.closing);
 }
 await assert.rejects(q('UPDATE crm_deal_movements SET after_state=after_state WHERE id=$1',[ids[0]]),/append only/);
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS actual movement HTTP/PG: month boundary, DST repeat, reopen/correction, delayed owner insertion, duplicate reducer input, exact per-owner/private scope, immutable ledger and zero providers');
}finally{await h.close()}
