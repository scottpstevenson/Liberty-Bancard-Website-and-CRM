import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {publishPlan} from "../../server/publish-plan";

// Replit has its own commits for screenshots. Check the migration inputs themselves
// against the synced main revision instead of requiring identical Git commit IDs.
export function verifyPublishSource() {
  if (!publishPlan.length) return;
  const git = (...args:string[]) => execFileSync("git",args,{stdio:["ignore","pipe","ignore"],maxBuffer:8*1024*1024});
  const main = git("rev-parse","--verify","refs/remotes/origin/main^{commit}").toString().trim();
  git("merge-base","--is-ancestor",main,"HEAD");
  for (const path of [
    "server/production-migrations.json","server/publish-plan.ts","server/publish-migrations.ts",
    "server/database-release.ts","server/database-release.json","server/database-catalog.json",
    "server/database-adoption.json","scripts/db-reconcile/census.json","migrations/meta/_journal.json",
    ...publishPlan.map(step=>"migrations/"+step.tag+".sql"),
  ]) {
    if (!git("show",main+":"+path).equals(readFileSync(path)))
      throw Error("Database release blocked: migration source differs from synced main");
  }
}
