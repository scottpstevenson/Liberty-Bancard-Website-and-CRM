import { pool } from "../server/db";
import { metaBatch } from "../server/services/meta-lead-reconciliation";
import {
  fetchMetaHistory,
  libertyLocation,
} from "../server/services/meta-lead-history";

async function run() {
  const args = process.argv.slice(2);
  if (args.some((flag) => !["--apply", "--local-only", "--link-contacts"].includes(flag)))
    throw Error("Expected --apply, --local-only or --link-contacts");
  const apply = args.includes("--apply"),
    local = args.includes("--local-only");
  const allowLink = args.includes("--link-contacts");
  if (allowLink && (local || !apply))
    throw Error("Linking requires --apply and a verified HighLevel reader");
  if (!local && process.env.GHL_LOCATION_ID !== libertyLocation)
    throw Error("Check Liberty GHL location or specify --local-only");
  console.log(apply ? "Applying local CRM corrections" : "Preview only");
  let cursor: string | null = null;
  do {
    const page = await metaBatch(
      cursor,
      25,
      apply,
      local ? undefined : fetchMetaHistory,
      allowLink,
    );
    for (const result of page.results) {
      console.log(JSON.stringify(result));
      if (
        "error" in result ||
        ("historyIssue" in result && result.historyIssue) ||
        ("ownerUnavailable" in result && result.ownerUnavailable)
      )
        process.exitCode = 2;
    }
    cursor = page.cursor;
  } while (cursor);
}
run()
  .catch(() => {
    console.error(
      "Meta reconciliation stopped. Check database and provider configuration.",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
