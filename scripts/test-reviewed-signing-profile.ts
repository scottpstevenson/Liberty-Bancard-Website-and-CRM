import assert from "node:assert/strict";
import { getBackgroundProfile,isProcessorBoardingWorkerSelected,isLocalOutboxWorkerSelected,getSelectiveGroups,getQueuesForCapabilityGroups } from "../server/services/background-profile";
const original=process.env.BACKGROUND_JOB_PROFILE;
let checks=0;
try {
 for(const profile of [undefined,"off","ghl-sync-only","invalid","selective:website-email"]){
  if(profile===undefined)delete process.env.BACKGROUND_JOB_PROFILE;else process.env.BACKGROUND_JOB_PROFILE=profile;
  assert.equal(isProcessorBoardingWorkerSelected(),false,`${profile}: processor worker stays off`);checks++;
 }
 process.env.BACKGROUND_JOB_PROFILE="selective:processor-boarding";
 assert.equal(getBackgroundProfile(),"selective");checks++;
 assert.equal(isProcessorBoardingWorkerSelected(),true);checks++;
 assert.equal(isLocalOutboxWorkerSelected(),false,"Does not release merchant GHL outbox");checks++;
 assert.deepEqual(getQueuesForCapabilityGroups(getSelectiveGroups()),[],"Does not select unrelated queues");checks++;
 for(const profile of ["core","full","selective:critical-commands"]){
  process.env.BACKGROUND_JOB_PROFILE=profile;
  assert.equal(isProcessorBoardingWorkerSelected(),true,`Existing ${profile} selection preserved`);checks++;
 }
 console.log(`${checks} reviewed signing worker selection checks passed`);
} finally {if(original===undefined)delete process.env.BACKGROUND_JOB_PROFILE;else process.env.BACKGROUND_JOB_PROFILE=original;}
