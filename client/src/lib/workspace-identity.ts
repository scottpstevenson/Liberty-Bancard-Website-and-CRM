/**
 * One name for "where am I" in the employee workspace (Phase 6 R09).
 *
 * The thirteen workspaces own the area names. This module maps a route (path, plus the query keys that select a tab or a
 * record) to: the selected area, the page's own heading, the selected tab and, for record routes, the kind of record. The
 * shell header, the breadcrumb and the Contact Back control all read it, so they cannot disagree.
 *
 * Pure data and string functions: it reads no state, grants no access (route wrappers and server authorization are
 * unchanged, and an area a role does not have is never named for it), and invents no names. A path or tab that is not
 * registered contributes nothing to the trail rather than a guessed label. Page headings and tab labels below are the text
 * those pages already render; scripts/test-phase6-workspace-identity.ts compares them with the page sources so they cannot
 * drift apart.
 */
import { intakeViewLabels } from "./crm-destination-state";
import { activeDestination, libertyNavigation } from "./liberty-navigation";
import type { SidebarRole } from "./employee-sidebar";

export interface WorkspaceCrumb { label: string; href: string | null }
export interface WorkspaceIdentity {
  areaId: string;
  /** The sidebar entry's label: the selected area. */
  areaLabel: string;
  /** The heading the page itself renders (equal to the area label when the page only hosts tabs). */
  pageTitle: string;
  tabLabel: string | null;
  /** What kind of single record is open, when the route opens one. */
  recordLabel: string | null;
  /** Area, page, tab, record: consecutive duplicates removed, last item is the current page and has no link. */
  crumbs: WorkspaceCrumb[];
}

interface PageRule {
  /** Page heading text as rendered; omitted for pages that only host tabs. */
  page?: string;
  tabParam?: string;
  tabs?: Readonly<Record<string, string>>;
}

/** Heading text of each landing page and the labels of its tabs, per path. Keys are exact paths. */
export const PAGE_RULES: Readonly<Record<string, PageRule>> = {
  "/dashboard/intake": { page: "Submissions", tabParam: "tab", tabs: intakeViewLabels },
  "/dashboard": { page: "Home" },
  "/dashboard/my-day": { page: "My day" },
  "/dashboard/contacts": { page: "Contacts" },
  "/dashboard/contacts-leads": { tabParam: "tab", tabs: { people: "Contacts", leads: "Leads", companies:"Companies", directory:"Directory" } },
  "/dashboard/pipeline": { page: "Pipeline" },
  "/dashboard/comms-hub": { page: "Inbox" },
  "/dashboard/tasks-appointments": { page: "Work", tabParam: "tab", tabs: { tasks: "Tasks", calendar: "Calendar" } },
  "/dashboard/portfolio": { page: "Accounts" },
  "/dashboard/lead-ops": {
    page: "Lead operations", tabParam: "tab",
    tabs: {
      businesses: "Businesses", prospects: "Source prospects", imports: "Imports", staging: "Imported leads", sources: "Public records",
      census: "Qualification check", intelligence: "Intelligence", quality: "Data quality", pipeline: "Inbound requests", sfp: "South Florida prospecting",
      "provider-results": "Paid lookup results", pilot: "Past pilot", health: "Enrichment health", canonical: "Enrichment progress",
    },
  },
  "/dashboard/outreach-queue": { page: "Ready for outreach" },
  "/dashboard/outbound-center": {
    page: "Campaigns", tabParam: "tab",
    tabs: { command: "Counts and signatures", campaigns: "Campaigns", release: "Review and release", sequences: "Sequences", governance: "Approvals", prospects: "Re-engagement", analytics: "Results" },
  },
  "/dashboard/finance": {page:"Finance",tabParam:"financialTab",tabs:{revenue:"Revenue",forecasting:"Forecast","terminal-roi":"Terminal payback"}},
  "/dashboard/reporting": {
    page: "Reports", tabParam: "tab",
    tabs: { movement: "Opportunity movement", overview: "Overview", growth: "Growth metrics", "win-loss": "Win/Loss", "outreach-analytics": "Outreach", operations: "Operations" },
  },
  "/dashboard/my-earnings": { page: "My earnings" },
  "/dashboard/admin-hub": {
    page: "Settings", tabParam: "tab",
    tabs: {
      users: "People", permissions: "Permissions", "audit-log": "Audit log", consent: "Consent history", pci: "PCI self-assessment",
      agents: "People", integrations: "Integrations", ghl: "GoHighLevel", "info-flow": "Information flow",
      "gate-result": "Checks before an update", automations: "Background jobs",
    },
  },
  "/dashboard/knowledge-base": { page: "Knowledge base" },
  // The old readiness address opens the Sending page.
  "/dashboard/outbound-readiness": { page: "Sending" },
};

const idSegment = "[A-Za-z0-9_-]{1,64}";
const RECORD_ROUTES: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: new RegExp(`^/dashboard/contacts/${idSegment}$`), label: "Contact" },
  { pattern: new RegExp(`^/dashboard/companies/${idSegment}$`), label: "Company" },
];

