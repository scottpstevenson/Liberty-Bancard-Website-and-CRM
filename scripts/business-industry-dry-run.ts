#!/usr/bin/env -S node --experimental-strip-types
import { runBusinessIndustryInventory } from "./lib/business-industry-inventory.ts";

if (process.argv.length !== 3 || process.argv[2].startsWith("-")) {
  console.error("Usage: node --experimental-strip-types scripts/business-industry-dry-run.ts LOCAL_INVENTORY.jsonl");
  process.exitCode = 1;
} else {
  try {
    // Emit nothing until both passes and completeness checks succeed. Never print row-level data.
    console.log(JSON.stringify(await runBusinessIndustryInventory(process.argv[2]), null, 2));
  } catch (error) {
    const code = error instanceof Error && /^BUSINESS_INVENTORY_[A-Z_]+$/.test(error.message)
      ? error.message : "BUSINESS_INVENTORY_READ_FAILED";
    console.error(code);
    process.exitCode = 1;
  }
}
