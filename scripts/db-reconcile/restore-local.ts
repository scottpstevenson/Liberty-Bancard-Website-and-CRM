import {execFileSync} from "node:child_process";
import { createLocalRehearsalDatabases, launchLocalPostgres16, restoreVerifiedBackup,
  validateBackupReceipt, withLocalClient } from "../local-rehearsal-core";
import { statfsSync, statSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { resolve } from "node:path";

process.umask(0o077);
const dump=resolve(process.argv[2]);
const socketReceipt=dump+".socket.json";
if (existsSync(socketReceipt) || (statSync(dump).mode&0o077)!==0 || (statSync(resolve(dump,"..")).mode&0o077)!==0)
  throw Error("Private backup directory and unused socket receipt required");
const receipt=await validateBackupReceipt(dump,dump+".json");
const fs=statfsSync(tmpdir());
// macOS can reclaim purgeable storage when writing. Never explicitly remove snapshots.
const available=process.platform==="darwin" ? Number(execFileSync("swift",["-e",
  'import Foundation;let v=try! URL(fileURLWithPath:NSTemporaryDirectory()).resourceValues(forKeys:[.volumeAvailableCapacityForImportantUsageKey]);print(v.volumeAvailableCapacityForImportantUsage ?? 0)'],{encoding:"utf8"})) : fs.bavail*fs.bsize;
if(!Number.isFinite(available) || available < 16*1024**3 || fs.bavail*fs.bsize<10*1024**3) throw Error("Insufficient restore space");
const cluster=await launchLocalPostgres16();
const monitor=setInterval(()=>{
  const free=statfsSync(cluster.root);
  if(free.bavail*free.bsize < 3*1024**3) {
    console.error("Stopping private rehearsal to protect free space");
    cluster.process.kill("SIGINT");
    clearInterval(monitor);
  }
},2000);
try {
  const {restored}=await createLocalRehearsalDatabases(cluster);
  console.log("Restoring verified archive on private socket");
  await restoreVerifiedBackup(restored,dump,receipt,{expectedAttverCount:1138});
  await withLocalClient(restored,async c=>{
    const counts = (await c.query(`SELECT (SELECT count(*) FROM drizzle.__drizzle_migrations)::int AS ledger,
      (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r')::int AS tables,
      (SELECT count(*) FROM public.contact_provider_projections WHERE provider='ghl' AND state IN ('pending','retry'))::int AS backlog`)).rows[0];
    console.log(counts);
    if(counts.ledger!==318 || counts.tables!==587 || counts.backlog!==153071) throw Error("Restored census changed");
  });
  writeFileSync(socketReceipt,JSON.stringify({host:restored.host,port:restored.port,database:restored.database,sha256:receipt.sha256}),{mode:0o600,flag:'wx'});
  console.log("Restore verified, private socket ready");
  const limit=Date.now()+90*60*1000;
  while(cluster.process.exitCode===null && Date.now()<limit && !existsSync(socketReceipt+".done")) await sleep(1000);
} catch (e) {
  const message=String(e);
  writeFileSync(dump+".private-error",message,{mode:0o600});
  console.error("Private restore failed",message.match(/(extension "[a-z0-9_]+" is not available|permission denied|role "[a-z0-9_]+" does not exist|no space left|invalid byte sequence|unrecognized configuration parameter|Restored census changed)/i)?.[0]??"details suppressed");
  process.exitCode=1;
} finally {
  clearInterval(monitor);
  if(existsSync(socketReceipt)) unlinkSync(socketReceipt);
  await cluster.stop();
}
