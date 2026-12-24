import assert from "node:assert/strict";
import { parseBBBResults } from "../server/services/sdr/bbb-discovery";
import { parseYPResults } from "../server/services/sdr/yellowpages-discovery";
import { getEntityDetail, searchSunbiz } from "../server/services/sunbiz-scraper";
import { addEmailEngagement } from "../server/services/email-engagement";

// Only synthetic HTML, no remote fetch, script execution, or delivery.
const original = globalThis.fetch;
let fixture = "";
let requests = 0;
globalThis.fetch = async () => { requests++; return new Response(fixture); };
try {
  const bbb = await parseBBBResults('<div class="result-item"><h3><a href="https://www.example.test">Bay &amp; Pine</a></h3><i class="accredited-badge"></i><p class="address">Hudson FL 34667</p></div><a class="next-page"></a>',"shop","Hudson","FL",1);
  assert.equal(bbb.businesses[0]?.businessName,"Bay & Pine");
  assert.equal(bbb.businesses[0]?.zip,"34667");
  assert.ok(bbb.businesses[0].bbbAccredited && bbb.hasNextPage);
  const yp = await parseYPResults('<div class="result"><div class="business-name"><span>Test Workshop</span></div><a class="track-visit-website" href="https://example.test"></a></div>',"shop","Hudson","FL",1);
  assert.equal(yp.businesses[0]?.website,"https://example.test");
  assert.equal(yp.hasNextPage,false);
  fixture = '<table class="search-results"><tr><td><a href="/entry">Bay &amp; Pine</a></td><td>F123</td><td>Active</td><td>01/01/2026</td></tr></table>';
  const [row] = await searchSunbiz("Bay");
  assert.equal(row.entityName,"Bay & Pine");
  assert.equal(row.filingNumber,"F123");
  fixture = '<h1 class="corporationName">Bay &amp; Pine</h1><div>Status: Active</div><script src="https://example.test"></script>';
  const detail = await getEntityDetail(row.detailUrl);
  assert.equal(detail?.entityName,"Bay & Pine");
  assert.equal(detail?.entityStatus,"Active");
  assert.equal(requests,2);
  process.env.EMAIL_ENGAGEMENT_TRACKING_ENABLED = "true";
  process.env.EMAIL_ENGAGEMENT_TRACKING_SECRET = "synthetic-only-test-value".repeat(2);
  delete process.env.EMAIL_OVERRIDE_TO;
  const parts = {html:'<p><a href="https://libertybancard.com/upload-statement?utm_source=email&amp;utm_medium=test">Review</a><a href="https://example.test/">Outside</a></p>'};
  const receipt = {source:"campaign" as const,id:1};
  const tracked = addEmailEngagement(parts,receipt).html;
  assert.equal(tracked.match(/email-engagement\/click\//g)?.length,1);
  assert.equal(tracked.match(/email-engagement\/open\//g)?.length,1);
  assert.match(tracked, /href="https:\/\/example\.test\/"/);
  assert.doesNotMatch(tracked, /<html>|<body>/);
  assert.doesNotMatch(addEmailEngagement(parts,receipt,{trackOpens:false}).html,/email-engagement\/open\//);
  console.log("PASS synthetic directory results, entity details and email links");
} finally { globalThis.fetch = original; }
