// Run with the disposable fixture only. Verify queue selection and failure
// isolation with no provider credentials, sends, or live provider requests.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from "../certification-provider-deny";
import {getQueuesForCapabilityGroups,getSelectiveGroups} from "../../server/services/background-profile";
import {lookupManifest,validateManifest} from "../../server/services/logical-job-manifest";
import {QUEUE_NAMES} from "../../server/services/queue-names";

applyCertificationProviderDenyBoundary({fatal:true});
const queue=QUEUE_NAMES.CRM_CONTACT_HISTORY;
const config=readFileSync(".replit","utf8");
const profile=process.env.BACKGROUND_JOB_PROFILE;
try {
  const production=config.split("[userenv.production]")[1].split("\n[")[0].match(/^BACKGROUND_JOB_PROFILE = "([^"]+)"$/m);
  assert(production);
  process.env.BACKGROUND_JOB_PROFILE=production[1];
  assert(getQueuesForCapabilityGroups(getSelectiveGroups()).includes(queue));
  assert.deepEqual([...getQueuesForCapabilityGroups([queue])],[queue]);
  assert(!config.split("[userenv.production]")[0].includes(queue));
  assert.equal(lookupManifest(queue,"tick").length,1);
  assert.equal(validateManifest().errors.length,0);
} finally {
  if(profile==null)delete process.env.BACKGROUND_JOB_PROFILE;
  else process.env.BACKGROUND_JOB_PROFILE=profile;
}
const h=await stage3BHttpFixture(async()=>{},undefined,{backgroundProfile:"off"});
try {
  const {runHistoryTick}=await import("../../server/services/communications/history-worker");
  const snapshots=async()=>(await h.pool.query(`SELECT
    (SELECT count(*) FROM crm_communication_outbox) AS work,
    (SELECT count(*) FROM outbound_send_log) AS deliveries,
    (SELECT count(*) FROM system_settings WHERE key LIKE 'contact-history:v1:%') AS checkpoints,
    (SELECT count(*) FROM contact_provider_projections) AS exports`)).rows;
  const before=await snapshots();
  await h.pool.query("UPDATE crm_communication_accounts SET state='paused' WHERE source IN ('gmail','ghl')");
  const check=await runHistoryTick(h.pool,false,["monitor"]);
  assert.deepEqual(check.failures,[]);
  const blocked=await runHistoryTick(h.pool,true,["gmail","ghl","ghl-address","inbox"]);
  assert.deepEqual(blocked.failures,["gmail","ghl","ghl-address","inbox"]);
  assert.deepEqual(await snapshots(),before);
  assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
  console.log("PASS production-only recurring reader, manifest, fail-closed accounts, no checkpoints, exports or network");
} finally {await h.close();}
