import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { contactLifecycleStates, contactStatuses, readableCode } from "@/lib/record-text";
import { cn } from "@/lib/utils";
import { VERTICALS } from "@shared/schema";
import { plural } from "@shared/crm-format";
import { resolveContactTargetVertical, SFP_CONTACT_VERTICAL_IDS } from "@shared/contact-vertical-taxonomy";
import { lastContactChoices, nextStepChoices } from "@shared/crm-list-filters";
import { FilterDrawer, FilterSelect, LastContactSelect, NextStepSelect, SortSelect, listSelect as select, type SortChoice } from "./ListControls";

export type ContactFacets = { total: number; byEmailHealth: Record<string, number> } | undefined;
const industries = [...SFP_CONTACT_VERTICAL_IDS, ...VERTICALS.filter((vertical) => !resolveContactTargetVertical(vertical))];
const sources = ["google_ads", "sunbiz", "imported_list", "referral", "outbound", "inbound", "partner"];

/** Yes or no filters: address-bar key, value when on, wording, test id. */
const quick = [
  ["hasAssignee", "true", "Has an owner", "chip-has-assignee"],
  ["noDeal", "true", "No deal", "chip-no-deal"],
  ["neverContacted", "true", "Never contacted", "chip-never-contacted"],
  ["contactedToday", "true", "Contacted today", "chip-contacted-today"],
  ["notContactedIn30", "true", "Not contacted in 30 days", "chip-not-contacted-30d"],
  ["noOutreach", "24h", "New, not contacted in 24 hours", "chip-no-outreach-24h"],
  ["stale", "true", "No activity in 30 days", "chip-stale-contacts"],
  ["createdThisWeek", "true", "Added this week", "chip-created-this-week"],
  ["recentlyUpdated", "true", "Updated this week", "chip-recently-updated"],
  ["churnRisk", "high", "At risk of leaving", "chip-churn-risk"],
  ["blocked", "true", "Outreach blocked", "chip-blocked-contacts"],
] as const;
/** "active" is an old imported mark on the email address, not a delivery check, so it says so. */
export const emailMarks: Record<string, string> = { active: "Marked active, never checked", bounced: "Bounced", invalid: "Invalid", opted_out: "Opted out" };
export const recordTypes: Record<string, string> = { production: "Real contacts", test: "Test", demo: "Demo", synthetic: "System generated", unknown: "Not classified yet", all: "Every type" };

/** What each filter in the address bar says on the page. */
export function filterLabel(key: string, value: string): string | null {
  const yes = quick.find(([name]) => name === key);
  if (yes) return yes[2];
  if (key === "assignedToMe") return "Mine";
  if (key === "status") return `Status: ${value}`;
  if (key === "nextStep") return value === "any" || value === "none" ? nextStepChoices[value] : `Next step: ${(nextStepChoices[value as keyof typeof nextStepChoices] ?? value).toLowerCase()}`;
  if (key === "lastContact") return `Last contact: ${(lastContactChoices[value as keyof typeof lastContactChoices] ?? value).toLowerCase()}`;
  if (key === "emailHealth") return `Email: ${emailMarks[value] ?? readableCode(value)}`;
  if (key === "vertical") return `Industry: ${value}`;
  if (key === "tag") return `Tag: ${value}`;
  if (key === "leadSource") return `Source: ${readableCode(value)}`;
  if (key === "lifecycle") return `Lifecycle: ${readableCode(value)}`;
  if (key === "recordClass") return `Record type: ${recordTypes[value] ?? value}`;
  if (key === "archived") return "Archived and Trash";
  return null;
}
export const contactFilterKeys = ["assignedToMe", "owner", "status", "nextStep", "lastContact", ...quick.map(([key]) => key), "emailHealth", "vertical", "tag", "leadSource", "lifecycle", "recordClass", "archived"] as const;
/** Filters that change the list; the default record type is not one. */
export const activeContactFilters = (params: URLSearchParams) => contactFilterKeys.filter((key) => {
  const value = params.get(key);
  return !!value && value !== "false" && !(key === "recordClass" && value === "production");
});

/** Said by the Owner and Last contact lists now. Old links and saved views that use them still work and still show a chip. */
const replaced = new Set<string>(["neverContacted", "notContactedIn30"]);

