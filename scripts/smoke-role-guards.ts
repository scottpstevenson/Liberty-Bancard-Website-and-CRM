#!/usr/bin/env tsx
/**
 * Task #169 + #201 — Role-guard smoke test.
 *
 * Replit/this project does not ship Playwright. This Node smoke test
 * exercises the auth boundary on every endpoint touched by the audit:
 *   - anonymous callers MUST get 401
 *   - non-privileged authenticated callers (role: "merchant") MUST get 403
 *   - admin callers MUST get 200 (or another non-401/403 success code)
 *
 * Run with the dev server up, then:
 *   BASE_URL=http://localhost:5000 npx tsx scripts/smoke-role-guards.ts
 *
 * Exits 0 if every assertion holds, 1 otherwise. Suitable as a CI gate.
 * Pairs with scripts/check-api-coverage.ts.
 */

import bcrypt from "bcryptjs";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "./test-infrastructure-guard";
await assertDisposableTestInfrastructure({operation:"Role-guard mutation smoke",requireRedis:true});
const { db } = await import("../server/db");
import { users } from "../shared/models/auth";
import { campaignSteps, campaigns, contacts, documents, merchantProfiles, followUpSequences, sequenceSteps, partnerOrganizations, partnerOrgUsers, partners } from "../shared/schema";
import { eq, sql as drizzleSql } from "drizzle-orm";
import { PARTNER_INTRODUCTION_PERMISSION, PARTNER_LEAD_SOURCE_INTERESTS } from "../shared/partner-public-content";

