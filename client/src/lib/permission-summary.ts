/** Turns the server's own list of guarded addresses into "who can use what" for a person who runs the business, not the server. */
export const STAFF_ROLES = ["admin", "manager", "agent"] as const;
export type StaffRole = typeof STAFF_ROLES[number];
export type AreaAccess = "Everything" | "Most" | "Some" | "Almost none" | "View only" | "No access";
export type Rule = { method: string; path: string; access?: string; requiredRoles: string[] };

const AREAS: ReadonlyArray<readonly [id: string, name: string, prefixes: readonly string[]]> = [
  ["records", "Contacts and companies", ["contacts", "companies", "businesses", "contact-companies", "records", "notes", "comments", "relationships", "collaborations"]],
  ["sales", "Deals and pipeline", ["deals", "deal-competitors", "pipeline-stages", "statement-reviews", "co-branded-proposals", "rate-reviews"]],
  ["work", "Tasks, calls and calendar", ["tasks", "appointments", "calendar-events", "call-logs", "call-follow-ups", "my-day"]],
  ["inbox", "Inbox and messages", ["inbox", "live-chat", "email-logs", "sms-inbox", "tickets", "rfis", "message-drafts"]],
  ["outreach", "Prospecting and outreach", ["prospects", "lead-ops", "outreach-queue", "scheduled-discovery", "csv-imports", "enrichment-jobs", "prospect-lists"]],
  ["marketing", "Campaigns and sequences", ["campaigns", "sequences", "sequence-enrollments", "message-templates", "review-requests"]],
  ["partners", "Partners", ["partners", "partner-applications", "partner-introductions", "referrals"]],
  ["merchants", "Merchants and onboarding", ["portfolio", "boarding", "underwriting", "chargebacks", "equipment-orders", "onboarding-board", "churn-scores"]],
  ["finance", "Finance and residuals", ["residuals", "residual-reports", "revenue", "finance-review", "payouts"]],
  ["reports", "Reports", ["analytics", "department-reports", "forecasting", "kpi", "leaderboard", "reporting", "executive"]],
  ["automation", "Automation rules", ["workflows", "workflow-runs", "stage-rules", "handoff-rules"]],
  ["settings", "Users, settings and audit", ["admin", "activation", "audit-logs", "system", "data-requests", "agents"]],
];

function level(rules: readonly Rule[], role: StaffRole): AreaAccess {
  const allowed = rules.filter(rule => rule.requiredRoles.includes(role));
  if (!allowed.length) return "No access";
  if (allowed.length === rules.length) return "Everything";
  if (allowed.every(rule => rule.method === "GET")) return "View only";
  const share = allowed.length / rules.length;
  return share >= 0.75 ? "Most" : share < 0.05 ? "Almost none" : "Some";
}

/** Counts only addresses the server limits by role; the rest check the person or the record instead, so a role word would mislead. */
export function accessByArea(routes: readonly Rule[]) {
  return AREAS.map(([id, name, prefixes]) => {
    const rules = routes.filter(rule => rule.access === "role" && prefixes.includes(rule.path.split("/")[2] ?? ""));
    return { id, name, rules, access: Object.fromEntries(STAFF_ROLES.map(role => [role, level(rules, role)])) as Record<StaffRole, AreaAccess> };
  }).filter(area => area.rules.length);
}

const VERB: Record<string, string> = { GET: "See", POST: "Add or run", PUT: "Change", PATCH: "Change", DELETE: "Delete" };
/** "/api/contacts/:id/merge-preview" reads as "contacts: merge preview". The last ids say nothing to a reader. */
function subject(path: string): string {
  const words = path.split("/").slice(2).filter(part => part && !/^[:*(]/.test(part)).map(part => part.replace(/[-_]/g, " "));
  return words.length > 1 ? `${words[0]}: ${words.slice(1).join(", ")}` : words[0] ?? path;
}

/** The exact list behind a word such as "Most": what the role can do here and what it cannot. */
export function accessDetail(rules: readonly Rule[], role: StaffRole) {
  const list = (allowed: boolean) => [...new Set(rules.filter(rule => rule.requiredRoles.includes(role) === allowed).map(rule => `${VERB[rule.method] ?? rule.method} ${subject(rule.path)}`))].sort();
  const can = list(true), cannot = list(false).filter(item => !can.includes(item));
  return { can, cannot };
}
