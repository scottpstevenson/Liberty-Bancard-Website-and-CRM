import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/campaigns')).registerCampaignsRoutes(app),undefined,{backgroundProfile:'off'});
try{
 const q=async(s:string,p:unknown[]=[]) =>(await h.pool.query(s,p)).rows;
 if(process.env.CRM_PR17_FOCUS!=='readiness'){
 const [empty]=await q("INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('Synthetic zero-step local sequence','paused','manual',$1) RETURNING id",[h.userId('admin')]);
 const [native]=await q("INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('Synthetic explicit GHL action','paused','manual',$1) RETURNING id",[h.userId('admin')]);
 await q("INSERT INTO sequence_steps(sequence_id,step_order,action_type) VALUES($1,1,'ghl_workflow')",[native.id]);
 assert.equal((await h.request('agent','GET','/api/sequences/grouping-meta')).status,403);
 const meta=await h.request('admin','GET','/api/sequences/grouping-meta');assert.equal(meta.status,200);assert.equal(meta.body.find((r:any)=>r.id===empty.id).wiring.status,'not_applicable','Empty CRM-owned sequence must not imply missing optional GHL credentials');assert.equal(meta.body.find((r:any)=>r.id===native.id).wiring.status,'missing');
 console.log('PASS zero-step CRM sequence has no required GHL workflow; explicit native workflow still requires its ID');
 }
 if(process.env.CRM_PR17_FOCUS!=='wiring'){
 const [seq]=await q("INSERT INTO follow_up_sequences(name,status,trigger_type,trigger_config,created_by) VALUES('Synthetic readiness population','active','manual','{\"communicationPurpose\":\"transactional\"}',$1) RETURNING id",[h.userId('admin')]);
 const contacts=await q("INSERT INTO contacts(first_name,last_name,phone,record_class) SELECT 'Synthetic',n::text,'+1555'||lpad(n::text,7,'0'),'production' FROM generate_series(1,200) n RETURNING id");
 await q("INSERT INTO sequence_enrollments(sequence_id,contact_id,status,next_action_at) SELECT $1,id,'active',now()-interval '1 hour' FROM contacts WHERE id=ANY($2::int[])",[seq.id,contacts.map(c=>c.id)]);
 const {readSequenceFacts}=await import('../../server/services/communications/sequence-facts');let probes=0,concurrent=0,maxConcurrent=0;const started=performance.now();
 const facts=await readSequenceFacts(h.pool,[seq.id],{probe:async()=>{probes++;concurrent++;maxConcurrent=Math.max(maxConcurrent,concurrent);await new Promise(r=>setTimeout(r,5));concurrent--;return {state:'eligible',reason:'synthetic_read_only'};}});
 assert.ok(probes<=64,'Default readiness must bound expensive per-member preflights');assert.ok(maxConcurrent<=4,'Read policy work must not fan out without a bound');assert.equal(facts.get(seq.id).eligibleNow,null);assert.equal(facts.get(seq.id).readinessPopulation.complete,false);assert.equal(facts.get(seq.id).eligibilityIsSendPermission,false);
 console.log('PASS bounded readiness observations: '+probes+' probes, concurrency '+maxConcurrent+', '+Math.round(performance.now()-started)+'ms; partial census stays unknown and grants no send permission');
 }
 assert.equal(h.externalCalls(),0);
}finally{await h.close();}