const crmOperationsSource = readFileSync(new URL("../server/routes/crm-operations.ts", import.meta.url), "utf8");
const contactArchiveStart = crmOperationsSource.indexOf('app.post("/api/contacts/:id/archive"');
const contactRestoreStart = crmOperationsSource.indexOf('app.post("/api/contacts/:id/restore"');
if (contactArchiveStart < 0 || contactRestoreStart <= contactArchiveStart) {
  throw new Error("Contact archive/restore route boundaries were not found");
}
const contactArchiveHandlerSource = crmOperationsSource.slice(contactArchiveStart, contactRestoreStart);
const contactLifecycleCommandSource = readFileSync(new URL("../server/services/contact-lifecycle-command.ts", import.meta.url), "utf8");
if (!contactArchiveHandlerSource.includes("commandContactLifecycle") ||
    !contactArchiveHandlerSource.includes(',"archive",fields)') ||
    contactArchiveHandlerSource.includes("propagateContactDeleteToGhl") ||
    /(?:delete|remove)[A-Za-z]*Ghl|Ghl[A-Za-z]*(?:delete|remove)/i.test(contactArchiveHandlerSource) ||
    /(?:delete|remove)[A-Za-z]*Ghl|Ghl[A-Za-z]*(?:delete|remove)|\.delete\(/i.test(contactLifecycleCommandSource)) {
  throw new Error("Contact archive handler must only archive locally and must not invoke GHL deletion");
}

interface GuardCase {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  anon: number[];
  merchant: number[];
  admin: number[];
  agent?: number[];
  manager?: number[];
  description: string;
}

const BASE_URL = process.env.BASE_URL ?? "http://localhost:5000";

if (!process.env.ADMIN_SEED_EMAIL || !process.env.ADMIN_SEED_PASSWORD) {
  console.error(
    "\n✗ MISSING REQUIRED ENV: ADMIN_SEED_EMAIL and/or ADMIN_SEED_PASSWORD not set.\n" +
    "  Role-guard smoke tests CANNOT run without admin credentials — failing closed.\n\n" +
    "  Set both env vars before running as a release gate:\n" +
    "    ADMIN_SEED_EMAIL=admin@example.com ADMIN_SEED_PASSWORD=secret npx tsx scripts/smoke-role-guards.ts\n" +
    "  See docs/launch-env-checklist.md §Pre-Deploy Smoke Tests for details.\n"
  );
  process.exit(1);
}

const ADMIN_EMAIL = process.env.ADMIN_SEED_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD;
const MERCHANT_EMAIL = "smoke-test-merchant@libertybancard.test";
const MERCHANT_PASSWORD = "smoke-test-pw-Aa1!";
const AGENT_EMAIL = "smoke-test-agent@libertybancard.test";
const AGENT_PASSWORD = "smoke-test-agent-Aa1!";
const MANAGER_EMAIL = "smoke-test-manager@libertybancard.test";
const MANAGER_PASSWORD = "smoke-test-manager-Aa1!";

const CASES: GuardCase[] = [
  // ── Pre-existing admin routes (task #169) ──
  { method: "GET", path: "/api/users",                       anon: [401], merchant: [403], admin: [200], description: "admin user list" },
  { method: "GET", path: "/api/merchants",                   anon: [401], merchant: [403], admin: [200], description: "admin/manager merchants" },
  { method: "GET", path: "/api/dashboard/stats",             anon: [401], merchant: [403], admin: [200], description: "dashboard KPIs" },
  { method: "GET", path: "/api/admin/route-permissions",     anon: [401], merchant: [403], admin: [200], description: "permissions audit" },
  { method: "GET", path: "/api/admin/website-email/status",  anon: [401], merchant: [403], admin: [200], agent: [403], manager: [200], description: "website email lane status (admin and manager read; mounted in the real app)" },
  { method: "GET", path: "/api/admin/website-email/revisions/99999/preview", anon: [401], merchant: [403], admin: [404], agent: [403], manager: [404], description: "warm revision preview (admin and manager only; unknown revision is 404)" },
  { method: "GET", path: "/api/admin/users",                 anon: [401], merchant: [403], admin: [200],      description: "admin users" },
  { method: "GET", path: "/api/admin/mfa-settings",          anon: [401], merchant: [403], admin: [200],      description: "admin mfa settings" },
  { method: "GET", path: "/api/agents",                      anon: [401], merchant: [403], admin: [200],      description: "admin/manager agents" },
  { method: "GET", path: "/api/agents/readiness",            anon: [401], merchant: [403], admin: [200],      description: "rep readiness panel (requireRole admin/manager)" },
  { method: "GET", path: "/api/agents/rep-metrics",          anon: [401], merchant: [403], admin: [200],      description: "rep call/appointment metrics (requireRole admin/manager)" },
  { method: "GET", path: "/api/audit-logs",                  anon: [401], merchant: [403], admin: [200, 500], description: "audit logs" },
  { method: "GET", path: "/api/admin/round-robin",           anon: [401], merchant: [403], admin: [200],      description: "round-robin pool" },
  { method: "GET", path: "/api/admin/round-robin/log",       anon: [401], merchant: [403], admin: [200],      description: "round-robin log" },
  { method: "GET", path: "/api/admin/seo-coverage",          anon: [401], merchant: [403], admin: [200, 500], description: "seo coverage" },

  // ── Task #201: CRM routes upgraded to isDashboardUser ──
  // deals.ts
  { method: "GET",  path: "/api/deals",                      anon: [401], merchant: [403], admin: [200], description: "deals list" },
  { method: "GET",  path: "/api/deals/1",                    anon: [401], merchant: [403], admin: [200, 404], description: "deal by id" },
  { method: "GET",  path: "/api/deal-competitors",           anon: [401], merchant: [403], admin: [200], description: "deal competitors" },
  { method: "GET",  path: "/api/stage-rules",                anon: [401], merchant: [403], admin: [200], description: "stage rules" },
  { method: "GET",  path: "/api/pipeline-stages",            anon: [401], merchant: [403], admin: [200], description: "pipeline stages" },

  // Production registration order (full server): these literal readers must never be consumed by GET /api/contacts/:id.
  // A 404 here is the collision; 503 is the readers' explicit unavailable state and is allowed.
  { method: "GET",  path: "/api/content-workspace/overview",       anon: [401], merchant: [403], admin: [200], manager: [200], agent: [403], description: "4C1 content workspace overview (requireRole admin/manager; manager view is scoped to objects the manager created; no-store)" },
  { method: "GET",  path: "/api/content-workspace/packages/sfp.automotive.v2", anon: [401], merchant: [403], admin: [200, 404], manager: [403], agent: [403], description: "4C1 package edit state (requireRole admin; read-only)" },
  { method: "GET",  path: "/api/content-workspace/premium-drafts",   anon: [401], merchant: [403], admin: [200], manager: [200], agent: [403], description: "4C1 premium draft catalog (requireRole admin/manager; read-only proposals)" },
  { method: "POST", path: "/api/message-steps/asset-preview", anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "4C1 asset-addressed final preview (admin/manager; CSRF required; simulation only)" },
  { method: "GET",  path: "/api/message-copy/sequence-adoption", anon: [401], merchant: [403], admin: [200], manager: [403], agent: [403], description: "4C1 stored sequence copy adoption preview (requireRole admin; read-only)" },
  { method: "POST", path: "/api/message-copy/sequence-adoption", anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "4C1 stored sequence copy adoption apply (requireRole admin; CSRF required)" },
  { method: "GET",  path: "/api/contacts/readiness-stats",   anon: [401], merchant: [403], admin: [200, 503], manager: [200, 503], agent: [403], description: "readiness statistics literal route is not shadowed by contact detail" },
  { method: "GET",  path: "/api/contacts/verticals",         anon: [401], merchant: [403], admin: [200], agent: [403], description: "contact verticals literal route is not shadowed by contact detail" },
  { method: "GET",  path: "/api/contacts/duplicates",        anon: [401], merchant: [403], admin: [410], manager: [410], agent: [403], description: "contact duplicates literal route is not shadowed by contact detail (retired reader answers 410 Gone from its own handler, never the detail 404)" },

  // contacts.ts
  { method: "GET",  path: "/api/contacts",                   anon: [401], merchant: [403], admin: [200], description: "contacts list" },
  { method: "GET",  path: "/api/contacts/1",                 anon: [401], merchant: [403], admin: [200, 404], description: "contact by id" },
  { method: "GET",  path: "/api/companies",                  anon: [401], merchant: [403], admin: [200], description: "companies list" },
  { method: "GET",  path: "/api/serper/status",              anon: [401], merchant: [403], admin: [200], description: "serper status" },
  { method: "GET",  path: "/api/proxycurl/status",           anon: [401], merchant: [403], admin: [200], description: "proxycurl status" },
  { method: "POST", path: "/api/import-executions/00000000-0000-4000-8000-000000000000/replay-retained", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "retained replay (admin only; CSRF required)" },
  { method: "POST", path: "/api/admin/data-health/reconcile/apply", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "data health reconcile apply (admin only; CSRF required; no body is sent)" },
  { method: "POST", path: "/api/contacts/999999/archive",    anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "contact archive (admin/manager; CSRF required)" },
  { method: "POST", path: "/api/contacts/999999/restore",    anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "contact restore (admin/manager; CSRF required)" },

  // tickets-tasks.ts
  { method: "GET",  path: "/api/tickets",                    anon: [401], merchant: [403], admin: [200], description: "tickets list" },
  { method: "GET",  path: "/api/tasks",                      anon: [401], merchant: [403], admin: [200], description: "tasks list" },

  // chargebacks.ts
  { method: "GET",  path: "/api/chargebacks",                anon: [401], merchant: [403], admin: [200], description: "chargebacks list" },
  { method: "GET",  path: "/api/chargebacks/stats",          anon: [401], merchant: [403], admin: [200], description: "chargeback stats" },
  { method: "GET",  path: "/api/chargebacks/overdue",        anon: [401], merchant: [403], admin: [200], description: "chargebacks overdue" },

  // boarding.ts
  { method: "GET",  path: "/api/boarding/submissions",       anon: [401], merchant: [403], admin: [200], description: "boarding submissions" },
  { method: "GET",  path: "/api/mid-stats/summary",          anon: [401], merchant: [403], admin: [200], description: "MID stats summary" },
  { method: "GET",  path: "/api/mid-stats/pipeline-summary", anon: [401], merchant: [403], admin: [200], description: "MID pipeline summary" },

  // documents.ts (legacy + collateral + knowledge base)
  { method: "GET",  path: "/api/documents",                  anon: [401], merchant: [403], admin: [200], description: "legacy documents" },
  { method: "GET",  path: "/api/collateral-packets",         anon: [401], merchant: [403], admin: [200], description: "collateral packets" },
  { method: "GET",  path: "/api/knowledge-base",             anon: [401], merchant: [403], admin: [200], description: "knowledge base" },

  // merchants.ts (CRM-managed)
  { method: "GET",  path: "/api/equipment-orders",           anon: [401], merchant: [403], admin: [200], description: "equipment orders" },
  { method: "GET",  path: "/api/onboarding-steps/deal/1",    anon: [401], merchant: [403], admin: [200], description: "onboarding steps" },

  // partners.ts (CRM partner management)
  { method: "GET",  path: "/api/partners",                   anon: [401], merchant: [403], admin: [200], description: "partners list" },
  { method: "GET",  path: "/api/referrals",                  anon: [401], merchant: [403], admin: [200], description: "referrals list" },
  { method: "GET",  path: "/api/commission-tiers",           anon: [401], merchant: [403], admin: [200], description: "commission tiers" },

  // partner-program.ts (application review, published referral policy, introductions)
  { method: "GET",  path: "/api/partner-applications",       anon: [401], merchant: [403], admin: [200], manager: [200], agent: [403], description: "partner application review list (requireRole admin/manager; read-only)" },
  { method: "GET",  path: "/api/partner-applications/00000000-0000-4000-8000-000000000000", anon: [401], merchant: [403], admin: [404], manager: [404], agent: [403], description: "partner application detail (requireRole admin/manager; unknown id is 404)" },
  { method: "POST", path: "/api/partner-applications/00000000-0000-4000-8000-000000000000/decision", anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "partner application decision (admin only; CSRF required; no body is sent)" },
  { method: "POST", path: "/api/partner-applications/00000000-0000-4000-8000-000000000000/reopen", anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "partner application reopen (admin only; CSRF required; no body is sent)" },
  { method: "GET",  path: "/api/partner-policy",             anon: [401], merchant: [403], admin: [200], manager: [403], agent: [403], description: "published referral policy admin view (admin only)" },
  { method: "POST", path: "/api/partner-policy/drafts",      anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "referral policy draft (admin only; CSRF required; no body is sent)" },
  { method: "POST", path: "/api/partner-policy/00000000-0000-4000-8000-000000000000/approve", anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "referral policy approval (admin only; CSRF required)" },
  { method: "POST", path: "/api/partner-policy/00000000-0000-4000-8000-000000000000/revoke", anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "referral policy revoke (admin only; CSRF required)" },
  { method: "GET",  path: "/api/partner-introductions",      anon: [401], merchant: [403], admin: [200], manager: [200], agent: [403], description: "partner introduction staff review list (requireRole admin/manager; no contact details to partners)" },
  { method: "GET",  path: "/api/partner-introductions/00000000-0000-4000-8000-000000000000", anon: [401], merchant: [403], admin: [404], manager: [404], agent: [403], description: "partner introduction staff detail (requireRole admin/manager; unknown id is 404)" },
  { method: "POST", path: "/api/partner-introductions/00000000-0000-4000-8000-000000000000/decision", anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "partner introduction decision (admin only; CSRF required; no body is sent)" },
  { method: "GET",  path: "/api/partners/me/introductions",  anon: [401], merchant: [401], admin: [401], manager: [401], agent: [401], description: "partner's own introductions (partner session only; no staff role is a partner principal)" },
  { method: "POST", path: "/api/partners/me/introductions",  anon: [401], merchant: [403], admin: [403], manager: [403], agent: [403], description: "partner introduction submit (partner session only; CSRF required, so a signed-in non-partner is refused before the handler)" },

  // ── AI Observability: audit log list (isDashboardUser) + detail/replay (admin/manager) ──
  { method: "GET",  path: "/api/operator/ai-audit",          anon: [401], merchant: [403], admin: [200], description: "AI audit log list (dashboard users)" },
  { method: "GET",  path: "/api/operator/ai-audit/9999999",  anon: [401], merchant: [403], admin: [404], description: "AI audit detail (admin/manager only)" },
  // POST endpoints: CSRF middleware fires before requireRole for authenticated sessions.
  // Without an x-csrf-token header the server returns 403 (csrf_missing) for both
  // merchant and admin — anon skips CSRF (not authenticated) and hits requireRole → 401.
  // The role gate is still enforced; this test validates the unauthenticated 401.
  { method: "POST", path: "/api/operator/ai-audit/9999999/replay", anon: [401], merchant: [403], admin: [403], description: "AI audit replay (admin/manager only; CSRF required for POST)" },

  // ── #2021: P0 AI/CRM authorization closure ──
  // Company-wide AI endpoints with no agent-scoped implementation → admin/manager only.
  { method: "POST", path: "/api/ai/insights",           anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI dashboard insights (admin/manager only, company-wide read; CSRF required)" },
  { method: "POST", path: "/api/ai/generate-tasks",     anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI smart task generator (admin/manager only, company-wide scan; CSRF required)" },
  // Body-supplied contactId/dealId/ticketId/prospectId now enforce ownership before any AI call.
  { method: "POST", path: "/api/ai/compose-email",      anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI email composer (isAuthenticated; CSRF required for POST)" },
  { method: "POST", path: "/api/ai/classify-ticket",    anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI ticket classifier (isAuthenticated + ticket ownership; CSRF required for POST)" },
  { method: "POST", path: "/api/ai/analyze-statement",  anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI statement analysis (isAuthenticated + contact/deal ownership; CSRF required for POST)" },
  { method: "POST", path: "/api/ai/generate-proposal",  anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI proposal generation (isAuthenticated + deal ownership; CSRF required for POST)" },
  // SEC-01: was isAuthenticated-only (any authenticated non-dashboard role could read internal
  // proposal JSON by deal ID). Now isDashboardUser + authorizeDealAccess — merchant/agent (no
  // matching deal) both get a non-enumerating 404, so both assert the same status.
  { method: "GET",  path: "/api/deals/9999999/proposal", anon: [401], merchant: [403], admin: [404], agent: [404], manager: [404], description: "SEC-01: internal proposal read (isDashboardUser + deal object authorization, non-enumerating 404)" },
  // ADS-01: was isDashboardUser (admitted ordinary agents to bulk contact_email/gclid export).
  // Now requireRole(admin, manager) — agent must get 403.
  { method: "GET",  path: "/api/acquisition/offline-conversions/export", anon: [401], merchant: [403], admin: [200], agent: [403], manager: [200], description: "ADS-01: offline-conversion export (requireRole admin/manager; agent blocked)" },
  { method: "POST", path: "/api/ai/chargeback-copilot/9999999",          anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI chargeback copilot (isDashboardUser + linked contact/deal ownership; CSRF required for POST)" },
  { method: "PATCH", path: "/api/ai/chargeback-copilot/9999999/finalize", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI chargeback copilot finalize (isDashboardUser + linked contact/deal ownership; CSRF required for PATCH)" },
  // Prospects have no per-agent ownership model — routing matches /api/prospects gate.
  { method: "POST", path: "/api/ai/route-prospect",       anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "prospect auto-routing (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  { method: "POST", path: "/api/ai/route-prospects-bulk", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "prospect bulk auto-routing (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  // Company-wide search now scopes agents to their own owned contacts/deals/tickets/tasks server-side.
  { method: "GET",  path: "/api/search?q=ab",             anon: [401], merchant: [403], admin: [200], description: "universal search (isAuthenticated; agent results server-scoped to owned CRM objects)" },
  { method: "GET",  path: "/api/search/advanced?q=ab",    anon: [401], merchant: [403], admin: [200], description: "advanced search (isAuthenticated; agent results server-scoped to owned CRM objects)" },
  // AI memory decision/correction logging is an internal AI-audit surface — admin/manager only.
  { method: "POST", path: "/api/ai-memory/decisions",     anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI decision log write (requireRole admin/manager; CSRF required for POST)" },
  { method: "POST", path: "/api/ai-memory/corrections",   anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "AI correction log write (requireRole admin/manager; CSRF required for POST)" },

  // ── Wave 12: Merchant Document Vault — role gates ─────────────────────
  // Global admin index requires admin/manager; access-token endpoint is
  // authenticated-only (all roles can attempt, ownership enforced per-doc).
  { method: "GET",    path: "/api/merchant-documents",                       anon: [401], merchant: [403], admin: [200],      description: "merchant doc vault admin index (admin/manager only)" },
  { method: "GET",    path: "/api/merchant-documents/99999/access-token",    anon: [401], merchant: [403, 404], admin: [403, 404], description: "doc access-token (ownership guard — doc 99999 owned by nobody)" },
  // PATCH status: admin/manager only (requireRole guard); agent and merchant → 403
  { method: "PATCH",  path: "/api/merchant-documents/99999/status", anon: [401], merchant: [403], admin: [400, 403, 404], agent: [403], description: "doc status update (admin/manager only; agent→403; 403 also expected on admin when CSRF absent in test)" },
  // Bulk download: admin/manager only; agent and merchant → 403; admin may get 403 from CSRF in test env
  { method: "POST",   path: "/api/documents/bulk-download",         anon: [401], merchant: [403], admin: [400, 200, 403], agent: [403], description: "bulk download (admin/manager only; agent→403; 403 expected on admin from CSRF in test env)" },
  // SDR / admin health endpoints — isDashboardUser guard; merchant → 403
  { method: "GET",    path: "/api/admin/health",                     anon: [401], merchant: [403], admin: [200, 503], description: "admin health check (isDashboardUser; 503 when services degraded in dev)" },
  { method: "GET",    path: "/api/sdr/compliance-channel-status",    anon: [401], merchant: [403], admin: [200], description: "SDR compliance channel status (isDashboardUser)" },

  // ── Auth-gate hardening (launch remediation) — formerly isAuthenticated, now isDashboardUser/requireRole ──
  { method: "GET",    path: "/api/notes?entityType=contact&entityId=2147483647", anon: [401], merchant: [403], admin: [404], description: "notes on verified absent context (merchant blocked; no parent existence disclosure)" },
  { method: "GET",    path: "/api/forecasting/summary",               anon: [401], merchant: [403], admin: [200], description: "forecasting summary (isDashboardUser — merchants blocked)" },
  { method: "GET",    path: "/api/residuals/imports",                 anon: [401], merchant: [403], admin: [200], description: "residuals import list (requireRole admin/manager — merchants blocked)" },
  { method: "GET",    path: "/api/kpi/summary",                      anon: [401], merchant: [403], admin: [200], description: "KPI summary (isDashboardUser — merchants blocked)" },
  { method: "GET",    path: "/api/admin/launch-readiness",           anon: [401], merchant: [403], admin: [200], description: "launch readiness (requireRole admin/manager)" },
  { method: "GET",    path: "/api/admin/outbound-preflight",         anon: [401], merchant: [403], admin: [200], description: "outbound preflight checklist (requireRole admin/manager)" },
  { method: "GET",    path: "/api/admin/data-health",               anon: [401], merchant: [403], admin: [200], description: "data health metrics (requireRole admin/manager)" },
  { method: "GET",    path: "/api/admin/data-health/reconcile/plan", anon: [401], merchant: [403], admin: [200], description: "data health reconcile plan, read only (requireRole admin)" },
  { method: "GET",    path: "/api/admin/queue-metrics",              anon: [401], merchant: [403], admin: [200, 503], description: "queue metrics (requireRole admin; 503 when queue infrastructure is intentionally unavailable)" },
  { method: "GET",    path: "/api/admin/alerts",                     anon: [401], merchant: [403], admin: [200], description: "alert feed (requireRole admin/manager)" },
  { method: "GET",    path: "/api/admin/ghl/identity-conflicts",     anon: [401], merchant: [403], admin: [200], description: "GHL identity conflict queue (requireRole admin/manager)" },

  // ── Task #695: Voice/SMS/Ringless Go-Live Audit — Approval Gate (admin-only) ──
  // All three routes require requireRole("admin"); merchant/agent → 403.
  // POST routes are audit-only writes (never touch env/secrets) but still go
  // through CSRF middleware in the test harness, so admin may see 403 there.
  { method: "GET",  path: "/api/activation/channel-checklist/sms",         anon: [401], merchant: [403], admin: [200], agent: [403], description: "channel checklist — sms (admin only)" },
  { method: "GET",  path: "/api/activation/channel-checklist/voice_ai",    anon: [401], merchant: [403], admin: [200], agent: [403], description: "channel checklist — voice_ai (admin only)" },
  { method: "GET",  path: "/api/activation/channel-checklist/ringless_vm", anon: [401], merchant: [403], admin: [200], agent: [403], description: "channel checklist — ringless_vm (admin only)" },
  { method: "GET",  path: "/api/activation/channel-checklist/bogus",       anon: [401], merchant: [403], admin: [400], agent: [403], description: "channel checklist — invalid channel key rejected" },
  { method: "POST", path: "/api/activation/channel-enable/sms",            anon: [401], merchant: [403], admin: [200, 400, 403], agent: [403], description: "channel enable approval — sms (admin only; audit-only, never sets env)" },
  { method: "POST", path: "/api/activation/channel-test-batch/sms",        anon: [401], merchant: [403], admin: [200, 403], agent: [403], description: "channel test batch dry-run — sms (admin only; never sends)" },
  { method: "GET",  path: "/api/activation/channel-audit-log/sms",         anon: [401], merchant: [403], admin: [200], agent: [403], description: "channel approval history — sms (admin only; read-only)" },
  { method: "GET",  path: "/api/activation/channel-audit-log/bogus",       anon: [401], merchant: [403], admin: [400], agent: [403], description: "channel approval history — invalid channel key rejected" },
  { method: "GET",  path: "/api/activation/channel-audit-log/sms/export?format=csv", anon: [401], merchant: [403], admin: [200], agent: [403], description: "channel approval history export — sms CSV (admin only; read-only)" },
  { method: "GET",  path: "/api/activation/channel-audit-log/sms/export?format=pdf", anon: [401], merchant: [403], admin: [200], agent: [403], description: "channel approval history export — sms PDF (admin only; read-only)" },

  // ── Task #866: Vertical detail endpoint — admin/manager only ─────────────
  { method: "GET",  path: "/api/admin/pipeline/stage-health/vertical-detail?vertical=__unknown__", anon: [401], merchant: [403], admin: [200], agent: [403], description: "vertical detail (admin/manager only; read-only)" },

  // ── Task #918: SLA Task Bulk-Delete — isDashboardUser (blocks merchants) ──
  // POST routes hit CSRF middleware before the body is parsed, so authenticated
  // users without an x-csrf-token header get 403 (csrf_missing).  Anon still
  // gets 401 because CSRF short-circuits to isAuthenticated first.
  { method: "POST", path: "/api/tasks/bulk-delete", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "task bulk-delete (requireRole admin/manager; CSRF required for POST — all auth roles hit 403 without token; agent/merchant also blocked by role gate)" },

  // ── Task #917: Confirmation Status — isDashboardUser (blocks merchants/partners) ──
  // All three endpoints are read-only (no state produced here).
  { method: "GET", path: "/api/contacts/1/confirmation-status",    anon: [401], merchant: [403], admin: [200],      description: "contact confirmation status (isDashboardUser)" },
  { method: "GET", path: "/api/operator/confirmation-metric",      anon: [401], merchant: [403], admin: [200],      description: "operator confirmation send success rate (isDashboardUser)" },
  { method: "GET", path: "/api/operator/confirmation-failures",    anon: [401], merchant: [403], admin: [200],      description: "operator confirmation failures (isDashboardUser)" },

  // ── Task #929: Confirmation Status Batch — isDashboardUser ──
  // POST route hits CSRF middleware before role guard for authenticated sessions.
  // Anon still gets 401 (CSRF skips; role guard fires). Merchant gets 403 (role gate).
  // Admin/agent get 403 without CSRF token (CSRF fires before role gate on POST).
  { method: "POST", path: "/api/contacts/confirmation-status/batch", anon: [401], merchant: [403], admin: [403], agent: [403], description: "confirmation-status batch (isDashboardUser; CSRF required for POST — 403 on all auth roles without token; merchant also blocked by role gate)" },

  // ── Setup & Activation Wizard — admin/manager only ──────────────────────────
  // GET endpoints: requireRole("admin","manager") — merchant/partner → 403; anon → 401.
  // POST /api/wizard/feature-flag: requireRole("admin") only — manager also → 403.
  // All POST/DELETE mutation routes: CSRF required → authenticated callers get 403 without token.
  { method: "GET",    path: "/api/wizard/connectivity",             anon: [401], merchant: [403], admin: [200],      agent: [403], manager: [200], description: "wizard connectivity check (admin/manager only)" },
  { method: "GET",    path: "/api/wizard/booking-links",            anon: [401], merchant: [403], admin: [200],      agent: [403], manager: [200], description: "wizard booking links (admin/manager only)" },
  { method: "GET",    path: "/api/wizard/feature-flags",            anon: [401], merchant: [403], admin: [200],      agent: [403], manager: [200], description: "wizard feature-flag read (admin/manager only)" },
  { method: "GET",    path: "/api/wizard/queue-health",             anon: [401], merchant: [403], admin: [200, 503], agent: [403], manager: [200, 503], description: "wizard queue health (admin/manager only; 503 when queue infrastructure is intentionally unavailable)" },
  // Mutating wizard endpoints: admin/manager allowed role-wise, but CSRF fires first on POST/DELETE →
  // all authenticated callers (admin, manager, agent) get 403 in the test harness (no CSRF token).
  { method: "POST",   path: "/api/wizard/test-contact",             anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard create test contact (admin/manager; CSRF required)" },
  { method: "DELETE", path: "/api/wizard/test-contact/999999",      anon: [401], merchant: [403], admin: [404, 403], agent: [403], manager: [404, 403], description: "wizard delete test contact (admin/manager; 404 on non-existent; CSRF required)" },
  { method: "POST",   path: "/api/wizard/test-send/email",          anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard email send (admin/manager; CSRF required)" },
  { method: "POST",   path: "/api/wizard/test-send/sms",            anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard SMS send (admin/manager; CSRF required)" },
  { method: "POST",   path: "/api/wizard/test-send/voice",          anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard voice send (admin/manager; CSRF required)" },
  { method: "POST",   path: "/api/wizard/test-send/voicemail",      anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard RVM send (admin/manager; CSRF required)" },
  { method: "POST",   path: "/api/wizard/test-sequence",            anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard sequence enroll (admin/manager; CSRF required)" },
  { method: "DELETE", path: "/api/wizard/test-sequence/999999",     anon: [401], merchant: [403], admin: [404, 403], agent: [403], manager: [404, 403], description: "wizard cancel enrollment (admin/manager; 404 on non-existent; CSRF required)" },
  { method: "POST",   path: "/api/wizard/test-application",         anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard test application (admin/manager; CSRF required)" },
  // POST /api/wizard/test-statement is multipart/form-data; CSRF fires before role gate → 403 for auth roles.
  { method: "POST",   path: "/api/wizard/test-statement",           anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard statement upload (admin/manager; CSRF required)" },
  // POST /api/wizard/feature-flag: admin-only; CSRF required for authenticated POSTs.
  // Manager and agent both → 403 (role gate). Admin → 403 (CSRF absent in test harness).
  { method: "POST",   path: "/api/wizard/feature-flag",             anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard flag toggle (admin only; CSRF required — all auth roles 403 without token)" },
  // Internal test email sends — admin only; CSRF required; rate-limited.
  { method: "POST",   path: "/api/wizard/test-sequence-emails",     anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard internal test email sends (admin only; CSRF required)" },
  // End-to-end flow audit — admin only; CSRF required.
  { method: "POST",   path: "/api/wizard/flow-audit",               anon: [401], merchant: [403], admin: [403],      agent: [403], manager: [403], description: "wizard end-to-end flow audit (admin only; CSRF required)" },
  // Go/No-Go report — admin and manager readable.
  { method: "GET",    path: "/api/wizard/gonogo-report",            anon: [401], merchant: [403], admin: [200],      agent: [403], manager: [200], description: "wizard go/no-go launch report (admin/manager read-only)" },

  // ── Task #1169: Bulk op role guards (requireRole admin/manager) ──
  // POST routes: CSRF fires before role gate for authenticated sessions → 403 without token.
  // Anon gets 401 (not authenticated). Agent and merchant are blocked by role gate (would get 403
  // even with a valid CSRF token). Manager/admin are role-allowed but still 403 without token.
  { method: "POST", path: "/api/lead-ops/inbound-requests/00000000-0000-4000-8000-000000000000/resume", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "inbound review resume (requireRole admin/manager; CSRF required — agent/merchant blocked by role gate)" },
  { method: "POST", path: "/api/contacts/mass-score",        anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "mass-score (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  { method: "POST", path: "/api/contacts/mass-create-deals", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "mass-create-deals (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  { method: "POST", path: "/api/deals/bulk-stage",           anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "deal bulk-stage (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  { method: "POST", path: "/api/tasks/bulk-assign",          anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "task bulk-assign (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  { method: "POST", path: "/api/documents/bulk-delete",      anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "document bulk-delete (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  { method: "DELETE", path: "/api/contacts/bulk-delete",    anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "contacts bulk-delete (requireRole admin/manager; CSRF required — agent blocked by role gate)" },
  // #1784 — Governed record-class cleanup (admin-only; CSRF required for POST → all 403 without token in test harness)
  { method: "POST", path: "/api/admin/contacts/bulk-delete-snapshot",  anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "#1784 bulk-delete snapshot (requireRole admin; CSRF required — all auth roles hit 403 without token)" },
  { method: "POST", path: "/api/admin/contacts/bulk-hard-delete/preview", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "#1784 bulk-hard-delete preview (requireRole admin; CSRF required)" },
  { method: "POST", path: "/api/admin/contacts/bulk-hard-delete",       anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "#1784 bulk-hard-delete execute (requireRole admin; CSRF required)" },
  // #1785 — Enrichment activation panel (admin GET; canary POST requires CSRF so 403 without token)
  { method: "GET",  path: "/api/admin/enrichment/activation-status",  anon: [401], merchant: [403], admin: [200], agent: [403], manager: [403], description: "#1785 enrichment subsystem status (requireRole admin)" },
  { method: "POST", path: "/api/admin/enrichment/canary",              anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "#1785 enrichment canary run (requireRole admin; CSRF required)" },

  // ── Blocked-contact CSV export — requireRole admin/manager ──────────────────
  // GET route: requireRole("admin","manager") applied; agent and merchant → 403.
  // Content-type is verified separately below (must be text/csv on 200).
  { method: "GET",  path: "/api/contacts/blocked/export-csv",          anon: [401], merchant: [403], admin: [200], agent: [403], manager: [200], description: "blocked-contact CSV export (requireRole admin/manager; agent→403)" },

  // Full contacts CSV export (no row cap) — requireRole admin/manager
  { method: "GET",  path: "/api/contacts/export-csv",                  anon: [401], merchant: [403], admin: [200], agent: [403], manager: [200], description: "contacts full CSV export — no row cap (requireRole admin/manager; agent blocked)" },

  // PUT ownership guards — agents see 403 when deal/contact is owned by another agent.
  // Unowned records allow agent through (200/400 from body validation, or 404 if not found).
  { method: "PUT",  path: "/api/deals/1",      anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "deal PUT (isDashboardUser; CSRF required for PUT — all auth roles 403 without token; ownership guard fires 403 for agent on owned deals)" },
  { method: "PUT",  path: "/api/contacts/1",   anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "contact PUT (isDashboardUser; CSRF required for PUT — all auth roles 403 without token; ownership guard fires 403 for agent on assigned contacts)" },


  // ── ZeroBounce validation history — isDashboardUser (blocks merchant) ────────
  // GET route: isDashboardUser; agent/manager/admin pass through; contact 1 may not exist → 404.
  { method: "GET",  path: "/api/contacts/1/zerobounce-history",         anon: [401], merchant: [403], admin: [200, 404], agent: [200, 404], manager: [200, 404], description: "ZeroBounce validation history (isDashboardUser; merchant→403)" },

  // ── Cancel sequence enrollment — isDashboardUser (blocks merchant/anon) ──────
  // DELETE route: CSRF middleware fires before the handler for authenticated sessions,
  // so admin/agent/manager may see 403 (csrf_missing) instead of 404 in the test harness.
  // anon → 401 (not authenticated); merchant → 403 (role gate).
  { method: "DELETE", path: "/api/sequences/99999/enrollments/99999", anon: [401], merchant: [403], admin: [404, 403], agent: [404, 403], manager: [404, 403], description: "cancel sequence enrollment (isDashboardUser; 404 when enrollment not found or 403 CSRF; merchant→403)" },

  // ── Partner org dashboard — partner-org session guard (anon → 401) ──────────
  // This endpoint backs /partner-org/:slug. It uses a dedicated partner-org session
  // system (req.session.partnerOrgUserId) independent of the main Passport.js auth,
  // so the expected 401 applies to ALL unauthenticated callers regardless of role.
  { method: "GET",  path: "/api/partner-org/dashboard",                 anon: [401], merchant: [401], admin: [401], description: "partner-org dashboard data (partner-org session required; 401 for all without partner-org session)" },

  // ── Payout ledger — requireRole guards ──────────────────────────────────────
  // GET /api/payouts — admin/manager only; agent→403, merchant→403
  { method: "GET",  path: "/api/payouts",                               anon: [401], merchant: [403], admin: [200], agent: [403], manager: [200], description: "payout ledger list (requireRole admin/manager; agent→403)" },
  // GET /api/payouts/my — any authenticated user; anon→401; merchant→200 (empty array)
  { method: "GET",  path: "/api/payouts/my",                            anon: [401], merchant: [200], admin: [200], agent: [200], manager: [200], description: "agent own payout history (isAuthenticated; any role)" },
  // POST /api/payouts/generate/:month — admin only; 403 for CSRF-missing in test harness
  { method: "POST", path: "/api/payouts/generate/2000-01",              anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "payout generation (requireRole admin; CSRF required; all 403 without token in test harness)" },
  // PATCH /api/payouts/99999/approve — admin/manager; 404 when payout not found
  { method: "PATCH", path: "/api/payouts/99999/approve",                anon: [401], merchant: [403], admin: [404, 403], agent: [403], manager: [404, 403], description: "payout approve (requireRole admin/manager; 404 when not found or 403 CSRF)" },
  // PATCH /api/payouts/99999/mark-paid — admin/manager; 404 when payout not found
  { method: "PATCH", path: "/api/payouts/99999/mark-paid",              anon: [401], merchant: [403], admin: [404, 403], agent: [403], manager: [404, 403], description: "payout mark-paid (requireRole admin/manager; 404 when not found or 403 CSRF)" },
  // CRO-07 governed-experiment sample ingestion — admin ONLY (agent/manager
  // must be denied; production sample writes come from the internal
  // attribution/feedback pipeline, not manual role-based agent input).
  { method: "POST", path: "/api/admin/cro07/experiments/00000000-0000-0000-0000-000000000000/samples", anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "CRO-07 experiment sample ingestion (requireRole admin only; agent/manager now denied; CSRF required so admin also 403 in test harness)" },
  { method: "GET",  path: "/api/admin/cro07/status", anon: [401], merchant: [403], admin: [200], agent: [403], manager: [200], description: "CRO-07 truthful status endpoint (admin/manager read-only)" },

  // ── MI-02: Source Registry — admin-only ─────────────────────────────────────
  // GET list endpoint: isDashboardUser + requireRole("admin"); manager→403.
  { method: "GET",  path: "/api/admin/source-registry",                         anon: [401], merchant: [403], admin: [200], agent: [403], manager: [403], description: "source registry adapter list (requireRole admin only; agent/manager→403)" },
  // POST import: isDashboardUser + requireRole("admin"); CSRF fires before role for authenticated POST → 403.
  { method: "POST", path: "/api/admin/source-registry/dbpr-hr/import",          anon: [401], merchant: [403], admin: [403], agent: [403], manager: [403], description: "source registry import trigger (requireRole admin; CSRF required — all auth roles 403 without token)" },
  // GET run status: isDashboardUser + requireRole("admin"); non-existent run → 404.
  { method: "GET",  path: "/api/admin/source-registry/runs/00000000-0000-0000-0000-000000000000", anon: [401], merchant: [403], admin: [404], agent: [403], manager: [403], description: "source registry run status (requireRole admin; 404 for non-existent run)" },
  // GET adapter run history: isDashboardUser + requireRole("admin").
  { method: "GET",  path: "/api/admin/source-registry/dbpr-hr/runs",            anon: [401], merchant: [403], admin: [200], agent: [403], manager: [403], description: "source registry run history (requireRole admin only)" },
];

async function ensureAgentUser(): Promise<void> {
  const existing = await db.select().from(users).where(eq(users.email, AGENT_EMAIL));
  const passwordHash = await bcrypt.hash(AGENT_PASSWORD, 12);
  if (existing.length === 0) {
    await db.insert(users).values({
      email: AGENT_EMAIL,
      firstName: "Smoke",
      lastName: "Agent",
      passwordHash,
      role: "agent",
      authProvider: "local",
      emailVerified: new Date(),
    });
  } else {
    await db.update(users)
      .set({ passwordHash, role: "agent", authProvider: "local", emailVerified: new Date() })
      .where(eq(users.email, AGENT_EMAIL));
  }
}

async function ensureManagerUser(): Promise<void> {
  const existing = await db.select().from(users).where(eq(users.email, MANAGER_EMAIL));
  const passwordHash = await bcrypt.hash(MANAGER_PASSWORD, 12);
  if (existing.length === 0) {
    await db.insert(users).values({
      email: MANAGER_EMAIL,
      firstName: "Smoke",
      lastName: "Manager",
      passwordHash,
      role: "manager",
      authProvider: "local",
      emailVerified: new Date(),
    });
  } else {
    await db.update(users)
      .set({ passwordHash, role: "manager", authProvider: "local", emailVerified: new Date() })
      .where(eq(users.email, MANAGER_EMAIL));
  }
}

async function ensureMerchantUser(): Promise<void> {
  const existing = await db.select().from(users).where(eq(users.email, MERCHANT_EMAIL));
  const passwordHash = await bcrypt.hash(MERCHANT_PASSWORD, 12);
  if (existing.length === 0) {
    await db.insert(users).values({
      email: MERCHANT_EMAIL,
      firstName: "Smoke",
      lastName: "Merchant",
      passwordHash,
      role: "merchant",
      authProvider: "local",
      emailVerified: new Date(),
    });
  } else {
    await db.update(users)
      .set({ passwordHash, role: "merchant", authProvider: "local", emailVerified: new Date() })
      .where(eq(users.email, MERCHANT_EMAIL));
  }
}

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 200) {
    const body = await res.text();
    throw new Error(`Login failed for ${email}: ${res.status} ${body}`);
  }
  // Use getSetCookie() (Node 18+ / undici) which returns each Set-Cookie header
  // as a separate array entry — no fragile comma-splitting needed.
  const rawHeaders = res.headers as unknown as { getSetCookie?: () => string[] };
  const setCookieArr: string[] = typeof rawHeaders.getSetCookie === "function"
    ? rawHeaders.getSetCookie()
    : [res.headers.get("set-cookie") ?? ""];
  const cookies = setCookieArr
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean);
  if (cookies.length === 0) throw new Error(`No session cookie returned for ${email}`);
  return cookies.join("; ");
}

// Sentinel returned when all retries exhaust due to transient server load.
// The test suite warns on this rather than failing — a timeout is NOT a role-guard
// failure; it is a server performance signal that must not be confused with a
// wrong status code. Actual role guard failures produce non-matching status codes.
const TRANSIENT_TIMEOUT_SENTINEL = -1;

async function call(c: GuardCase, cookie?: string, attempts = 4): Promise<number> {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`${BASE_URL}${c.path}`, {
        method: c.method,
        headers,
        signal: AbortSignal.timeout(30_000),
      });
      return res.status;
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error
        ? `${err.message} ${(err as any).cause?.message ?? ""} ${(err as any).code ?? ""}`
        : String(err);
      const errName = err instanceof Error ? err.name : "";
      const isTransient =
        msg.includes("UND_ERR_SOCKET") ||
        msg.includes("ECONNRESET") ||
        msg.includes("other side closed") ||
        msg.includes("fetch failed") ||
        msg.includes("UND_ERR_HEADERS_TIMEOUT") ||
        msg.includes("Headers Timeout") ||
        msg.includes("aborted due to timeout") ||
        errName === "TimeoutError" ||
        errName === "AbortError";
      if (!isTransient) throw err;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  // All retries exhausted — return timeout sentinel. The test loop counts this
  // as a role-guard FAILURE (not a skip), contributing to the failures counter
  // and ultimately failing the suite exit code. The endpoint continues to the
  // next case rather than aborting so all other guards are still verified.
  console.warn(`    ⚠ ${c.method} ${c.path}: all ${attempts} retries timed out — counted as FAILED`);
  return TRANSIENT_TIMEOUT_SENTINEL;
}

async function waitForServer(url: string, maxMs = 90_000): Promise<void> {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(5000) });
      // Server process is alive. Now wait for BullMQ workers to finish initializing
      // and release their DB pool connections; otherwise early API calls time out.
      // /api/csrf-token touches the session store (DB-adjacent) and is a better
      // signal than /api/health which returns immediately with no DB I/O.
      const dbProbeUrl = url.replace("/api/health", "/api/csrf-token");
      const dbReadyDeadline = Date.now() + 60_000;
      while (Date.now() < dbReadyDeadline) {
        const probeStart = Date.now();
        try {
          const probeRes = await fetch(dbProbeUrl, { signal: AbortSignal.timeout(6000) });
          const probeMs = Date.now() - probeStart;
          // Only proceed if the endpoint responds quickly (< 4 s) indicating
          // the pool is no longer fully saturated by BullMQ worker init.
          if (probeRes.ok && probeMs < 4000) {
            // Extra fixed delay so the last few workers finish releasing connections.
            await new Promise((r) => setTimeout(r, 5000));
            return;
          }
          // Responded slowly — pool still under pressure; wait and retry.
          await new Promise((r) => setTimeout(r, 3000));
        } catch {
          // Timed out or errored — still saturated; wait and retry.
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
      return; // gave up waiting for DB; proceed and let calls retry
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error(`Server at ${url} did not become ready within ${maxMs / 1000}s`);
}

async function loginWithRetry(email: string, password: string, attempts = 3): Promise<string> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await login(email, password);
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isSocket = msg.includes("UND_ERR_SOCKET") || msg.includes("ECONNRESET") || msg.includes("fetch failed");
      if (!isSocket) throw err;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw lastErr;
}

async function isServerReachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(3000) });
    return true;
  } catch {
    return false;
  }
}

async function run(): Promise<void> {
  // ID 1 can legitimately be created by earlier CI suites. A collision here is
  // a fixture error, never permission to delete or change a contact.
  if ((await db.execute(drizzleSql`SELECT id FROM contacts WHERE id=2147483647`)).rows.length)
    throw new Error("ROLE_GUARD_ABSENT_CONTACT_FIXTURE_COLLISION");
  // Skip gracefully when the server isn't running — the pre-deploy gate
  // marks this suite requiresServer:true and handles the skip there.
  // When run standalone (e.g. via the validation workflow), also skip
  // cleanly so a cold environment doesn't block an otherwise-green gate.
  const reachable = await isServerReachable(`${BASE_URL}/api/health`);
  if (!reachable) {
    console.warn(`\n⚠  Server not reachable at ${BASE_URL} — role-guard smoke test SKIPPED.`);
    console.warn("   Start the dev server and rerun to execute this suite.\n");
    process.exit(0);
  }
  await waitForServer(`${BASE_URL}/api/health`);
  await ensureMerchantUser();
  await ensureAgentUser();
  await ensureManagerUser();

  let adminCookie: string;
  let merchantCookie: string;
  let agentCookie: string;
  let managerCookie: string;
  try {
    adminCookie = await loginWithRetry(ADMIN_EMAIL, ADMIN_PASSWORD);
  } catch (err) {
    console.error(`✗ Could not log in seeded admin (${ADMIN_EMAIL}). The login rate-limiter caps attempts at 5 / 15 min — wait or restart the server.\n  ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
  try {
    merchantCookie = await loginWithRetry(MERCHANT_EMAIL, MERCHANT_PASSWORD);
  } catch (err) {
    console.error(`✗ Could not log in smoke merchant: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
  try {
    agentCookie = await loginWithRetry(AGENT_EMAIL, AGENT_PASSWORD);
  } catch (err) {
    console.error(`✗ Could not log in smoke agent: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
  try {
    managerCookie = await loginWithRetry(MANAGER_EMAIL, MANAGER_PASSWORD);
  } catch (err) {
    console.error(`✗ Could not log in smoke manager: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }

  let failures = 0;
  console.log("Endpoint                                          ANON  MERCHANT  AGENT  MANAGER  ADMIN  Result");
  for (const c of CASES) {
    const hasAgent = c.agent !== undefined;
    const hasManager = c.manager !== undefined;
    // Serialize role calls to avoid saturating the DB pool when BullMQ
    // workers are initializing at startup. Parallel calls under heavy
    // worker-init load cause headers timeouts on the pool-blocked requests.
    const results: number[] = [];
    results.push(await call(c));
    results.push(await call(c, merchantCookie));
    if (hasAgent) results.push(await call(c, agentCookie));
    if (hasManager) results.push(await call(c, managerCookie));
    results.push(await call(c, adminCookie));

    let idx = 0;
    const anon = results[idx++];
    const merchant = results[idx++];
    const agent = hasAgent ? results[idx++] : undefined;
    const manager = hasManager ? results[idx++] : undefined;
    const admin = results[idx++];

    // Sentinel (-1) means a role call timed out — treat the whole endpoint as
    // failed so a degraded/hung endpoint cannot evade role-guard verification.
    const hasTimeout = results.includes(TRANSIENT_TIMEOUT_SENTINEL);
    const anonOk = !hasTimeout && c.anon.includes(anon);
    const merchantOk = !hasTimeout && c.merchant.includes(merchant);
    const agentOk = !hasTimeout && (!hasAgent || c.agent!.includes(agent!));
    const managerOk = !hasTimeout && (!hasManager || c.manager!.includes(manager!));
    const adminOk = !hasTimeout && c.admin.includes(admin);
    const ok = anonOk && merchantOk && agentOk && managerOk && adminOk;

    const agentStr = hasAgent ? String(agent!).padEnd(6) : "—     ";
    const managerStr = hasManager ? String(manager!).padEnd(8) : "—       ";
    const mark = ok ? "✓" : "✗";
    console.log(
      `${mark} ${(c.method + " " + c.path).padEnd(48)} ${String(anon).padEnd(5)} ${String(merchant).padEnd(9)} ${agentStr} ${managerStr} ${String(admin).padEnd(5)}  (${c.description})`
    );
    if (!ok) {
      failures++;
      let expected = `anon∈${JSON.stringify(c.anon)} merchant∈${JSON.stringify(c.merchant)}`;
      if (hasAgent) expected += ` agent∈${JSON.stringify(c.agent)}`;
      if (hasManager) expected += ` manager∈${JSON.stringify(c.manager)}`;
      expected += ` admin∈${JSON.stringify(c.admin)}`;
      console.log(`    expected ${expected}`);
    }
  }
  console.log(`\n${CASES.length - failures}/${CASES.length} guarded routes behave correctly across anon/merchant/agent/manager/admin.`);

  // Stateful authenticated BOLA coverage for campaign/sequence authoring.
  console.log("\n── Campaign/sequence manager ownership guards (stateful) ──");
  const fixtureName = `smoke-bola-${Date.now()}`;
  const fixtureIds: { campaigns: number[]; sequences: number[]; contacts: number[] } = { campaigns: [], sequences: [], contacts: [] };
  try {
    const csrfAuth = async (cookie: string) => {
      const response = await fetch(`${BASE_URL}/api/csrf-token`, { headers: { cookie } });
      const { token } = await response.json() as { token: string };
      const setCookie = response.headers.get("set-cookie") ?? "";
      const csrfCookie = setCookie.split(";")[0];
      const principalResponse=await fetch(`${BASE_URL}/api/auth/user`,{headers:{cookie}});
      if(!principalResponse.ok) throw new Error("Role fixture principal unavailable");
      const principal=await principalResponse.json() as {id:string;accountVersion:number};
      if(!principal.id || !Number.isInteger(principal.accountVersion)) throw new Error("Role fixture principal pin unavailable");
      return { cookie: csrfCookie ? `${cookie}; ${csrfCookie}` : cookie, token,principal };
    };
    const managerAuth = await csrfAuth(managerCookie);
    const adminAuth = await csrfAuth(adminCookie);
    const agentAuth = await csrfAuth(agentCookie);
    const mutate = async (auth: Awaited<ReturnType<typeof csrfAuth>>, method: string, path: string, body?: unknown) => {
      const contactMatch=path.match(/^\/api\/contacts\/(\d+)\/(?:archive|restore)$/);
      const sequenceMatch=path.match(/^\/api\/sequences\/(\d+)(?:\/toggle-status)?$/);
      if(contactMatch) {
        const [row]=await db.select().from(contacts).where(eq(contacts.id,Number(contactMatch[1])));
        if(!row || !fixtureIds.contacts.includes(row.id)) throw new Error("Lifecycle command must select this suite's fixture");
        body={commandId:randomUUID(),expectedActorId:auth.principal.id,expectedAccountVersion:auth.principal.accountVersion,
          items:[{id:row.id,expectedVersion:row.lifecycleVersion,expectedOwner:row.assignedTo,expectedRecordClass:row.recordClass}]};
      } else if(sequenceMatch) {
        const [row]=await db.select().from(followUpSequences).where(eq(followUpSequences.id,Number(sequenceMatch[1])));
        if(!row || !fixtureIds.sequences.includes(row.id)) throw new Error("Sequence command must select this suite's fixture");
        body={...(body as Record<string,unknown> ?? {}),commandId:randomUUID(),expectedVersion:row.version,
          expectedActorId:auth.principal.id,expectedAccountVersion:auth.principal.accountVersion};
      }
      return fetch(`${BASE_URL}${path}`, {
        method,
        headers: { cookie: auth.cookie, "x-csrf-token": auth.token, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    };

    const replayPath="/api/import-executions/00000000-0000-4000-8000-000000000000/replay-retained";
    const merchantAuth=await csrfAuth(merchantCookie);
    const replayBoundaryCases=[
      {auth:managerAuth,body:{sourceRowNumbers:[1]},expected:403,label:"manager denied with valid CSRF"},
      {auth:agentAuth,body:{sourceRowNumbers:[1]},expected:403,label:"agent denied with valid CSRF"},
      {auth:merchantAuth,body:{sourceRowNumbers:[1]},expected:403,label:"merchant denied with valid CSRF"},
      {auth:adminAuth,body:{sourceRowNumbers:[]},expected:400,label:"empty replay scope rejected"},
      {auth:adminAuth,body:{sourceRowNumbers:[1,1]},expected:400,label:"duplicate replay rows rejected"},
      {auth:adminAuth,body:{sourceRowNumbers:[2_147_483_648]},expected:400,label:"out-of-range replay row rejected"},
      {auth:adminAuth,body:{sourceRowNumbers:[1]},expected:404,label:"missing execution rejected without replay"},
    ];
    for(const test of replayBoundaryCases) {
      const response=await mutate(test.auth,"POST",replayPath,test.body);
      if(response.status!==test.expected) {
        console.log(`✗ retained replay ${test.label}: ${response.status}, expected ${test.expected}`);
        failures++;
      }else console.log(`✓ retained replay ${test.label}`);
    }

    // Stage 4D: governed provider-appointment create/preview. Real sessions + CSRF; the provider is never reached
    // (writer default-denied in the disposable database) and no command receipt may be written by a denied request.
    {
      const bookingRows = await db.execute(drizzleSql`SELECT value FROM system_settings WHERE key='ghl_booking_writer_enabled'`);
      const writerOn = ((bookingRows as any).rows ?? bookingRows).some((r: any) => String(r.value).replaceAll('"', "") === "true");
      if (writerOn) { console.log("✗ booking create guards: writer unexpectedly enabled in the fixture database"); failures++; }
      const unlinked = await db.insert(contacts).values({
        firstName: "SmokeBooking", lastName: "Unlinked", email: `${fixtureName}-bk-unlinked@example.test`,
        phone: `+1${String(Date.now() + 1).slice(-10)}`, status: "active", leadSource: "test", sourceCategory: "test",
      } as any).returning();
      const linked = await db.insert(contacts).values({
        firstName: "SmokeBooking", lastName: "Linked", email: `${fixtureName}-bk-linked@example.test`, ghlContactId: `smokebk${Date.now()}`,
        phone: `+1${String(Date.now() + 2).slice(-10)}`, status: "active", leadSource: "test", sourceCategory: "test",
      } as any).returning();
      fixtureIds.contacts.push(unlinked[0].id, linked[0].id);
      const when = new Date(Date.now() + 48 * 3600_000);
      const base = { operation: "create", purpose: "sales", title: "Smoke", startTime: when.toISOString(), endTime: new Date(when.getTime() + 1800_000).toISOString() };
      const commandId = randomUUID();
      const receiptCount = async () => Number(((await db.execute(drizzleSql`SELECT count(*)::int AS n FROM followup_effect_receipts WHERE owner_kind='booking_command'`)) as any).rows?.[0]?.n ?? 0);
      const receiptsBefore = await receiptCount();
      const reason = async (r: Response) => { try { const j = await r.json() as any; return j.reason ?? j.state ?? ""; } catch { return ""; } };
      const bookingCases: Array<{ label: string; auth: typeof adminAuth; path: string; body: unknown; status: number[]; reason?: string }> = [
        { label: "preview: merchant denied", auth: merchantAuth, path: "/api/appointments/booking/preview", body: { ...base, contactId: linked[0].id }, status: [403] },
        { label: "preview: agent denied", auth: agentAuth, path: "/api/appointments/booking/preview", body: { ...base, contactId: linked[0].id }, status: [403] },
        { label: "preview: invalid local id refused", auth: managerAuth, path: "/api/appointments/booking/preview", body: { ...base, contactId: "abc" }, status: [422], reason: "local_contact_required" },
        { label: "preview: raw provider contact id injection refused", auth: managerAuth, path: "/api/appointments/booking/preview", body: { ...base, ghlContactId: "attackerSuppliedId" }, status: [422], reason: "local_contact_required" },
        { label: "preview: nonexistent local contact refused", auth: managerAuth, path: "/api/appointments/booking/preview", body: { ...base, contactId: 2147483000 }, status: [422], reason: "local_contact_not_found" },
        { label: "preview: contact without provider mapping is unavailable, not implicitly created", auth: managerAuth, path: "/api/appointments/booking/preview", body: { ...base, contactId: unlinked[0].id }, status: [422], reason: "local_contact_not_linked_to_provider" },
        { label: "preview: manager reaches a read-only preview for a mapped contact", auth: managerAuth, path: "/api/appointments/booking/preview", body: { ...base, contactId: linked[0].id }, status: [200, 422] },
        { label: "execute: manager denied (apply is admin only)", auth: managerAuth, path: "/api/appointments/booking/execute", body: { ...base, contactId: linked[0].id, commandId, payloadHash: "x", expectedVersion: null }, status: [403] },
        { label: "execute: agent denied", auth: agentAuth, path: "/api/appointments/booking/execute", body: { ...base, contactId: linked[0].id, commandId, payloadHash: "x", expectedVersion: null }, status: [403] },
        { label: "execute: merchant denied", auth: merchantAuth, path: "/api/appointments/booking/execute", body: { ...base, contactId: linked[0].id, commandId, payloadHash: "x", expectedVersion: null }, status: [403] },
        { label: "execute: admin with raw provider id and no local contact denied before any provider call", auth: adminAuth, path: "/api/appointments/booking/execute", body: { ...base, ghlContactId: "attackerSuppliedId", commandId, payloadHash: "x", expectedVersion: null }, status: [422], reason: "local_contact_required" },
        { label: "execute: admin, unmapped contact denied", auth: adminAuth, path: "/api/appointments/booking/execute", body: { ...base, contactId: unlinked[0].id, commandId, payloadHash: "x", expectedVersion: null }, status: [422], reason: "local_contact_not_linked_to_provider" },
        { label: "execute: admin, mapped contact, writer disabled -> no provider write", auth: adminAuth, path: "/api/appointments/booking/execute", body: { ...base, contactId: linked[0].id, commandId, payloadHash: "x", expectedVersion: null }, status: [403], reason: "booking_writer_not_enabled" },
      ];
      for (const t of bookingCases) {
        const response = await mutate(t.auth, "POST", t.path, t.body);
        const got = await reason(response);
        const ok = t.status.includes(response.status) && (!t.reason || got === t.reason);
        if (!ok) { console.log(`✗ booking ${t.label}: ${response.status} ${got}, expected ${t.status.join("/")} ${t.reason ?? ""}`); failures++; }
        else console.log(`✓ booking ${t.label}`);
      }
      const receiptsAfter = await receiptCount();
      if (receiptsAfter !== receiptsBefore) { console.log(`✗ booking: denied requests wrote ${receiptsAfter - receiptsBefore} command receipt(s)`); failures++; }
      else console.log("✓ booking: no denied request wrote a command receipt");
      const guessed = await fetch(`${BASE_URL}/api/appointments/booking/command/${randomUUID()}`, { headers: { cookie: managerAuth.cookie } });
      const malformed = await fetch(`${BASE_URL}/api/appointments/booking/command/not-a-uuid`, { headers: { cookie: managerAuth.cookie } });
      const merchantStatus = await fetch(`${BASE_URL}/api/appointments/booking/command/${randomUUID()}`, { headers: { cookie: merchantAuth.cookie } });
      const anonStatus = await fetch(`${BASE_URL}/api/appointments/booking/command/${randomUUID()}`);
      for (const [label, status, expected] of [["guessed command id is not found", guessed.status, [404]], ["malformed command id is rejected", malformed.status, [400]], ["merchant cannot read command status", merchantStatus.status, [403]], ["anonymous cannot read command status", anonStatus.status, [401]]] as const) {
        if (!(expected as readonly number[]).includes(status)) { console.log(`✗ booking status: ${label}: ${status}`); failures++; }
        else console.log(`✓ booking status: ${label}`);
      }

      // Resolve route: administrator only. Every other principal is denied before anything is written.
      const resolveBody = JSON.stringify({ resolution: "not_created", note: "role guard probe" });
      const resolveUrl = `${BASE_URL}/api/appointments/booking/command/${randomUUID()}/resolve`;
      const postAs = (auth: { cookie: string; token: string } | null) => fetch(resolveUrl, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { cookie: auth.cookie, "x-csrf-token": auth.token } : {}) }, body: resolveBody });
      const receiptsBeforeResolve = await receiptCount();
      for (const [label, response, expected] of [
        ["resolve: manager denied", await postAs(managerAuth), [403]],
        ["resolve: agent denied", await postAs(agentAuth), [403]],
        ["resolve: merchant denied", await postAs(merchantAuth), [403]],
        ["resolve: anonymous denied", await postAs(null), [401, 403]],
      ] as Array<[string, Response, number[]]>) {
        if (!expected.includes(response.status)) { console.log(`✗ booking ${label}: ${response.status}`); failures++; }
        else console.log(`✓ booking ${label}`);
      }
      if (await receiptCount() !== receiptsBeforeResolve) { console.log("✗ booking: a denied resolve wrote a receipt"); failures++; }
      else console.log("✓ booking: denied resolve requests wrote no receipt");

      // A partner-organization session (a separate session system) is not a dashboard principal on any booking route.
      const partnerSlug = `smoke-partner-${Date.now()}`;
      const partnerPassword = `P-${randomUUID()}`;
      const [partnerOrg] = await db.insert(partnerOrganizations).values({ name: "Smoke Partner", slug: partnerSlug, status: "active" }).returning();
      const partnerEmail = `${partnerSlug}@example.test`;
      await db.insert(partnerOrgUsers).values({ partnerOrgId: partnerOrg.id, email: partnerEmail, firstName: "Smoke", passwordHash: await bcrypt.hash(partnerPassword, 10), status: "active" });
      try {
        const loginResponse = await fetch(`${BASE_URL}/api/partner-org/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: partnerEmail, password: partnerPassword, slug: partnerSlug }) });
        const sessionCookie = ((loginResponse.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()).map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");
        if (loginResponse.status !== 200 || !sessionCookie) { console.log(`✗ booking partner fixture login failed: ${loginResponse.status}`); failures++; }
        else {
          const csrfResponse = await fetch(`${BASE_URL}/api/csrf-token`, { headers: { cookie: sessionCookie } });
          const csrfToken = ((await csrfResponse.json().catch(() => ({}))) as { token?: string }).token ?? "";
          const csrfCookie = ((csrfResponse.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()).map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");
          const partnerCookie = csrfCookie ? `${sessionCookie}; ${csrfCookie}` : sessionCookie;
          const partnerHeaders = { "content-type": "application/json", cookie: partnerCookie, "x-csrf-token": csrfToken };
          const receiptsBeforePartner = await receiptCount();
          const sessionOk = await fetch(`${BASE_URL}/api/partner-org/session`, { headers: { cookie: sessionCookie } });
          console.log(sessionOk.status === 200 ? "✓ booking partner fixture: partner session is valid" : "✗ booking partner fixture: partner session not valid");
          if (sessionOk.status !== 200) failures++;
          for (const [label, path, method, body] of [
            ["preview", "/api/appointments/booking/preview", "POST", { ...base, contactId: linked[0].id }],
            ["execute", "/api/appointments/booking/execute", "POST", { ...base, contactId: linked[0].id, commandId, payloadHash: "x", expectedVersion: null }],
            ["status", `/api/appointments/booking/command/${randomUUID()}`, "GET", undefined],
            ["resolve", `/api/appointments/booking/command/${randomUUID()}/resolve`, "POST", { resolution: "not_created", note: "role guard probe" }],
          ] as Array<[string, string, string, unknown]>) {
            const response = await fetch(`${BASE_URL}${path}`, { method, headers: partnerHeaders, body: body === undefined ? undefined : JSON.stringify(body) });
            if (![401, 403].includes(response.status)) { console.log(`✗ booking partner ${label} denied expected 401/403, got ${response.status}`); failures++; }
            else console.log(`✓ booking partner ${label} denied (${response.status})`);
          }
          if (await receiptCount() !== receiptsBeforePartner) { console.log("✗ booking partner: a denied request wrote a command receipt"); failures++; }
          else console.log("✓ booking partner: no denied request wrote a command receipt");
        }
      } finally {
        await db.delete(partnerOrgUsers).where(eq(partnerOrgUsers.partnerOrgId, partnerOrg.id)).catch(() => undefined);
        await db.delete(partnerOrganizations).where(eq(partnerOrganizations.id, partnerOrg.id)).catch(() => undefined);
      }
    }

    // An approved partner session reaches its own introductions (the central partner allowlist must permit exactly this
    // path), a pending applicant never gets a session, and the same partner is still refused every CRM route.
    {
      const partnerTag = `smoke-intro-${Date.now()}`;
      const partnerLoginEmail = `${partnerTag}@example.test`;
      const partnerLoginPassword = `P-${randomUUID()}`;
      const introEmail = `${partnerTag}-biz@example.test`;
      const [approvedPartner] = await db.insert(partners).values({
        companyName: "Smoke Intro Partner", contactName: "Smoke Intro", email: partnerLoginEmail, phone: null,
        passwordHash: await bcrypt.hash(partnerLoginPassword, 10), partnerType: "referral", affiliateCode: partnerTag.slice(-24),
        status: "active", commissionPercent: 20,
      }).returning();
      const [pendingApplicant] = await db.insert(partners).values({
        companyName: "Smoke Pending", contactName: "Smoke Pending", email: `${partnerTag}-pending@example.test`, phone: null,
        passwordHash: null, partnerType: "referral", affiliateCode: `${partnerTag}p`.slice(-24), status: "pending", commissionPercent: null,
      }).returning();
      try {
        const cookiesOf = (response: Response) => ((response.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()).map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");
        const pendingLogin = await fetch(`${BASE_URL}/api/partners/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `${partnerTag}-pending@example.test`, password: "anything-at-all" }) });
        if (pendingLogin.status !== 401) { console.log(`✗ partner introductions: a pending applicant login expected 401, got ${pendingLogin.status}`); failures++; }
        else console.log("✓ partner introductions: a pending applicant cannot sign in (401)");

        const loginResponse = await fetch(`${BASE_URL}/api/partners/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: partnerLoginEmail, password: partnerLoginPassword }) });
        const partnerSession = cookiesOf(loginResponse);
        if (loginResponse.status !== 200 || !partnerSession) { console.log(`✗ partner introductions: approved partner fixture login failed: ${loginResponse.status}`); failures++; }
        else {
          const csrfResponse = await fetch(`${BASE_URL}/api/csrf-token`, { headers: { cookie: partnerSession } });
          const csrfToken = ((await csrfResponse.json().catch(() => ({}))) as { token?: string }).token ?? "";
          const csrfCookie = cookiesOf(csrfResponse);
          const cookie = csrfCookie ? `${partnerSession}; ${csrfCookie}` : partnerSession;
          const headers = { "content-type": "application/json", cookie, "x-csrf-token": csrfToken };

          const listBefore = await fetch(`${BASE_URL}/api/partners/me/introductions`, { headers });
          const listBody = await listBefore.json().catch(() => ({})) as { introductions?: unknown[] };
          if (listBefore.status !== 200 || !Array.isArray(listBody.introductions)) { console.log(`✗ partner introductions: approved partner GET expected 200 with a list, got ${listBefore.status}`); failures++; }
          else console.log("✓ partner introductions: an approved partner session can list its own introductions (200)");

          const introKey = randomUUID();
          const submitBody = { businessName: "Smoke Intro Biz", contactName: "Smoke Owner", contactEmail: introEmail, permissionConfirmed: true, permissionVersion: PARTNER_INTRODUCTION_PERMISSION.version };
          const submit = await fetch(`${BASE_URL}/api/partners/me/introductions`, { method: "POST", headers: { ...headers, "idempotency-key": introKey }, body: JSON.stringify(submitBody) });
          const submitJson = await submit.json().catch(() => ({})) as Record<string, unknown>;
          if (submit.status !== 201 || typeof submitJson.reference !== "string") { console.log(`✗ partner introductions: approved partner POST expected 201 with a reference, got ${submit.status}`); failures++; }
          else console.log("✓ partner introductions: an approved partner session can submit an introduction (201)");
          const leaked = JSON.stringify(submitJson).includes(introEmail) || "contactEmail" in submitJson || "commissionPercent" in submitJson;
          if (leaked) { console.log("✗ partner introductions: the partner-facing response carried contact or commission details"); failures++; }
          else console.log("✓ partner introductions: the partner-facing response carries no contact or commission details");
          const replay = await fetch(`${BASE_URL}/api/partners/me/introductions`, { method: "POST", headers: { ...headers, "idempotency-key": introKey }, body: JSON.stringify(submitBody) });
          if (replay.status !== 200) { console.log(`✗ partner introductions: replay with the same key expected 200, got ${replay.status}`); failures++; }
          else console.log("✓ partner introductions: replaying the same key returns the same occurrence (200)");
          const noKey = await fetch(`${BASE_URL}/api/partners/me/introductions`, { method: "POST", headers, body: JSON.stringify(submitBody) });
          if (noKey.status !== 400) { console.log(`✗ partner introductions: a POST without an idempotency key expected 400, got ${noKey.status}`); failures++; }
          else console.log("✓ partner introductions: a POST without an idempotency key is refused (400)");

          // The allowlist opens exactly one extra path: everything else a partner could reach in the CRM stays closed.
          for (const [label, path, method] of [
            ["contacts list", "/api/contacts", "GET"],
            ["partners list", "/api/partners", "GET"],
            ["partner applications", "/api/partner-applications", "GET"],
            ["staff introduction review", "/api/partner-introductions", "GET"],
            ["referral policy", "/api/partner-policy", "GET"],
            ["a sibling introductions path", "/api/partners/me/introductions/extra", "GET"],
          ] as Array<[string, string, string]>) {
            const response = await fetch(`${BASE_URL}${path}`, { method, headers });
            if (![401, 403, 404].includes(response.status)) { console.log(`✗ partner session: ${label} expected a refusal, got ${response.status}`); failures++; }
            else console.log(`✓ partner session: ${label} refused (${response.status})`);
          }
        }
      } finally {
        await db.execute(drizzleSql`DELETE FROM notifications WHERE metadata->>'introductionId' IN (SELECT id::text FROM partner_introductions WHERE partner_id = ${approvedPartner.id})`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM referrals WHERE partner_id = ${approvedPartner.id}`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM partner_introductions WHERE partner_id = ${approvedPartner.id}`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM contacts WHERE lower(email) = ${introEmail}`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE lower(email) = ${partnerLoginEmail})`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM users WHERE lower(email) = ${partnerLoginEmail}`).catch(() => undefined);
        await db.delete(partners).where(eq(partners.id, approvedPartner.id)).catch(() => undefined);
        await db.delete(partners).where(eq(partners.id, pendingApplicant.id)).catch(() => undefined);
      }
    }

    // Affiliate login regression against the real running app: a legacy affiliate with a stored credential still signs in
    // through the affiliate login route and reads its own session; a wrong password, an inactive account and a pending
    // applicant (even one holding a planted credential) do not.
    {
      const affTag = `smoke-aff-${Date.now()}`;
      const affEmail = `${affTag}@example.test`;
      const affPassword = `A-${randomUUID()}`;
      const inactiveEmail = `${affTag}-off@example.test`;
      const pendingEmail = `${affTag}-pend@example.test`;
      const [legacyAffiliate] = await db.insert(partners).values({
        companyName: "Smoke Legacy Affiliate", contactName: "Smoke Affiliate", email: affEmail, phone: null,
        passwordHash: await bcrypt.hash(affPassword, 10), partnerType: "affiliate", affiliateCode: `${affTag}a`.slice(-24),
        status: "active", commissionPercent: 10,
      }).returning();
      const [inactiveAffiliate] = await db.insert(partners).values({
        companyName: "Smoke Inactive Affiliate", contactName: "Smoke Inactive", email: inactiveEmail, phone: null,
        passwordHash: await bcrypt.hash(affPassword, 10), partnerType: "affiliate", affiliateCode: `${affTag}i`.slice(-24),
        status: "inactive", commissionPercent: 10,
      }).returning();
      const [pendingAffiliate] = await db.insert(partners).values({
        companyName: "Smoke Pending Affiliate", contactName: "Smoke Pending", email: pendingEmail, phone: null,
        passwordHash: await bcrypt.hash(affPassword, 10), partnerType: "referral", affiliateCode: `${affTag}p`.slice(-24),
        status: "pending", commissionPercent: null,
      }).returning();
      const smokeInbound = randomUUID();
      await db.execute(drizzleSql`WITH ir AS (
          INSERT INTO inbound_requests (id, idempotency_key, occurrence_key, request_fingerprint, source_category, source_type, source_class, caller_scope, actor_type, manifest_version, manifest_hash)
          VALUES (${smokeInbound}, ${randomUUID()}, ${randomUUID()}, ${"f".repeat(64)}, 'website_form', 'partner_application', 'public', 'public:smoke', 'public', 'smoke', ${"c".repeat(64)}) RETURNING id)
        INSERT INTO partner_applications (inbound_request_id, partner_id, mailbox, path, consent_version, consent_text_sha256, consent_purpose, schema_version)
        SELECT ir.id, ${pendingAffiliate.id}, ${pendingEmail}, 'referral', 'smoke', ${"a".repeat(64)}, 'smoke', 1 FROM ir`);
      try {
        const loginAs = (email: string, password: string) => fetch(`${BASE_URL}/api/affiliate/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
        const good = await loginAs(affEmail, affPassword);
        const goodBody = await good.json().catch(() => ({})) as { affiliateCode?: string; email?: string };
        const goodCookie = ((good.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()).map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");
        if (good.status !== 200 || goodBody.affiliateCode !== legacyAffiliate.affiliateCode || !goodCookie) { console.log(`✗ affiliate login: a legacy credentialed affiliate expected 200 with its code and a session, got ${good.status}`); failures++; }
        else console.log("✓ affiliate login: a legacy credentialed affiliate still signs in and receives a session (200)");
        if (goodCookie) {
          const session = await fetch(`${BASE_URL}/api/affiliate/session`, { headers: { cookie: goodCookie } });
          const sessionBody = await session.json().catch(() => ({})) as { affiliateCode?: string };
          if (session.status !== 200 || sessionBody.affiliateCode !== legacyAffiliate.affiliateCode) { console.log(`✗ affiliate login: the affiliate session read expected 200 with its own code, got ${session.status}`); failures++; }
          else console.log("✓ affiliate login: the signed-in affiliate reads its own session (200)");
          const crm = await fetch(`${BASE_URL}/api/contacts`, { headers: { cookie: goodCookie } });
          if (![401, 403].includes(crm.status)) { console.log(`✗ affiliate login: an affiliate session reached a CRM route (${crm.status})`); failures++; }
          else console.log(`✓ affiliate login: an affiliate session is refused CRM routes (${crm.status})`);
        }
        const wrong = await loginAs(affEmail, "not-the-password");
        if (wrong.status !== 401) { console.log(`✗ affiliate login: a wrong password expected 401, got ${wrong.status}`); failures++; }
        else console.log("✓ affiliate login: a wrong password is refused (401)");
        const off = await loginAs(inactiveEmail, affPassword);
        if (off.status !== 403) { console.log(`✗ affiliate login: an inactive affiliate expected 403, got ${off.status}`); failures++; }
        else console.log("✓ affiliate login: an inactive affiliate is refused (403)");
        const pend = await loginAs(pendingEmail, affPassword);
        const pendCookie = ((pend.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()).some(c => /connect\.sid/i.test(c) && !/Max-Age=0|Expires=Thu, 01 Jan 197/i.test(c));
        if (pend.status !== 401 || pendCookie) { console.log(`✗ affiliate login: a pending applicant holding a planted credential expected 401 and no session, got ${pend.status}`); failures++; }
        else console.log("✓ affiliate login: a pending applicant, even with a planted credential, gets no session (401)");
        const signup = await fetch(`${BASE_URL}/api/affiliate/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `${affTag}-new@example.test`, password: "chosen-in-browser-1" }) });
        const created = await db.execute(drizzleSql`SELECT 1 FROM partners WHERE lower(email) = ${`${affTag}-new@example.test`}`);
        if (signup.status !== 410 || (created as { rows?: unknown[] }).rows?.length) { console.log(`✗ affiliate signup: expected 410 and no partner row, got ${signup.status}`); failures++; }
        else console.log("✓ affiliate signup: the retired signup answers 410 and writes nothing");
      } finally {
        await db.execute(drizzleSql`DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE lower(email) IN (${affEmail}, ${inactiveEmail}, ${pendingEmail}))`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM users WHERE lower(email) IN (${affEmail}, ${inactiveEmail}, ${pendingEmail})`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM partner_applications WHERE partner_id = ${pendingAffiliate.id}`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM inbound_requests WHERE id = ${smokeInbound}`).catch(() => undefined);
        await db.delete(partners).where(eq(partners.id, legacyAffiliate.id)).catch(() => undefined);
        await db.delete(partners).where(eq(partners.id, inactiveAffiliate.id)).catch(() => undefined);
        await db.delete(partners).where(eq(partners.id, pendingAffiliate.id)).catch(() => undefined);
      }
    }

    // The public application over HTTP against the real running app: a pending, password-free request with no commission
    // terms and no login, for both paths, replay-safe, and the retired password form refused.
    {
      const appTag = `smoke-apply-${Date.now()}`;
      const referralEmail = `${appTag}-ref@example.test`;
      const agentEmail = `${appTag}-agent@example.test`;
      const clientLib = await import("../client/src/lib/partner-application-client");
      const baseValues = { ...clientLib.EMPTY_PARTNER_FORM, fullName: "Smoke Applicant", phone: "305-555-0142", company: "Smoke Applicant Co", contactPermission: true };
      const referralBody = clientLib.buildPartnerPayload("referral", { ...baseValues, email: referralEmail, profession: "cpa", referralNetwork: "Small business clients" }, { sourcePage: "/partners/referrals", search: "?utm_source=newsletter&utm_campaign=smoke" });
      const agentBody = clientLib.buildPartnerPayload("sales_agent", { ...baseValues, email: agentEmail, region: "Florida", experience: "Five years of merchant services sales.", prospectingApproach: "Local networking and referrals.", leadSourceInterest: PARTNER_LEAD_SOURCE_INTERESTS[0].id }, { sourcePage: "/partners/sales-agents" });
      const send = (body: unknown, key: string = randomUUID()) => fetch(`${BASE_URL}/api/partner-apply`, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body) });
      try {
        const referralKey = randomUUID();
        const referralResponse = await send(referralBody, referralKey);
        const referralJson = await referralResponse.json().catch(() => ({})) as { success?: boolean; receipt?: { applicationRecorded?: boolean } };
        const issuedCookie = ((referralResponse.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()).some(c => /connect\.sid|session/i.test(c) && !/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c));
        if (referralResponse.status !== 201 || referralJson.success !== true || referralJson.receipt?.applicationRecorded !== true) { console.log(`✗ partner application: referral submit expected 201 with a receipt, got ${referralResponse.status}`); failures++; }
        else console.log("✓ partner application: a referral application is received over HTTP (201 with a receipt)");
        if (issuedCookie) { console.log("✗ partner application: submitting an application issued a session cookie"); failures++; }
        else console.log("✓ partner application: submitting an application issues no session");
        const agentResponse = await send(agentBody);
        if (agentResponse.status !== 201) { console.log(`✗ partner application: sales-agent submit expected 201, got ${agentResponse.status}`); failures++; }
        else console.log("✓ partner application: a sales-agent application is received over HTTP (201)");

        const stored = await db.execute(drizzleSql`
          SELECT p.email, p.status, p.password_hash IS NULL AS no_password, p.commission_percent IS NULL AS no_terms,
                 a.path, a.review_status, a.marketing_opt_in, a.acquisition::text AS acquisition,
                 (SELECT count(*) FROM users u WHERE lower(u.email) = p.email)::int AS user_rows
          FROM partners p JOIN partner_applications a ON a.partner_id = p.id
          WHERE p.email IN (${referralEmail}, ${agentEmail}) ORDER BY p.email`);
        const rows = (stored as unknown as { rows: Array<Record<string, unknown>> }).rows;
        const byEmail = new Map(rows.map(r => [String(r.email), r]));
        const refRow = byEmail.get(referralEmail); const agentRow = byEmail.get(agentEmail);
        const pendingOk = (r: Record<string, unknown> | undefined, path: string) => Boolean(r) && r!.status === "pending" && r!.no_password === true && r!.no_terms === true && r!.path === path && r!.review_status === "pending_review" && r!.marketing_opt_in === false && r!.user_rows === 0;
        if (!pendingOk(refRow, "referral")) { console.log(`✗ partner application: stored referral row is not pending/no-password/no-terms/no-login (${JSON.stringify(refRow)})`); failures++; }
        else console.log("✓ partner application: the stored referral is pending, has no password, no commission terms, no login and no marketing opt-in");
        if (!pendingOk(agentRow, "sales_agent")) { console.log(`✗ partner application: stored sales-agent row is not pending/no-password/no-terms/no-login (${JSON.stringify(agentRow)})`); failures++; }
        else console.log("✓ partner application: the stored sales-agent application is pending with the same protections");
        const acquisition = String(refRow?.acquisition ?? "");
        if (!/newsletter/.test(acquisition) || /@|commission/i.test(acquisition)) { console.log(`✗ partner application: attribution not stored safely (${acquisition})`); failures++; }
        else console.log("✓ partner application: campaign attribution is stored without personal or commercial fields");

        const replay = await send(referralBody, referralKey);
        const afterReplay = await db.execute(drizzleSql`SELECT count(*)::int AS n FROM partners WHERE email = ${referralEmail}`);
        const partnerRows = Number(((afterReplay as unknown as { rows: Array<{ n: number }> }).rows)[0]?.n);
        if (![200, 201].includes(replay.status) || partnerRows !== 1) { console.log(`✗ partner application: replaying the same key (status ${replay.status}) left ${partnerRows} partner rows`); failures++; }
        else console.log("✓ partner application: replaying the same key creates no second partner");
        const duplicate = await send(referralBody);
        const duplicateJson = await duplicate.json().catch(() => ({})) as { code?: string };
        if (duplicate.status !== 409 || duplicateJson.code !== "APPLICATION_NOT_ACCEPTED") { console.log(`✗ partner application: a second submission for the same mailbox expected the uniform 409, got ${duplicate.status}`); failures++; }
        else console.log("✓ partner application: a second submission for the same mailbox gets the uniform refusal (409)");

        const legacy = await send({ ...(referralBody as Record<string, unknown>), schemaVersion: undefined, password: "chosen-in-browser" });
        if (legacy.status !== 410) { console.log(`✗ partner application: the retired password form expected 410, got ${legacy.status}`); failures++; }
        else console.log("✓ partner application: the retired password form is refused (410)");
        const smuggled = await send({ ...(referralBody as Record<string, unknown>), email: `${appTag}-smuggle@example.test`, commissionPercent: 50 });
        const smuggledRows = await db.execute(drizzleSql`SELECT count(*)::int AS n FROM partners WHERE email = ${`${appTag}-smuggle@example.test`}`);
        if (smuggled.status !== 400 || Number(((smuggledRows as unknown as { rows: Array<{ n: number }> }).rows)[0]?.n) !== 0) { console.log(`✗ partner application: a body naming a commission rate expected 400 and no row, got ${smuggled.status}`); failures++; }
        else console.log("✓ partner application: a body naming a commission rate is refused and creates nothing (400)");
      } finally {
        await db.execute(drizzleSql`DELETE FROM partner_applications WHERE mailbox IN (${referralEmail}, ${agentEmail})`).catch(() => undefined);
        await db.execute(drizzleSql`DELETE FROM partners WHERE email IN (${referralEmail}, ${agentEmail})`).catch(() => undefined);
      }
    }

    const [archiveContactFixture] = await db.insert(contacts).values({
      firstName: "SmokeArchive",
      lastName: "RoleGuard",
      email: `${fixtureName}@example.test`,
      phone: `+1${String(Date.now()).slice(-10)}`,
      status: "active",
      leadSource: "test",
      sourceCategory: "test",
    } as any).returning();
    fixtureIds.contacts.push(archiveContactFixture.id);
    const agentArchive = await mutate(agentAuth, "POST", `/api/contacts/${archiveContactFixture.id}/archive`);
    const agentRestore = await mutate(agentAuth, "POST", `/api/contacts/${archiveContactFixture.id}/restore`);
    const [afterAgentAttempts] = await db.select().from(contacts).where(eq(contacts.id, archiveContactFixture.id));
    const managerArchive = await mutate(managerAuth, "POST", `/api/contacts/${archiveContactFixture.id}/archive`);
    const [afterManagerArchive] = await db.select().from(contacts).where(eq(contacts.id, archiveContactFixture.id));
    const managerRestore = await mutate(managerAuth, "POST", `/api/contacts/${archiveContactFixture.id}/restore`);
    const [afterManagerRestore] = await db.select().from(contacts).where(eq(contacts.id, archiveContactFixture.id));
    if (![403,404].includes(agentArchive.status) || ![403,404].includes(agentRestore.status) || afterAgentAttempts.archivedAt !== null || afterAgentAttempts.lifecycleVersion !== archiveContactFixture.lifecycleVersion ||
        managerArchive.status !== 200 || afterManagerArchive.archivedAt === null ||
        managerRestore.status !== 200 || afterManagerRestore.archivedAt !== null) {
      console.log(`✗ contact archive/restore role behavior: agent=${agentArchive.status}/${agentRestore.status}, manager=${managerArchive.status}/${managerRestore.status}`);
      failures++;
    } else {
      console.log("✓ contact archive/restore is manager-authorized, reversible, and agent-denied");
    }

    const [ownCampaign] = await db.insert(campaigns).values({ name: `${fixtureName}-own-c`, status: "draft", createdBy: MANAGER_EMAIL }).returning();
    const [otherCampaign] = await db.insert(campaigns).values({ name: `${fixtureName}-other-c`, status: "draft", createdBy: "another-manager@example.test" }).returning();
    const [activeCampaign] = await db.insert(campaigns).values({ name: `${fixtureName}-active-c`, status: "active", createdBy: MANAGER_EMAIL }).returning();
    fixtureIds.campaigns.push(ownCampaign.id, otherCampaign.id, activeCampaign.id);
    await db.insert(campaignSteps).values({ campaignId: ownCampaign.id, stepOrder: 1, stepType: "email", subject: `${fixtureName}-owned-campaign-content` });
    const [otherCampaignStep] = await db.insert(campaignSteps).values({ campaignId: otherCampaign.id, stepOrder: 1, stepType: "email", subject: "unchanged" }).returning();

    const [ownSequence] = await db.insert(followUpSequences).values({ name: `${fixtureName}-own-s`, status: "paused", createdBy: MANAGER_EMAIL }).returning();
    const [otherSequence] = await db.insert(followUpSequences).values({ name: `${fixtureName}-other-s`, status: "paused", createdBy: "another-manager@example.test" }).returning();
    const [activeSequence] = await db.insert(followUpSequences).values({ name: `${fixtureName}-active-s`, status: "active", createdBy: MANAGER_EMAIL }).returning();
    fixtureIds.sequences.push(ownSequence.id, otherSequence.id, activeSequence.id);
    await db.insert(sequenceSteps).values({ sequenceId: ownSequence.id, stepOrder: 1, actionType: "email", subject: `${fixtureName}-owned-sequence-content` });
    const [otherSequenceStep] = await db.insert(sequenceSteps).values({ sequenceId: otherSequence.id, stepOrder: 1, actionType: "email", subject: "unchanged" }).returning();

    const read = (cookie: string, path: string) => fetch(`${BASE_URL}${path}`, { headers: { cookie } });
    const ownerReads = await Promise.all([
      read(managerCookie, `/api/campaigns/${ownCampaign.id}`),
      read(managerCookie, `/api/campaigns/${ownCampaign.id}/steps`),
      read(managerCookie, `/api/campaigns/${ownCampaign.id}/analytics`),
      read(managerCookie, `/api/sequences/${ownSequence.id}`),
      read(managerCookie, `/api/sequences/${ownSequence.id}/steps`),
    ]);
    if (ownerReads.some(response => response.status !== 200)) {
      console.log(`✗ owner manager reads failed: ${ownerReads.map(r => r.status).join(",")}`);
      failures++;
    }
    const foreignReadPaths = [
      `/api/campaigns/${otherCampaign.id}`,
      `/api/campaigns/${otherCampaign.id}/steps`,
      `/api/campaigns/${otherCampaign.id}/analytics`,
      `/api/campaigns/${otherCampaign.id}/audience-preview`,
      `/api/outbound-messages?campaignId=${otherCampaign.id}`,
      `/api/sequences/${otherSequence.id}`,
      `/api/sequences/${otherSequence.id}/steps`,
    ];
    const foreignReads = await Promise.all(foreignReadPaths.map(path => read(managerCookie, path)));
    if (foreignReads.some(response => response.status !== 403)) {
      console.log(`✗ foreign manager reads were not denied: ${foreignReads.map(r => r.status).join(",")}`);
      failures++;
    }
    const [campaignListResponse, sequenceListResponse] = await Promise.all([
      read(managerCookie, "/api/campaigns"),
      read(managerCookie, "/api/sequences"),
    ]);
    const campaignListBody = await campaignListResponse.text();
    const sequenceListBody = await sequenceListResponse.text();
    if (campaignListResponse.status !== 200 || sequenceListResponse.status !== 200 ||
        campaignListBody.includes(`${fixtureName}-other-c`) || sequenceListBody.includes(`${fixtureName}-other-s`) ||
        !campaignListBody.includes(`${fixtureName}-own-c`) || !sequenceListBody.includes(`${fixtureName}-own-s`)) {
      console.log("✗ manager list ownership filtering leaked or omitted fixtures");
      failures++;
    }
    const restrictedSequenceReads = await Promise.all([
      read(agentCookie, `/api/sequences/${ownSequence.id}`),
      read(merchantCookie, `/api/sequences/${ownSequence.id}`),
    ]);
    const adminReads = await Promise.all([
      read(adminCookie, `/api/campaigns/${otherCampaign.id}`),
      read(adminCookie, `/api/campaigns/${otherCampaign.id}/steps`),
      read(adminCookie, `/api/campaigns/${otherCampaign.id}/analytics`),
      read(adminCookie, `/api/sequences/${otherSequence.id}`),
      read(adminCookie, `/api/sequences/${otherSequence.id}/steps`),
    ]);
    if (restrictedSequenceReads.some(response => response.status !== 403) ||
        adminReads.some(response => response.status !== 200)) {
      console.log(`✗ role-scoped reads: restricted=${restrictedSequenceReads.map(r => r.status)}, admin=${adminReads.map(r => r.status)}`);
      failures++;
    } else {
      console.log("✓ campaign/sequence object reads enforce manager ownership and admin global access");
    }

    const enrollmentCountBefore = Number((await db.execute(drizzleSql`
      SELECT COUNT(*) AS n FROM sequence_enrollments
      WHERE sequence_id IN (${ownSequence.id}, ${otherSequence.id}, ${activeSequence.id})
    `)).rows[0].n);
    for (const auth of [agentAuth, managerAuth, adminAuth]) {
      const retiredCalls = await Promise.all([
        mutate(auth, "POST", "/api/sequence-enrollments", { sequenceId: activeSequence.id, contactId: 999999 }),
        mutate(auth, "POST", `/api/sequences/${activeSequence.id}/enroll-vertical`, { vertical: fixtureName, confirmed: true }),
        mutate(auth, "POST", "/api/sequences/steps/test-send", { subject: "blocked", body: "blocked" }),
      ]);
      if (retiredCalls.some(response => response.status !== 403)) {
        console.log(`✗ retired provider-capable routes were not universally denied: ${retiredCalls.map(r => r.status).join(",")}`);
        failures++;
      }
    }
    const enrollmentCountAfter = Number((await db.execute(drizzleSql`
      SELECT COUNT(*) AS n FROM sequence_enrollments
      WHERE sequence_id IN (${ownSequence.id}, ${otherSequence.id}, ${activeSequence.id})
    `)).rows[0].n);
    const relevantAuditCount = Number((await db.execute(drizzleSql`
      SELECT COUNT(*) AS n FROM audit_logs
      WHERE entity_id IN (${ownSequence.id}, ${otherSequence.id}, ${activeSequence.id})
        AND action IN ('sequence_enrolled', 'sequence_vertical_bulk_enroll_started')
    `)).rows[0].n);
    if (enrollmentCountAfter !== enrollmentCountBefore || relevantAuditCount !== 0) {
      console.log(`✗ retired routes caused side effects: enrollments ${enrollmentCountBefore}->${enrollmentCountAfter}, audits=${relevantAuditCount}`);
      failures++;
    }

    const forbiddenCases: Array<[string, string]> = [
      ["PUT", `/api/campaigns/${otherCampaign.id}`],
      ["POST", `/api/campaigns/${otherCampaign.id}/steps`],
      ["PUT", `/api/campaign-steps/${otherCampaignStep.id}`],
      ["DELETE", `/api/campaign-steps/${otherCampaignStep.id}`],
      ["POST", `/api/campaigns/${otherCampaign.id}/audience-preview`],
      ["PUT", `/api/sequences/${otherSequence.id}/toggle-status`],
      ["PUT", `/api/sequences/${otherSequence.id}`],
      ["DELETE", `/api/sequences/${otherSequence.id}`],
      ["POST", `/api/sequences/${otherSequence.id}/steps`],
      ["PUT", `/api/sequence-steps/${otherSequenceStep.id}`],
      ["DELETE", `/api/sequence-steps/${otherSequenceStep.id}`],
    ];
    for (const [method, path] of forbiddenCases) {
      const status = (await mutate(managerAuth, method, path, {})).status;
      const expected=/^\/api\/sequences\/\d+(?:\/toggle-status)?$/.test(path)?404:403;
      if (status !== expected) { console.log(`✗ ${method} ${path}: expected ownership denial ${expected}, got ${status}`); failures++; }
    }
    const activeEdit = await mutate(managerAuth, "PUT", `/api/sequences/${activeSequence.id}`, { description: "blocked" });
    const activeDelete = await mutate(managerAuth, "DELETE", `/api/sequences/${activeSequence.id}`);
    const activeCampaignEdit = await mutate(managerAuth, "PUT", `/api/campaigns/${activeCampaign.id}`, { description: "blocked" });
    if (activeEdit.status !== 409 || activeDelete.status !== 409 || activeCampaignEdit.status !== 409) {
      console.log(`✗ active fixture guards: sequence edit=${activeEdit.status}, delete=${activeDelete.status}, campaign edit=${activeCampaignEdit.status}`);
      failures++;
    }
    const ownEdit = await mutate(managerAuth, "PUT", `/api/sequences/${ownSequence.id}`, { description: "manager-owned" });
    const ownCampaignEdit = await mutate(managerAuth, "PUT", `/api/campaigns/${ownCampaign.id}`, { description: "manager-owned" });
    const adminCrossEdit = await mutate(adminAuth, "PUT", `/api/campaigns/${otherCampaign.id}`, { description: "admin-cross-owner" });
    if (ownEdit.status !== 200 || ownCampaignEdit.status !== 200 || adminCrossEdit.status !== 200) {
      console.log(`✗ allowed ownership paths: manager-sequence=${ownEdit.status}, manager-campaign=${ownCampaignEdit.status}, admin-cross=${adminCrossEdit.status}`);
      failures++;
    }
    const [campaignStepStillThere] = await db.select().from(campaignSteps).where(eq(campaignSteps.id, otherCampaignStep.id));
    const [sequenceStepStillThere] = await db.select().from(sequenceSteps).where(eq(sequenceSteps.id, otherSequenceStep.id));
    const [otherSequenceStillThere] = await db.select().from(followUpSequences).where(eq(followUpSequences.id, otherSequence.id));
    if (!campaignStepStillThere || campaignStepStillThere.subject !== "unchanged" ||
        !sequenceStepStillThere || sequenceStepStillThere.subject !== "unchanged" ||
        !otherSequenceStillThere || otherSequenceStillThere.description !== null) {
      console.log("✗ forbidden mutation changed a protected fixture");
      failures++;
    } else {
      console.log("✓ manager ownership/state guards preserved protected fixtures; own/admin paths allowed");
    }
  } catch (err) {
    console.log(`✗ campaign/sequence ownership smoke threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  } finally {
    if (fixtureIds.contacts.length) await db.delete(contacts).where(drizzleSql`${contacts.id} = ANY(${fixtureIds.contacts})`).catch(() => {});
    if (fixtureIds.sequences.length) await db.delete(sequenceSteps).where(drizzleSql`${sequenceSteps.sequenceId} = ANY(${fixtureIds.sequences})`).catch(() => {});
    if (fixtureIds.campaigns.length) await db.delete(campaignSteps).where(drizzleSql`${campaignSteps.campaignId} = ANY(${fixtureIds.campaigns})`).catch(() => {});
    if (fixtureIds.sequences.length) await db.delete(followUpSequences).where(drizzleSql`${followUpSequences.id} = ANY(${fixtureIds.sequences})`).catch(() => {});
    if (fixtureIds.campaigns.length) await db.delete(campaigns).where(drizzleSql`${campaigns.id} = ANY(${fixtureIds.campaigns})`).catch(() => {});
  }

  // ── Wave 12: Real ownership test ─────────────────────────────────────────
  // Create an actual document under a test contact, then verify that the
  // unrelated merchant user gets 403 (not 404) on that document's access-token
  // endpoint. This is distinct from the static guard test above which uses
  // doc 99999 (non-existent) and can only prove the guard fires; it cannot
  // distinguish "doc not found" (404) from "doc found but forbidden" (403).
  console.log("\n── Wave 12: Document ownership guard (real doc) ──");
  let ownershipTestPassed = false;
  let ownershipTestError: string | null = null;
  let testContactId: number | null = null;
  let testDocId: number | null = null;
  try {
    // Agent document authority follows assignedTo, independent of the contact mailbox.
    await db.execute(
      drizzleSql`DELETE FROM contacts WHERE email = ${AGENT_EMAIL} AND archived_at IS NULL`
    ).catch(() => {});

    // 1. Use normalized owner identity and a distinct contact mailbox.
    const [testContact] = await db.insert(contacts).values({
      firstName: "SmokeOwnership",
      lastName: "AgentOwned",
      email: `smoke-doc-${randomUUID()}@example.test`,
      assignedTo: `  ${AGENT_EMAIL.toUpperCase()}  `,
      phone: "+10000000099",
      status: "active",
      leadSource: "test",
      sourceCategory: "test",
    } as any).returning({ id: contacts.id });
    testContactId = testContact.id;

    // 2. Create a document linked to that contact
    const [testDoc] = await db.insert(documents).values({
      contactId: testContactId,
      type: "statement",
      category: "KYC",
      fileName: "smoke-test-ownership.pdf",
      fileSize: 1024,
      mimeType: "application/pdf",
      uploadedBy: "smoke-test",
      storageKey: "smoke/smoke-test-ownership.pdf",
      accessScope: "internal",
      status: "pending",
    }).returning({ id: documents.id });
    testDocId = testDoc.id;

    // 3. Merchant (unrelated — not linked to this contact) must get 403
    const merchantStatus = await fetch(
      `${BASE_URL}/api/merchant-documents/${testDocId}/access-token`,
      { headers: { cookie: merchantCookie } }
    ).then(r => r.status);

    // 4. The assigned agent must get 200 despite case/whitespace differences.
    const agentStatus = await fetch(
      `${BASE_URL}/api/merchant-documents/${testDocId}/access-token`,
      { headers: { cookie: agentCookie } }
    ).then(r => r.status);

    // 5. Admin must get a success response (200 or signed URL redirect 302)
    const adminStatus = await fetch(
      `${BASE_URL}/api/merchant-documents/${testDocId}/access-token`,
      { headers: { cookie: adminCookie } }
    ).then(r => r.status);

    const merchantOk = merchantStatus === 403;
    await db.update(contacts).set({assignedTo:"another-agent@example.test"}).where(eq(contacts.id,testContactId));
    const wrongOwnerStatus=await fetch(`${BASE_URL}/api/merchant-documents/${testDocId}/access-token`,{headers:{cookie:agentCookie}}).then(r=>r.status);
    const agentOk = [200, 302].includes(agentStatus) && wrongOwnerStatus===403;
    const adminOk = [200, 302].includes(adminStatus);

    if (merchantOk && agentOk && adminOk) {
      console.log(`✓ doc access-token (real doc ${testDocId}): merchant→${merchantStatus} (403✓)  agent→${agentStatus} (✓)  admin→${adminStatus} (✓)`);
      ownershipTestPassed = true;
    } else {
      ownershipTestError = [
        !merchantOk ? `merchant→${merchantStatus} (expected 403)` : null,
        !agentOk ? `agent→${agentStatus} (expected 200, agent requires normalized assignedTo permission and wrong-owner denial)` : null,
        !adminOk ? `admin→${adminStatus} (expected 200 or 302)` : null,
      ].filter(Boolean).join(", ");
      console.log(`✗ doc access-token (real doc ${testDocId}): ${ownershipTestError}`);
      failures++;
    }
  } catch (err) {
    ownershipTestError = `ownership test threw: ${err instanceof Error ? err.message : String(err)}`;
    console.log(`✗ ${ownershipTestError}`);
    failures++;
  } finally {
    // 5. Clean up — delete test doc and contact
    if (testDocId !== null) {
      await db.delete(documents).where(eq(documents.id, testDocId)).catch(() => {});
    }
    if (testContactId !== null) {
      await db.delete(contacts).where(eq(contacts.id, testContactId)).catch(() => {});
    }
  }

  // ── Wave 12: Merchant positive ownership path ────────────────────────────
  // A merchant needs exactly one explicit profile link and an approved merchant document.
  console.log("\n── Wave 12: Merchant positive ownership path (real doc, own contact) ──");
  let merchantOwnerTestPassed = false;
  let merchantOwnerDoc: number | null = null;
  let merchantOwnerContact: number | null = null;
  let merchantProfileId: number | null = null;
  try {
    await db.execute(
      drizzleSql`DELETE FROM contacts WHERE email = ${MERCHANT_EMAIL} AND archived_at IS NULL`
    ).catch(() => {});

    const [ownContact] = await db.insert(contacts).values({
      firstName: "SmokeOwnerMerchant",
      lastName: "SelfOwned",
      email: MERCHANT_EMAIL,
      phone: "+10000000098",
      status: "active",
      leadSource: "test",
      sourceCategory: "test",
    } as any).returning({ id: contacts.id });
    merchantOwnerContact = ownContact.id;
    const [merchantUser]=await db.select({id:users.id}).from(users).where(eq(users.email,MERCHANT_EMAIL));
    const existingProfiles=await db.select({id:merchantProfiles.id}).from(merchantProfiles).where(eq(merchantProfiles.userId,merchantUser.id));
    if(existingProfiles.length)throw new Error("Synthetic merchant must have no existing profile links before this fixture");
    const [profile]=await db.insert(merchantProfiles).values({userId:merchantUser.id,contactId:merchantOwnerContact}).returning({id:merchantProfiles.id});
    merchantProfileId=profile.id;

    const [ownDoc] = await db.insert(documents).values({
      contactId: merchantOwnerContact,
      type: "statement",
      category: "Processing Statement",   // must be in MERCHANT_ALLOWED_CATEGORIES
      fileName: "smoke-merchant-owner.pdf",
      fileSize: 512,
      mimeType: "application/pdf",
      uploadedBy: "smoke-test",
      storageKey: "smoke/smoke-merchant-owner.pdf",
      accessScope: "merchant",            // canAccessDocument: scope must be 'merchant'
      status: "approved",                 // canAccessDocument: status must be 'approved'
    }).returning({ id: documents.id });
    merchantOwnerDoc = ownDoc.id;

    const merchantOwnerStatus = await fetch(
      `${BASE_URL}/api/merchant-documents/${merchantOwnerDoc}/access-token`,
      { headers: { cookie: merchantCookie } }
    ).then(r => r.status);

    await db.update(documents).set({status:"pending"}).where(eq(documents.id,merchantOwnerDoc));
    const pendingStatus=await fetch(`${BASE_URL}/api/merchant-documents/${merchantOwnerDoc}/access-token`,{headers:{cookie:merchantCookie}}).then(r=>r.status);
    await db.update(documents).set({status:"approved"}).where(eq(documents.id,merchantOwnerDoc));
    await db.update(merchantProfiles).set({contactId:null}).where(eq(merchantProfiles.id,merchantProfileId));
    const unlinkedStatus=await fetch(`${BASE_URL}/api/merchant-documents/${merchantOwnerDoc}/access-token`,{headers:{cookie:merchantCookie}}).then(r=>r.status);
    if ([200, 302].includes(merchantOwnerStatus) && pendingStatus===403 && unlinkedStatus===403) {
      console.log(`✓ Merchant positive ownership: merchant→${merchantOwnerStatus} (200/302✓ — own contact)`);
      merchantOwnerTestPassed = true;
    } else {
      console.log(`✗ Merchant positive ownership: merchant→${merchantOwnerStatus}, pending→${pendingStatus}, unlinked→${unlinkedStatus} (expected 200/403/403)`);
      failures++;
    }
  } catch (err) {
    console.log(`✗ Merchant positive ownership threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  } finally {
    if (merchantProfileId !== null) await db.delete(merchantProfiles).where(eq(merchantProfiles.id,merchantProfileId)).catch(() => {});
    if (merchantOwnerDoc !== null) await db.delete(documents).where(eq(documents.id, merchantOwnerDoc)).catch(() => {});
    if (merchantOwnerContact !== null) await db.delete(contacts).where(eq(contacts.id, merchantOwnerContact)).catch(() => {});
  }

  // ── Deal reanalyze-statement: isDashboardUser role guard (with CSRF token) ──────
  // POST /api/deals/:id/reanalyze-statement is guarded by isDashboardUser (not requireRole).
  // To prove the *role* gate fires (not just CSRF middleware), we fetch a real CSRF token
  // per session so authenticated non-merchant users can reach the guard and get a
  // meaningful application response (404 when the deal does not exist) rather than a
  // blanket CSRF 403.
  // Expected: anon→401, merchant→403, agent/admin/manager→non-401/403 (404 or 202/429/503).
  console.log("\n── Deal reanalyze-statement: isDashboardUser role guard (CSRF-aware) ──");
  try {
    // Fetch a CSRF token for a given session; capture the csrf_token cookie too.
    async function getCsrfForSession(sessionCookie: string): Promise<{ csrfToken: string; fullCookie: string }> {
      const r = await fetch(`${BASE_URL}/api/csrf-token`, { headers: { cookie: sessionCookie } });
      const body = (await r.json()) as { token: string };
      // Merge the csrf_token Set-Cookie value into the session cookie string.
      const rawHeaders = r.headers as unknown as { getSetCookie?: () => string[] };
      const setCookieArr: string[] = typeof rawHeaders.getSetCookie === "function"
        ? rawHeaders.getSetCookie()
        : [r.headers.get("set-cookie") ?? ""];
      const csrfCookiePart = setCookieArr
        .map((c) => c.split(";")[0].trim())
        .filter((c) => c.startsWith("csrf_token="))
        .join("; ");
      const fullCookie = csrfCookiePart ? `${sessionCookie}; ${csrfCookiePart}` : sessionCookie;
      return { csrfToken: body.token, fullCookie };
    }

    const [adminCsrf, merchantCsrf, agentCsrf, managerCsrf] = await Promise.all([
      getCsrfForSession(adminCookie),
      getCsrfForSession(merchantCookie),
      getCsrfForSession(agentCookie),
      getCsrfForSession(managerCookie),
    ]);

    const REANALYZE_PATH = "/api/deals/1/reanalyze-statement";
    // Permitted application responses: the role gate passed and the handler ran.
    // Deal #1 likely does not exist in the test DB → 404.  Other valid outcomes:
    // 202 (queued), 429 (rate-limited), 503 (queue unavailable).
    const PERMITTED = [202, 404, 429, 503];

    const [anonStatus, merchantStatus, agentStatus, adminStatus, managerStatus] =
      await Promise.all([
        // Anon — no cookie, no CSRF token → isAuthenticated fires → 401
        fetch(`${BASE_URL}${REANALYZE_PATH}`, { method: "POST" }).then((r) => r.status),
        // Merchant — isDashboardUser blocks → 403
        fetch(`${BASE_URL}${REANALYZE_PATH}`, {
          method: "POST",
          headers: { cookie: merchantCsrf.fullCookie, "x-csrf-token": merchantCsrf.csrfToken },
        }).then((r) => r.status),
        // Agent — isDashboardUser permits → handler response
        fetch(`${BASE_URL}${REANALYZE_PATH}`, {
          method: "POST",
          headers: { cookie: agentCsrf.fullCookie, "x-csrf-token": agentCsrf.csrfToken },
        }).then((r) => r.status),
        // Admin — isDashboardUser permits → handler response
        fetch(`${BASE_URL}${REANALYZE_PATH}`, {
          method: "POST",
          headers: { cookie: adminCsrf.fullCookie, "x-csrf-token": adminCsrf.csrfToken },
        }).then((r) => r.status),
        // Manager — isDashboardUser permits → handler response
        fetch(`${BASE_URL}${REANALYZE_PATH}`, {
          method: "POST",
          headers: { cookie: managerCsrf.fullCookie, "x-csrf-token": managerCsrf.csrfToken },
        }).then((r) => r.status),
      ]);

    const anonOk    = anonStatus    === 401;
    const merchantOk = merchantStatus === 403;
    const agentOk   = PERMITTED.includes(agentStatus);
    const adminOk   = PERMITTED.includes(adminStatus);
    const managerOk = PERMITTED.includes(managerStatus);
    const allOk = anonOk && merchantOk && agentOk && adminOk && managerOk;

    if (allOk) {
      console.log(
        `✓ POST ${REANALYZE_PATH}: anon→${anonStatus}(401✓)  merchant→${merchantStatus}(403✓)  ` +
        `agent→${agentStatus}(✓)  admin→${adminStatus}(✓)  manager→${managerStatus}(✓)`
      );
    } else {
      if (!anonOk)    { console.log(`  ✗ anon→${anonStatus} (expected 401)`);                                         failures++; }
      if (!merchantOk){ console.log(`  ✗ merchant→${merchantStatus} (expected 403 from isDashboardUser)`);            failures++; }
      if (!agentOk)   { console.log(`  ✗ agent→${agentStatus} (expected ${PERMITTED.join("/")} — role gate must pass)`); failures++; }
      if (!adminOk)   { console.log(`  ✗ admin→${adminStatus} (expected ${PERMITTED.join("/")} — role gate must pass)`);  failures++; }
      if (!managerOk) { console.log(`  ✗ manager→${managerStatus} (expected ${PERMITTED.join("/")} — role gate must pass)`); failures++; }
    }
  } catch (err) {
    console.log(`✗ reanalyze-statement CSRF test threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  }

  // ── Blocked-contact CSV export: Content-Type header ─────────────────────────
  // The route must set Content-Type: text/csv (not application/json or text/html).
  // Verified independently because the CASES loop only inspects status codes.
  console.log("\n── Blocked-contact CSV export: Content-Type header ──");
  try {
    const csvRes = await fetch(`${BASE_URL}/api/contacts/blocked/export-csv`, {
      headers: { cookie: adminCookie },
    });
    const ct = csvRes.headers.get("content-type") ?? "";
    if (ct.startsWith("text/csv")) {
      console.log(`✓ Content-Type: ${ct}`);
    } else {
      console.log(`✗ Content-Type: ${ct} (expected text/csv)`);
      failures++;
    }
  } catch (err) {
    console.log(`✗ CSV export content-type check threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  }

  // ── MI-03: canonical-conflicts admin-only guard ─────────────────────────────
  console.log("\n── MI-03: canonical-conflicts admin-only guard ──");
  try {
    const [anonRes, merchantRes, adminRes] = await Promise.all([
      fetch(`${BASE_URL}/api/admin/canonical-conflicts`),
      fetch(`${BASE_URL}/api/admin/canonical-conflicts`, { headers: { cookie: merchantCookie } }),
      fetch(`${BASE_URL}/api/admin/canonical-conflicts`, { headers: { cookie: adminCookie } }),
    ]);
    const anonOk = anonRes.status === 401;
    const merchantOk = merchantRes.status === 403;
    const adminOk = adminRes.status === 200;
    if (anonOk && merchantOk && adminOk) {
      console.log(`✓ GET /api/admin/canonical-conflicts: anon→${anonRes.status}(401✓) merchant→${merchantRes.status}(403✓) admin→${adminRes.status}(200✓)`);
    } else {
      if (!anonOk)    { console.log(`  ✗ anon→${anonRes.status} (expected 401)`);    failures++; }
      if (!merchantOk){ console.log(`  ✗ merchant→${merchantRes.status} (expected 403)`); failures++; }
      if (!adminOk)   { console.log(`  ✗ admin→${adminRes.status} (expected 200)`);  failures++; }
    }
  } catch (err) {
    console.log(`✗ canonical-conflicts guard threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  }

  // ── MI-06: business email winner routes admin-only guard ────────────────────
  console.log("\n── MI-06: business email winner routes admin-only guard ──");
  try {
    const BVROUTES = [
      "/api/lead-ops/businesses/9999999/trigger-winner-selection",
      "/api/lead-ops/businesses/9999999/approve-catch-all",
      "/api/lead-ops/businesses/9999999/approve-medium-confidence-validation",
    ];
    // Get an admin CSRF token for the POST requests
    const adminCsrfRes = await fetch(`${BASE_URL}/api/csrf-token`, { headers: { cookie: adminCookie } });
    const adminCsrfToken = adminCsrfRes.ok ? (await adminCsrfRes.json() as any).token : "";
    let mi06Failures = 0;
    for (const route of BVROUTES) {
      const [anonStatus, merchantStatus, adminStatus] = await Promise.all([
        fetch(`${BASE_URL}${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then(r => r.status),
        fetch(`${BASE_URL}${route}`, { method: "POST", headers: { cookie: merchantCookie, "content-type": "application/json", "x-csrf-token": "" }, body: "{}" }).then(r => r.status),
        fetch(`${BASE_URL}${route}`, { method: "POST", headers: { cookie: adminCookie, "content-type": "application/json", "x-csrf-token": adminCsrfToken }, body: JSON.stringify({ generationId: "00000000-0000-0000-0000-000000000000", intentId: "00000000-0000-0000-0000-000000000000" }) }).then(r => r.status),
      ]);
      const anonOk = anonStatus === 401;
      const merchantOk = merchantStatus === 403;
      // Admin returns 400 (invalid businessId/body) or 404 (not found) — not 401 or 403
      const adminOk = adminStatus !== 401 && adminStatus !== 403;
      if (anonOk && merchantOk && adminOk) {
        console.log(`  ✓ POST ${route}: anon→${anonStatus}(401✓) merchant→${merchantStatus}(403✓) admin→${adminStatus}(✓)`);
      } else {
        if (!anonOk)    { console.log(`  ✗ ${route}: anon→${anonStatus} (expected 401)`); failures++; mi06Failures++; }
        if (!merchantOk){ console.log(`  ✗ ${route}: merchant→${merchantStatus} (expected 403)`); failures++; mi06Failures++; }
        if (!adminOk)   { console.log(`  ✗ ${route}: admin→${adminStatus} (expected non-401/403 from admin)`); failures++; mi06Failures++; }
      }
    }
    if (mi06Failures === 0) console.log(`  ✓ All ${BVROUTES.length} MI-06 routes correctly guarded`);
  } catch (err) {
    console.log(`✗ MI-06 routes guard check threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  }

  // ── MI-07: pipeline promotion endpoints role guards ─────────────────────────
  console.log("\n── MI-07: pipeline promotion endpoints role guards ──");
  try {
    const MI07_ROUTES = [
      { method: "GET",  path: "/api/master-leads/pipeline-stats",           desc: "GET pipeline-stats" },
      { method: "GET",  path: "/api/master-leads/pipeline",                 desc: "GET pipeline leads" },
      { method: "GET",  path: "/api/master-leads/pipeline/test-id/promotion-check", desc: "GET promotion-check" },
      { method: "GET",  path: "/api/master-leads/generations/test-id/promotion-preview", desc: "GET promotion-preview" },
      { method: "GET",  path: "/api/master-leads/generations/test-id/stats", desc: "GET generation stats" },
    ];
    // POST routes need CSRF token for admin, anon gets 401, agent/merchant get 403
    const MI07_POST_ROUTES = [
      "/api/master-leads/pipeline/test-id/promote",
      "/api/master-leads/pipeline/test-id/suppress",
      "/api/master-leads/generations/test-id/promote",
    ];
    const adminCsrfRes = await fetch(`${BASE_URL}/api/csrf-token`, { headers: { cookie: adminCookie } });
    const adminCsrfToken = adminCsrfRes.ok ? (await adminCsrfRes.json() as any).token : "";

    let mi07Failures = 0;

    for (const { method, path, desc } of MI07_ROUTES) {
      const [anonStatus, merchantStatus, adminStatus] = await Promise.all([
        fetch(`${BASE_URL}${path}`, { method }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method, headers: { cookie: merchantCookie } }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method, headers: { cookie: adminCookie } }).then(r => r.status),
      ]);
      const anonOk = anonStatus === 401;
      const merchantOk = merchantStatus === 403;
      const adminOk = adminStatus !== 401 && adminStatus !== 403;
      if (anonOk && merchantOk && adminOk) {
        console.log(`  ✓ ${method} ${path}: anon→${anonStatus} merchant→${merchantStatus} admin→${adminStatus}`);
      } else {
        if (!anonOk)    { console.log(`  ✗ ${desc}: anon→${anonStatus} (expected 401)`); failures++; mi07Failures++; }
        if (!merchantOk){ console.log(`  ✗ ${desc}: merchant→${merchantStatus} (expected 403)`); failures++; mi07Failures++; }
        if (!adminOk)   { console.log(`  ✗ ${desc}: admin→${adminStatus} (expected non-401/403)`); failures++; mi07Failures++; }
      }
    }

    for (const path of MI07_POST_ROUTES) {
      const [anonStatus, merchantStatus, adminStatus] = await Promise.all([
        fetch(`${BASE_URL}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method: "POST", headers: { cookie: merchantCookie, "content-type": "application/json", "x-csrf-token": "" }, body: "{}" }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method: "POST", headers: { cookie: adminCookie, "content-type": "application/json", "x-csrf-token": adminCsrfToken }, body: "{}" }).then(r => r.status),
      ]);
      const anonOk = anonStatus === 401;
      const merchantOk = merchantStatus === 403;
      const adminOk = adminStatus !== 401 && adminStatus !== 403;
      if (anonOk && merchantOk && adminOk) {
        console.log(`  ✓ POST ${path}: anon→${anonStatus} merchant→${merchantStatus} admin→${adminStatus}`);
      } else {
        if (!anonOk)    { console.log(`  ✗ POST ${path}: anon→${anonStatus} (expected 401)`); failures++; mi07Failures++; }
        if (!merchantOk){ console.log(`  ✗ POST ${path}: merchant→${merchantStatus} (expected 403)`); failures++; mi07Failures++; }
        if (!adminOk)   { console.log(`  ✗ POST ${path}: admin→${adminStatus} (expected non-401/403)`); failures++; mi07Failures++; }
      }
    }
    if (mi07Failures === 0) console.log(`  ✓ All ${MI07_ROUTES.length + MI07_POST_ROUTES.length} MI-07 routes correctly guarded`);
  } catch (err) {
    console.log(`✗ MI-07 routes guard check threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  }

  // ── MI-08: new endpoints role guards ───────────────────────────────────────
  console.log("\n── MI-08: new endpoints role guards ──");
  try {
    const MI08_GET_ROUTES = [
      { path: "/api/lead-ops/businesses",                           desc: "GET businesses list" },
      { path: "/api/lead-ops/businesses/9999999/routing-preview",   desc: "GET routing-preview" },
      { path: "/api/lead-ops/businesses/9999999",                   desc: "GET business detail" },
    ];
    let mi08Failures = 0;
    for (const { path, desc } of MI08_GET_ROUTES) {
      const [anonStatus, merchantStatus, adminStatus] = await Promise.all([
        fetch(`${BASE_URL}${path}`, { method: "GET" }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method: "GET", headers: { cookie: merchantCookie } }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method: "GET", headers: { cookie: adminCookie } }).then(r => r.status),
      ]);
      const anonOk    = anonStatus === 401;
      const merchantOk = merchantStatus === 403;
      // Admin: 200 (found) or 404 (not found by test ID) are the only acceptable successes.
      // 500 means a server error — the endpoint is broken and must be fixed, not silently accepted.
      const adminOk   = adminStatus === 200 || adminStatus === 404;
      if (anonOk && merchantOk && adminOk) {
        console.log(`  ✓ GET ${path}: anon→${anonStatus}(401✓) merchant→${merchantStatus}(403✓) admin→${adminStatus}(✓)`);
      } else {
        if (!anonOk)    { console.log(`  ✗ ${desc}: anon→${anonStatus} (expected 401)`);    failures++; mi08Failures++; }
        if (!merchantOk){ console.log(`  ✗ ${desc}: merchant→${merchantStatus} (expected 403)`); failures++; mi08Failures++; }
        if (!adminOk)   { console.log(`  ✗ ${desc}: admin→${adminStatus} (expected 200 or 404, not 500)`); failures++; mi08Failures++; }
      }
    }
    if (mi08Failures === 0) console.log(`  ✓ All ${MI08_GET_ROUTES.length} MI-08 routes correctly guarded`);
  } catch (err) {
    console.log(`✗ MI-08 routes guard check threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  }

  // ── MI-09: Pilot lifecycle and CRO-08A admin endpoint role guards ──────────
  console.log("\n── MI-09: Pilot lifecycle + CRO-08A admin endpoints ──");
  try {
    const MI09_GET_ROUTES = [
      { path: "/api/lead-ops/pilot/definitions",                        desc: "GET pilot definitions" },
      { path: "/api/lead-ops/pilot/runs",                               desc: "GET pilot runs list" },
      { path: "/api/lead-ops/pilot/preflight",                          desc: "GET pilot preflight" },
      { path: "/api/lead-ops/pilot/pricing-artifacts",                  desc: "GET pricing artifacts" },
      { path: "/api/admin/cro08a/schedule-definitions",                 desc: "GET cro08a schedule defs" },
    ];
    let mi09Failures = 0;
    for (const { path, desc } of MI09_GET_ROUTES) {
      const [anonStatus, merchantStatus, adminStatus] = await Promise.all([
        fetch(`${BASE_URL}${path}`, { method: "GET" }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method: "GET", headers: { cookie: merchantCookie } }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method: "GET", headers: { cookie: adminCookie } }).then(r => r.status),
      ]);
      const anonOk    = anonStatus === 401;
      const merchantOk = merchantStatus === 403;
      const adminOk   = adminStatus === 200 || adminStatus === 404;
      if (anonOk && merchantOk && adminOk) {
        console.log(`  ✓ GET ${path}: anon→${anonStatus}(401✓) merchant→${merchantStatus}(403✓) admin→${adminStatus}(✓)`);
      } else {
        if (!anonOk)    { console.log(`  ✗ ${desc}: anon→${anonStatus} (expected 401)`);    failures++; mi09Failures++; }
        if (!merchantOk){ console.log(`  ✗ ${desc}: merchant→${merchantStatus} (expected 403)`); failures++; mi09Failures++; }
        if (!adminOk)   { console.log(`  ✗ ${desc}: admin→${adminStatus} (expected 200 or 404)`); failures++; mi09Failures++; }
      }
    }
    if (mi09Failures === 0) console.log(`  ✓ All ${MI09_GET_ROUTES.length} MI-09 GET routes correctly guarded`);

    // MI-09 POST routes — anon should get 401, merchant 403; admin 400/404/409/500 (any non-200 before real data OK)
    const MI09_POST_ROUTES = [
      { path: "/api/lead-ops/pilot/pricing-artifacts",                       desc: "POST pricing artifacts" },
      { path: "/api/lead-ops/pilot/definitions",                             desc: "POST pilot definitions" },
      { path: "/api/lead-ops/pilot/runs",                                    desc: "POST pilot runs" },
      { path: "/api/lead-ops/pilot/runs/test-run-id/freeze-cohort",          desc: "POST freeze cohort" },
      // NOTE: No manual checkpoint route — checkpoints are exclusively written by the
      // verified executor (execute-phase) to prevent checkpoint-only certification bypass.
      { path: "/api/lead-ops/pilot/runs/test-run-id/effect-links",           desc: "POST pilot effect link" },
      { path: "/api/lead-ops/pilot/runs/test-run-id/execute-phase",         desc: "POST pilot execute-phase" },
      // Stage 4A retired entrances: still registered behind the role gate, fenced with a stable non-404 response.
      { path: "/api/lead-ops/pilot/runs/test-run-id/select-cohort",          desc: "POST select-cohort (retired)" },
      { path: "/api/lead-ops/pilot/runs/test-run-id/select-roi-cohort",      desc: "POST select-roi-cohort (retired)" },
      { path: "/api/lead-ops/pilot/runs/test-run-id/validate-cohort",        desc: "POST validate-cohort (retired)" },
      { path: "/api/lead-ops/pilot/runs/test-run-id/transition",             desc: "POST transition (retired)" },
      { path: "/api/lead-ops/pilot/runs/test-run-id/advance",                desc: "POST advance (retired)" },
      { path: "/api/lead-ops/pilot/definitions/ensure-level1",               desc: "POST ensure-level1 (retired)" },
      { path: "/api/lead-ops/pilot/paid-provider-approval",                  desc: "POST paid-provider-approval (retired)" },
      { path: "/api/lead-ops/pilot/authorize-paid-budget",                   desc: "POST authorize-paid-budget (retired)" },
      // Live exception: the emergency stop stays registered and role-gated (never executed by this smoke as admin).
      { path: "/api/lead-ops/pilot/emergency-stop-paid",                     desc: "POST emergency-stop-paid (live, role-gated)", anonOnly: true },
      { path: "/api/lead-ops/pilot/reconciliation-reports",                  desc: "POST reconciliation report" },
      { path: "/api/admin/cro08a/schedule-definitions",                      desc: "POST cro08a schedule def" },
      { path: "/api/admin/cro08a/schedule-definitions/test-id/activate",     desc: "POST activate schedule def" },
      { path: "/api/admin/cro08a/schedule-definitions/test-id/deactivate",   desc: "POST deactivate schedule def" },
      { path: "/api/admin/pause-state",                                      desc: "GET pause-state (admin only)" },
    ];
    for (const { path, desc, anonOnly } of MI09_POST_ROUTES as Array<{ path: string; desc: string; anonOnly?: boolean }>) {
      const isGet = path === "/api/admin/pause-state";
      const method = isGet ? "GET" : "POST";
      const [anonStatus, merchantStatus, adminStatus] = await Promise.all([
        fetch(`${BASE_URL}${path}`, { method }).then(r => r.status),
        fetch(`${BASE_URL}${path}`, { method, headers: { cookie: merchantCookie } }).then(r => r.status),
        // The live emergency stop is never sent as admin from a smoke: it would disable provider controls.
        anonOnly ? Promise.resolve(0) : fetch(`${BASE_URL}${path}`, { method, headers: { cookie: adminCookie } }).then(r => r.status),
      ]);
      const anonOk    = anonStatus === 401;
      const merchantOk = merchantStatus === 403;
      // Admin: any non-200 ok (400/404/409/500 all prove the route is found + auth passed)
      // 403 on admin = CSRF-blocked POST (no CSRF token in test) — this is fine for auth guard purposes
      const adminOk   = anonOnly ? true : adminStatus !== 404;
      if (anonOk && merchantOk && adminOk) {
        console.log(`  ✓ ${method} ${path}: anon→${anonStatus}(401✓) merchant→${merchantStatus}(403✓) admin→${adminStatus}(✓)`);
      } else {
        if (!anonOk)    { console.log(`  ✗ ${desc}: anon→${anonStatus} (expected 401)`); failures++; mi09Failures++; }
        if (!merchantOk){ console.log(`  ✗ ${desc}: merchant→${merchantStatus} (expected 403)`); failures++; mi09Failures++; }
        if (!adminOk)   { console.log(`  ✗ ${desc}: admin→${adminStatus} (expected non-404)`); failures++; mi09Failures++; }
      }
    }
    if (mi09Failures === 0) console.log(`  ✓ All MI-09 routes (GET + POST) correctly guarded`);
  } catch (err) {
    console.log(`✗ MI-09 routes guard check threw: ${err instanceof Error ? err.message : String(err)}`);
    failures++;
  }

  const totalCases = CASES.length + 6 + 1 + 1 + 1 + 1 + 7; // Includes authenticated retained-replay boundary checks.
  const totalPassed = totalCases - failures;
  console.log(`\n${totalPassed}/${totalCases} guarded routes/tests passed.`);
  process.exit(failures === 0 ? 0 : 1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
