import assert from 'node:assert/strict';
import {workflowRuntime} from '../../server/services/communications/contracts';
const state=workflowRuntime({enabled:false,retired:true,lastRunAt:null,lastSuccessAt:null,lastOutcome:null,credentials:'unobserved',heartbeatAt:null},Date.now(),60000);
assert.equal(state.configured,'Retired');assert.equal(state.runtime,'Stopped');
console.log('PASS retired workflows remain Retired and Stopped without inventing credential/heartbeat health');

const {workflowRecoveryGuidance}=await import('../../shared/workflow-recovery-guidance');
const fixes=workflowRecoveryGuidance([{step:1,action:'send_email',status:'unknown_outcome'},{step:2,action:'ghl_workflow',status:'queued_no_ghl'},{step:3,action:'create_task',status:'blocked'}]);
assert.match(fixes[0].fix,/Do not retry/);assert.match(fixes[1].fix,/GoHighLevel/);assert.match(fixes[2].fix,/assignee/);
assert.equal(workflowRecoveryGuidance([{step:1,action:'send_email',status:'failed'},{step:1,action:'send_email',status:'completed'}]).length,0);
