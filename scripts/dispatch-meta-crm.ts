import {pool} from "../server/db";
import {dispatchOne} from "../server/services/meta-crm-feedback";

async function drain() {
  let processed=0;
  while(processed<25 && await dispatchOne(pool)) processed++;
  console.log({processed});
}
drain().catch(()=>{console.error("CRM feedback worker unavailable");process.exitCode=1;}).finally(()=>pool.end());
