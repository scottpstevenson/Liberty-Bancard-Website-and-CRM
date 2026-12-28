import type {Pool} from "pg";
import {syncHistoryPage} from "./contact-mail-history";
import {repairGhlInboxEmails} from "./ghl-inbox-repair";
import {runGmailReplyMonitorTick} from "./gmail-reply-monitor";

import {projectMailboxEvidence} from "./gmail-evidence";

export const lanes=["monitor","gmail","ghl","ghl-address","inbox","gmail-evidence"] as const;
type Lane=typeof lanes[number];

// Fail independently. A provider outage must not hold the other reader back.
// The legacy warm-send worker is deliberately never invoked from this queue.
export async function runHistoryTick(pool:Pool,apply=false,selected:readonly Lane[]=lanes){
  const failures:Lane[]=[];
  const results:Partial<Record<Lane,unknown>>={};
  for(const lane of selected){
    try{
      if(lane==="monitor"){
        if(!apply){
          results.monitor=(await pool.query(`SELECT state,last_error,last_success_at FROM gmail_mailbox_reader_state
            WHERE account_email='scott@libertybancard.com'`)).rows[0]??{state:"missing"};
          continue;
        }
        const monitor=await runGmailReplyMonitorTick();
        results.monitor=monitor;
        if(["unavailable","error","closed"].includes(monitor.status))failures.push(lane);
      }else if(lane==="gmail-evidence"){
        results[lane]=await projectMailboxEvidence(pool,apply);
      }else if(lane==="inbox"){
        const inbox=await repairGhlInboxEmails(pool,{apply});
        results.inbox=inbox;
        if(!inbox.configured||inbox.failed) failures.push(lane);
      }else{
        const page=await syncHistoryPage(pool,lane,apply);
        results[lane]=page;
        if(page.failed) failures.push(lane);
      }
    }catch{
      failures.push(lane);
      results[lane]={status:"failed"};
    }
  }
  return {results,failures};
}
