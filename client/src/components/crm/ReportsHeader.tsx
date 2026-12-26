import { Link, useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { destinationUrl, funnelFilterKeys, preserveRevenueFilters, revenueFilterKeys, safeContextKeys, safeParams } from "@/lib/crm-destination-state";
import { CrmPageHeader } from "./CrmPresentation";
import { ViewSelect } from "./ViewSelect";

type Report = { value: string; label: string; testId?: string; adminOnly?: boolean };
/** The five reports. Sales and Marketing hold more than one page, shown as a quieter row underneath. */
const REPORTS: ReadonlyArray<{ label: string; testId: string; pages: ReadonlyArray<Report> }> = [
  { label: "This week", testId: "tab-reporting-week", pages: [{ value: "executive", label: "This week" }] },
  { label: "Sales", testId: "tab-reporting-sales-area", pages: [
    { value: "overview", label: "Overview", testId: "tab-reporting-overview" },
    { value: "movement", label: "Opportunity movement", testId: "tab-reporting-movement" },
    { value: "win-loss", label: "Win/Loss", testId: "tab-reporting-win-loss" }] },
  { label: "Marketing", testId: "tab-reporting-marketing", pages: [
    { value: "growth", label: "Growth metrics", testId: "tab-reporting-growth" },
    { value: "conversion-funnel", label: "Conversion funnel", testId: "tab-reporting-conversion-funnel" },
    { value: "outreach-analytics", label: "Outreach", testId: "tab-reporting-outreach" },
    { value: "sequence-report", label: "Sequence report", testId: "tab-reporting-sequences", adminOnly: true }] },
  { label: "Operations", testId: "tab-reporting-operations", pages: [{ value: "operations", label: "Operations" }] },
  { label: "Team", testId: "tab-reporting-team", pages: [{ value: "leaderboard", label: "Team" }] },
];
const OWN_PAGE = new Set(["executive", "sequence-report", "leaderboard"]);
export type ReportPage = "executive" | "overview" | "movement" | "win-loss" | "growth" | "conversion-funnel" | "outreach-analytics" | "sequence-report" | "operations" | "leaderboard";

/** Address of one report. Filters already chosen on the reporting page are kept while moving between its reports. */
export function reportHref(value: string, path = "", search = "", hash = ""): string {
  if (OWN_PAGE.has(value)) return `/dashboard/${value}`;
  const from = path === "/dashboard/reporting" ? search : "";
  const params = safeParams(from, [...safeContextKeys, "movementFrom", "movementFromInstant", "movementToInstant", "movementTo", "movementOwner", "movementStage", "movementPipeline", "outreachView", "outreachExperiment", ...funnelFilterKeys, ...revenueFilterKeys]);
  preserveRevenueFilters(from, params);
  params.set("tab", value === "conversion-funnel" ? "growth" : value);
  if (value === "growth") params.set("growthView", "channel-kpis");
  if (value === "conversion-funnel") params.set("growthView", "conversion-funnel");
  return destinationUrl("/dashboard/reporting", params, from ? hash : "");
}

/** Title and report picker shared by every report, so the way to the other reports is always in the same place. */
export function ReportsHeader({ current }: { current: ReportPage }) {
  const { user } = useAuth();
  const [path, navigate] = useLocation();
  const search = useSearch();
  const href = (value: string) => reportHref(value, path, search, typeof window === "undefined" ? "" : window.location.hash);
  const areas = REPORTS.map(area => ({ ...area, pages: area.pages.filter(page => !page.adminOnly || user?.role === "admin" || page.value === current) }));
  const open = areas.find(area => area.pages.some(page => page.value === current));
  return <>
    <CrmPageHeader title="Reports" />
    <ViewSelect label="Report" testId="select-report" value={current} onChange={value => navigate(href(value))}
      options={areas.flatMap(area => area.pages.map(page => ({ value: page.value, label: page.label, group: area.pages.length > 1 ? area.label : undefined })))} />
    <div className="space-y-2">
      <nav aria-label="Reports" className="liberty-tabs liberty-tabs-wide !px-0">
        {areas.map(area => <Link key={area.label} href={href(area === open ? current : area.pages[0].value)} data-testid={area.testId}
          aria-current={area !== open ? undefined : area.pages[0].value === current ? "page" : "true"}>{area.label}</Link>)}
      </nav>
      {open && open.pages.length > 1 && <nav aria-label={`${open.label} reports`} className="liberty-subtabs liberty-tabs-wide !px-0">
        {open.pages.map(page => <Link key={page.value} href={href(page.value)} data-testid={page.testId} aria-current={page.value === current ? "page" : undefined}>{page.label}</Link>)}
      </nav>}
    </div>
  </>;
}