/** Every filter behind the one button. A choice applies at once; the list behind it shows the result. */
export function ContactListFilters({ open, onOpenChange, params, onChange, onClear, facets, classCounts, manager, admin, owners, mine, sort, sorts, onSort, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; params: URLSearchParams; onChange: (key: string, value: string) => void; onClear: () => void;
  facets: ContactFacets; classCounts?: Record<string, number>; manager: boolean; admin: boolean;
  owners: readonly (readonly [string, string])[]; /** This account has an address contacts can be assigned to. */ mine: boolean;
  sort: string; sorts: readonly SortChoice[]; onSort: (value: string) => void; children?: ReactNode;
}) {
  const value = (key: string) => params.get(key) ?? "", health = value("emailHealth"), archived = value("archived") === "true";
  const pick = (key: string, label: string, testId: string, all: string, options: readonly (readonly [string, string])[]) => <FilterSelect id={testId} label={label} all={all} options={options} value={value(key)} onChange={(next) => onChange(key, next)} />;
  const words = (options: readonly string[]) => options.map((option) => [option, readableCode(option)] as const);
  const chip = "inline-flex min-h-9 items-center rounded-full border px-3 text-sm max-md:min-h-11", on = "border-primary bg-primary/10 font-medium", off = "text-muted-foreground hover:bg-muted";
  return <FilterDrawer open={open} onOpenChange={onOpenChange} testId="advanced-filters-panel" result={facets && plural(facets.total, "contact")} onClear={onClear} clearTestId="button-clear-vertical">
    <SortSelect value={sort} onChange={onSort} choices={sorts} testId="select-contact-sort" />
    {mine && <div className="flex min-h-11 items-center gap-3 md:hidden"><Switch id="contact-mine" checked={value("assignedToMe") === "true"} onCheckedChange={(next) => onChange("assignedToMe", next ? "true" : "")} /><Label htmlFor="contact-mine">Only my contacts</Label></div>}
    <div className="grid gap-4 sm:grid-cols-2">
      {manager && pick("owner", "Owner", "filter-owner", "Anyone", owners)}
      {pick("status", "Status", "filter-status", "All statuses", contactStatuses.map((status) => [status, status] as const))}
      <NextStepSelect value={value("nextStep")} onChange={(next) => onChange("nextStep", next)} />
      <LastContactSelect value={value("lastContact")} onChange={(next) => onChange("lastContact", next)} />
      {pick("lifecycle", "Lifecycle stage", "select-lifecycle-filter", "All stages", words(contactLifecycleStates))}
      {pick("vertical", "Industry", "select-vertical-filter", "All industries", words(industries))}
      {pick("leadSource", "Source", "select-lead-source-filter", "All sources", words(sources))}
      <div className="space-y-1.5"><Label htmlFor="input-tag-filter">Tag</Label><Input id="input-tag-filter" data-testid="input-tag-filter" className="min-h-11" value={value("tag")} onChange={(event) => onChange("tag", event.target.value)} /></div>
    </div>
    <div className="space-y-2" data-testid="people-quick-filters"><p className="text-sm font-medium">Show only</p>
      <div className="flex flex-wrap gap-2">{quick.filter(([key]) => !replaced.has(key) || value(key)).map(([key, set, label, testId]) => <button key={key} type="button" aria-pressed={value(key) === set} data-testid={testId} className={cn(chip, value(key) === set ? on : off)} onClick={() => onChange(key, value(key) === set ? "" : set)}>{label}</button>)}</div></div>
    <div className="space-y-2" data-testid="email-health-filter"><p className="text-sm font-medium">Email address</p>
      <div className="flex flex-wrap gap-2">{["", ...Object.keys(emailMarks)].map((key) => <button key={key} type="button" aria-pressed={health === key} data-testid={`chip-email-health-${key || "all"}`} className={cn(chip, health === key ? on : off)} onClick={() => onChange("emailHealth", key)}>{key ? emailMarks[key] : "Any"}
        {key && facets && <span className="ml-1 tabular-nums" data-testid={`stat-count-${key}`}>({(facets.byEmailHealth[key] ?? 0).toLocaleString("en-US")})</span>}</button>)}</div>
      <p className="text-sm text-muted-foreground">Counts follow the other filters you have set.</p></div>
    {admin && <div className="space-y-1.5" data-testid="record-class-filter"><Label htmlFor="contact-record-type">Record type</Label>
      <select id="contact-record-type" className={select} value={value("recordClass") || "production"} onChange={(event) => onChange("recordClass", event.target.value === "production" ? "" : event.target.value)}>{Object.entries(recordTypes).map(([key, label]) => <option key={key} value={key}>{label}{classCounts?.[key] !== undefined ? ` (${classCounts[key].toLocaleString("en-US")})` : ""}</option>)}</select></div>}
    {manager && <div className="flex min-h-11 items-center gap-3" data-testid="toggle-show-archived-contacts"><Switch id="contact-archived" checked={archived} onCheckedChange={(next) => onChange("archived", next ? "true" : "")} aria-label="Show archived contacts and Trash instead" data-testid="switch-show-archived-contacts" /><Label htmlFor="contact-archived">Show archived contacts and Trash instead</Label></div>}
    {children}
  </FilterDrawer>;
}
