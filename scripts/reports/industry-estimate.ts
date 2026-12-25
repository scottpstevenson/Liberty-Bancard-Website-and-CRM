#!/usr/bin/env npx tsx
/** Read-only estimate of industry coverage and AI cost. Prints counts only: no names, no contact details. */
import { estimateIndustryWork } from "../../server/services/industry/industry-estimate";
import { pool } from "../../server/db";
try { console.log(JSON.stringify(await estimateIndustryWork(process.argv[2] || undefined), null, 2)); }
finally { await pool.end(); }
