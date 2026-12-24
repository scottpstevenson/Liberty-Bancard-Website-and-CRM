import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/communications-workspace')).registerCommunicationsWorkspace(app);(await import('../../server/routes/workflows')).registerWorkflowsRoutes(app);},undefined,{backgroundProfile:'off'});
try{
 const q=async(s:string,p:unknown[]=[]) =>(await h.pool.query(s,p)).rows;
 const [seq]=await q("INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('Synthetic guided pair','paused','manual',$1) RETURNING id",[h.userId('admin')]);
 const [campaign]=await q("INSERT INTO campaigns(name,status,created_by) VALUES('Synthetic guided pair','draft',$1) RETURNING id",[h.userId('admin')]);
 const [pkg]=await q("INSERT INTO sfp_campaign_package_versions(package_key,vertical,campaign_id,campaign_name,sequence_id,sequence_name,sequence_family,content_hash,lifecycle_state,actor_id) VALUES('sfp.restaurant.v1','Synthetic',$1,'Synthetic guided pair',$2,'Synthetic guided pair','synthetic','synthetic','draft',$3) RETURNING id",[campaign.id,seq.id,h.userId('admin')]);
 await q("INSERT INTO crm_campaign_future_revisions(actor_id,command_id,payload_hash,parent_version_id,package_version_id,campaign_id,sequence_id) VALUES($1,gen_random_uuid(),'synthetic-read-fixture',$2,$2,$3,$4)",[h.userId('admin'),pkg.id,campaign.id,seq.id]);
 for(let reload=0;reload<2;reload++){const future=await h.request('admin','GET','/api/communications/future-revisions?packageKey=sfp.restaurant.v1');assert.equal(future.status,200,JSON.stringify(future.body));const revision=future.body.items.find((row:any)=>row.campaignId===campaign.id);assert.equal(revision.releaseStatus.state,'Not released');assert.equal(revision.releaseStatus.canSend,false);assert.equal(revision.releaseEligible,false);}
 const path='/api/communications/campaigns/'+campaign.id+'/guidance?sequenceId='+seq.id;
 const response=await fetch(h.base+path,{headers:{Cookie:h.sessions.get('admin')!.cookie}});assert.equal(response.status,200,'Guided pair runtime state must be available through its authorized read route');const result={body:await response.json()};
 assert.equal(result.body.channel,'email');assert.equal(result.body.timezone,'UTC');assert.equal(result.body.canSend,false);assert.equal(result.body.providerEffects,0);assert.equal(result.body.eligibleNow,0);assert.equal(result.body.release.state,'Not released');assert.ok(result.body.stopRules.includes('Reply'));assert.ok(result.body.sender.state);
 assert.equal((await h.request('agent','GET',path)).status,403);
 assert.equal((await h.request('admin','GET','/api/communications/campaigns/'+campaign.id+'/guidance?sequenceId='+(seq.id+9999))).status,404);
 const [workflow]=await q("INSERT INTO workflows(name,trigger_type,actions,enabled,retired_at) VALUES('Synthetic retired workflow','manual','[{\"type\":\"create_task\"}]',false,now()) RETURNING id");
 await q("INSERT INTO workflow_runs(workflow_id,status,log) VALUES($1,'blocked','[{\"step\":1,\"action\":\"send_email\",\"status\":\"unknown_outcome\"}]')",[workflow.id]);
 const workflows=await h.request('admin','GET','/api/workflows');assert.equal(workflows.status,200);const observation=workflows.body.find((w:any)=>w.id===workflow.id).observation;assert.equal(observation.configured,'Retired');assert.equal(observation.runtime,'Stopped');assert.match(observation.blockedSteps[0].fix,/Do not retry/);
 const {releaseObservation}=await import('../../server/services/communications/campaign-guidance');
 const receipt={releaseId:'synthetic',releasedAt:'2026-12-01T00:00:00Z',admissionClosesAt:'2026-12-03T00:00:00Z',journeyExpiresAt:'2026-12-20T00:00:00Z',revokedAt:null};
 const selected=[{release_id:'synthetic',recipients:2}];
 assert.equal(releaseObservation([receipt as any],selected,new Date('2026-12-02')).state,'Released');assert.equal(releaseObservation([receipt as any],selected,new Date('2026-12-04')).state,'Admission closed');assert.equal(releaseObservation([receipt as any],selected,new Date('2026-12-21')).state,'Expired');assert.equal(releaseObservation([{...receipt,revokedAt:'2026-12-02'} as any],selected,new Date('2026-12-02')).state,'Revoked');assert.equal(releaseObservation([],selected).state,'Unverified');assert.equal(releaseObservation([receipt as any],[]).state,'Not released');assert.equal(releaseObservation([receipt as any],selected).canSend,false);
 assert.equal(h.externalCalls(),0);console.log('PASS real HTTP guided pair includes sender, channel, timezone, stops, eligibility and durable release state, never permission; mismatch/agent denied; retired workflow remediation comes from actual stored log');
}finally{await h.close();}