/** A single-record page that carries its own heading and Back control (a contact or company). */
export function isRecordPath(path: string): boolean {
  return RECORD_ROUTES.some(route => route.pattern.test(path));
}

const slug = /^[a-z0-9-]{1,40}$/;
const positiveId = /^[1-9][0-9]{0,9}$/;
const requestRef = /^[A-Fa-f0-9]{8}$/;

function splitLocation(location: string): { path: string; params: URLSearchParams } {
  const withoutHash = location.split("#")[0];
  const at = withoutHash.indexOf("?");
  const path = at === -1 ? withoutHash : withoutHash.slice(0, at);
  return { path: path.length > 1 ? path.replace(/\/+$/, "") : path, params: new URLSearchParams(at === -1 ? "" : withoutHash.slice(at + 1)) };
}

/** A query key must appear exactly once to select anything; repeated or conflicting keys select nothing. */
function single(params: URLSearchParams, key: string): string | null {
  const values = params.getAll(key);
  return values.length === 1 ? values[0] : null;
}

/**
 * Identity of the route for an employee role, or null when the role has no employee shell or the route belongs to no
 * sidebar area (the caller keeps its existing label for those routes).
 */
export function resolveWorkspaceIdentity(role: string, location: string): WorkspaceIdentity | null {
  if (role !== "admin" && role !== "manager" && role !== "agent") return null;
  const { path, params } = splitLocation(location);
  const destination=activeDestination(role,path,params.toString());
  const area=libertyNavigation(role).find(entry=>entry.name===destination.area);
  if (!area) return null;
  const areaLabel=area.name;
  const areaId=areaLabel.toLowerCase();
  const item=area.items[0];

  const record = RECORD_ROUTES.find(route => route.pattern.test(path)) ?? null;
  const rule = PAGE_RULES[path];
  // The menu decides the name wherever it has one, so the menu, the heading and the breadcrumb stay the same.
  const inside = destination.inside==="Review and release"&&role!=="admin" ? undefined : destination.inside;
  const named=Boolean(destination.label||inside);
  const pageTitle = inside ?? (destination.label || (rule?.page ?? areaLabel));
  let tabLabel: string | null = null;
  let tabHref: string | null = null;
  if (rule?.tabParam && rule.tabs) {
    const selected = single(params, rule.tabParam);
    const adminRelease = path === "/dashboard/outbound-center" && selected === "release";
    if (selected && (!adminRelease || role === "admin") && slug.test(selected) && Object.prototype.hasOwnProperty.call(rule.tabs, selected)) {
      tabLabel = rule.tabs[selected];
      tabHref = `${path}?${rule.tabParam}=${selected}`;
    }
  }
  if(path==="/dashboard/finance" && (!params.has("financialTab") || single(params,"financialTab")==="revenue")){
    const view=single(params,"revenueView");
    const held=view==="reconcile"||view==="history" ? ["Processor statements","reconcile"] : view==="payouts" ? ["Payouts","payouts"] : null;
    if(held){tabLabel=held[0];tabHref=`/dashboard/finance?financialTab=revenue&revenueView=${held[1]}`;}
  }
  if(path==="/dashboard/reporting" && single(params,"tab")==="growth" && single(params,"growthView")==="conversion-funnel"){
    tabLabel="Conversion funnel";tabHref="/dashboard/reporting?tab=growth&growthView=conversion-funnel";
  }
  let recordLabel: string | null = record?.label ?? null;
  if (!recordLabel && path === "/dashboard/pipeline") {
    const deal = single(params, "id") ?? single(params, "dealId");
    if (deal && positiveId.test(deal)) recordLabel = "Deal";
  }
  if (!recordLabel && path === "/dashboard/tasks-appointments") {
    const task = single(params, "taskId");
    if (task && positiveId.test(task)) recordLabel = "Task";
  }
  if (!recordLabel && path === "/dashboard/lead-ops" && single(params, "tab") === "pipeline") {
    const ref = single(params, "ref");
    if (ref && requestRef.test(ref)) recordLabel = "Request";
  }

  const trail: Array<{ label: string; href: string | null }> = [{ label: areaLabel, href: item.href }];
  if (named) {
    if (destination.label) trail.push({ label: destination.label, href: destination.href });
    if (inside) trail.push({ label: inside, href: tabHref && inside === tabLabel ? tabHref : path });
    // Views the menu does not list still say which one is open.
    if (tabHref?.includes("growthView=") || (path === "/dashboard/intake" && tabLabel)) trail.push({ label: tabLabel!, href: tabHref });
  } else {
    if (rule?.page) trail.push({ label: rule.page, href: path });
    if (tabLabel) trail.push({ label: tabLabel, href: tabHref });
  }
  if (recordLabel) trail.push({ label: recordLabel, href: null });
  const crumbs: WorkspaceCrumb[] = [];
  for (const crumb of trail) {
    if (crumbs.length && crumbs[crumbs.length - 1].label === crumb.label) continue;
    crumbs.push(crumb);
  }
  const last = crumbs[crumbs.length - 1];
  last.href = null;
  return { areaId, areaLabel, pageTitle, tabLabel, recordLabel, crumbs };
}

export type { SidebarRole };
