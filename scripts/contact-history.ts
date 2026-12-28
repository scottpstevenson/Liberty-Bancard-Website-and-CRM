/** Preview by default. --apply advances committed pages only, never a send worker. */
import {lanes,runHistoryTick} from "../server/services/communications/history-worker";
import {pool} from "../server/db";
const args=process.argv.slice(2);
const apply=args.includes("--apply");
const lane=args.find(a=>a.startsWith("--source="))?.slice(9);
const pages=Number(args.find(a=>a.startsWith("--pages="))?.slice(8)??1);
if(new Set(args.map(a=>a.split("=")[0])).size!==args.length || args.some(s=>s!=="--apply"&&!/^--(source|pages)=/.test(s)) ||
   !Number.isSafeInteger(pages)||pages<1||pages>10000||(!apply && pages>1)||
   (lane!==undefined&&!lanes.some(l=>l===lane)))throw Error("Expected [--apply] [--source=gmail|ghl|ghl-address|inbox|monitor|gmail-evidence] [--pages=1..10000]");
let pending=lanes.filter(l=>!lane||l===lane);
try {
  for(let i=0;i<pages&&pending.length;i++){
    const tick=await runHistoryTick(pool,apply,pending);
    console.log(JSON.stringify({apply,page:i+1,...tick}));
    if(tick.failures.length) process.exitCode=1;
    pending=pending.filter(l=>{
      const output=tick.results[l] as any;
      return !tick.failures.includes(l) && (l==="inbox"?output.nextCursor!=null:output.hasMore===true);
    });
  }
  if(apply&&pending.length)console.log(JSON.stringify({remaining:pending}));
}finally{await pool.end();}
