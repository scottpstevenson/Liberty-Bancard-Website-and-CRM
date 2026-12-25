import { humanErrorMessage } from "@/lib/api-error";
import { readDeadline } from "@/lib/read-deadline";
import {ReadStatus} from "@/components/ui/data-state";
import { PageTitle } from "@/components/ui/page-header";
import { SfpStaffEmailTest } from "@/components/dashboard/SfpStaffEmailTest";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { buildCanonicalViewHref, canonicalViewState } from "@/lib/crm-destination-state";
import { Helmet } from "react-helmet-async";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Database,
  FileClock,
  FileInput,
  GitBranch,
  HeartPulse,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import type { CanonicalEnrichmentStatus } from "@shared/canonical-enrichment-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { plainLabel } from "@/lib/plain-label";
import { formatBusinessDateTime, NOT_RECORDED, plural } from "@shared/crm-format";
import { UploadLedger } from "./UploadLedger";
import { CanonicalBacklog } from "./CanonicalBacklog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type ViewKey = "pipeline" | "backlog" | "records" | "imports" | "exceptions" | "health";

const views: { key: ViewKey; label: string }[] = [
  { key: "pipeline", label: "Progress" },
  { key: "backlog", label: "Backlog" },
  { key: "records", label: "Records" },
  { key: "imports", label: "Imports and sources" },
  { key: "exceptions", label: "Needs attention" },
  { key: "health", label: "Settings and health" },
];

const numberFormat = new Intl.NumberFormat("en-US");

function formatCount(value: number|null) {
  return typeof value === "number" ? numberFormat.format(value) : "—";
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? NOT_RECORDED
    : formatBusinessDateTime(date);
}

function formatOptionalDate(value: string | null) {
  return value ? formatDate(value) : NOT_RECORDED;
}

function stateLabel(state: string) {
  return plainLabel(state);
}

function StatTile({
  label,
  value,
  note,
  icon: Icon,
}: {
  label: string;
  value: number | string;
  note: string;
  icon: typeof Users;
}) {
  return (
    <div className="rounded-xl border border-border/70 bg-card/80 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
        </div>
        <span className="rounded-lg bg-primary/10 p-2 text-primary">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">{note}</p>
    </div>
  );
}

function NavCard({
  href,
  title,
  description,
  icon: Icon,
}: {
  href: string;
  title: string;
  description: string;
  icon: typeof Database;
}) {
  return (
    <Link
      href={href}
      className="group flex h-full items-start gap-4 rounded-xl border border-border/70 bg-card p-4 transition-colors hover:border-primary/40 hover:bg-primary/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="mt-0.5 rounded-lg bg-primary/10 p-2.5 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="font-semibold text-foreground">{title}</span>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </span>
        <span className="mt-1 block text-sm leading-5 text-muted-foreground">{description}</span>
      </span>
    </Link>
  );
}

function StateList({
  title,
  total,
  states,
}: {
  title: string;
  total: number;
  states: Record<string, number>;
}) {
  const entries = Object.entries(states).sort((a, b) => b[1] - a[1]);
  return (
    <div className="rounded-xl border border-border/70 bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold text-foreground">{title}</h3>
        <span className="text-sm text-muted-foreground">{formatCount(total)}</span>
      </div>
      {entries.length ? (
        <div className="mt-4 space-y-3">
          {entries.map(([state, count]) => {
            const percent = total > 0 ? Math.min(100, (count / total) * 100) : 0;
            return (
              <div key={state}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="capitalize text-muted-foreground">{stateLabel(state)}</span>
                  <span className="text-foreground">{formatCount(count)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary/70"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 rounded-lg bg-muted/60 px-3 py-4 text-sm text-muted-foreground">
          Nothing has run yet.
        </p>
      )}
    </div>
  );
}

function SectionHeading({
  title,
  description,
  detail,
}: {
  title: string;
  description: string;
  /** Where the numbers come from, kept closed so the heading stays short. */
  detail?: string;
}) {
  return (
    <div className="mb-5">
      <h2 className="text-xl font-semibold tracking-tight text-foreground">{title}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p>
      {detail && (
        <details className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
          <summary className="cursor-pointer rounded-sm underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">What this counts</summary>
          <p className="mt-1">{detail}</p>
        </details>
      )}
    </div>
  );
}

function CurrentSignal({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-background/65 p-4">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">{detail}</p>
    </div>
  );
}

/** `embedded` is presentation only: no second main landmark, H1 or page gutters, and the view is read from
 * `canonicalView` (grouped host) instead of the standalone `view` compatibility parameter. The reader,
 * permissions and commands are identical either way. */
export default function CanonicalEnrichment({ embedded = false }: { embedded?: boolean }) {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const viewState = canonicalViewState(search, embedded);
  const activeView: ViewKey = viewState.view;
  const setActiveView = (next: ViewKey) => navigate(buildCanonicalViewHref(`${location}${search ? `?${search}` : ""}`, next, embedded));
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch, isFetching,dataUpdatedAt } =
    useQuery<CanonicalEnrichmentStatus>({
      queryKey: ["/api/canonical-enrichment/status"],
      queryFn:async({signal})=>{const response=await fetch("/api/canonical-enrichment/status",{credentials:"include",signal:readDeadline(signal, 10000)});if(!response.ok)throw new Error("Enrichment status unavailable");return response.json()},
      retry:false,
      // The global status read belongs to the status views; Backlog has its own reader.
      enabled: activeView !== "backlog",
      staleTime: Infinity,
      refetchOnWindowFocus: false,
    });

  const content = data ? (
    <>
      {activeView === "pipeline" && (
        <div className="space-y-8">
          <section>
            <SectionHeading
              title="How far preparation has got"
              description="Contacts are looked at one after another, then their email addresses are checked. A contact looked at twice counts twice."
              detail="Validation figures describe pending intents linked to persisted preparation, not a fresh eligibility decision."
            />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <CurrentSignal
                label="Automatic preparation"
                value={data.automaticProgress.preparation.observed ? "Has run" : "Not run yet"}
                detail={data.automaticProgress.preparation.observed
                  ? "It picks up where it stopped each time."
                  : "Nothing has been looked at yet."}
              />
              <CurrentSignal
                label="Last run"
                value={data.automaticProgress.preparation.lastCycleAt
                  ? formatDate(data.automaticProgress.preparation.lastCycleAt)
                  : data.automaticProgress.preparation.observed ? NOT_RECORDED : "Not run yet"}
                detail={`Been through every contact ${plural(data.automaticProgress.preparation.cycles, "time")}.`}
              />
              <CurrentSignal
                label="Contacts looked at"
                value={data.automaticProgress.preparation.observed ? formatCount(data.automaticProgress.preparation.scanned) : "—"}
                detail={data.automaticProgress.preparation.observed ? `${formatCount(data.automaticProgress.preparation.prepared)} prepared, ${formatCount(data.automaticProgress.preparation.held)} put on hold.` : "Shown after the first run."}
              />
              <CurrentSignal
                label="Email checks waiting"
                value={data.automaticProgress.validation.available ? formatCount(data.automaticProgress.validation.pending) : "—"}
                detail={data.automaticProgress.validation.available ? `${formatCount(data.automaticProgress.validation.processing)} running now.${data.automaticProgress.validation.oldestPendingAt ? ` Oldest has waited since ${formatDate(data.automaticProgress.validation.oldestPendingAt)}.` : ""}` : "This could not be counted. That is not zero."}
              />
            </div>
            {data.automaticProgress.preparation.priority ? (
              <div className="mt-3">
                <CurrentSignal
                  label="People already chosen, checked again"
                  value={formatCount(data.automaticProgress.preparation.priority.scanned)}
                  detail={`${formatCount(data.automaticProgress.preparation.priority.prepared)} prepared, ${formatCount(data.automaticProgress.preparation.priority.held)} put on hold. Counted separately from the numbers above.`}
                />
              </div>
            ) : null}
            <div className="mt-3 flex items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 dark:border-amber-900/70 dark:bg-amber-950/20">
              <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <p className="text-sm leading-6 text-muted-foreground">
                Outreach is paused. Being prepared does not enroll or email anyone.
              </p>
            </div>
          </section>

          <section>
            <SectionHeading
              title="Contacts and businesses"
              description="What is in the CRM now, and how much work has already run."
            />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile label="Contacts" value={formatCount(data.contacts.total)} note={`${formatCount(data.contacts.valid)} with a checked email, ${formatCount(data.contacts.unvalidated)} not checked, ${formatCount(data.contacts.blocked)} blocked`} icon={Users} />
              <StatTile label="Businesses" value={formatCount(data.businesses.total)} note={`${formatCount(data.businesses.mapped)} with an industry, ${formatCount(data.businesses.unresolved)} without one, ${formatCount(data.businesses.excluded)} outside the target industries`} icon={Building2} />
              <StatTile label={data.preparations.currentAvailable ? "Preparations so far" : "Older preparations"} value={formatCount(data.preparations.total)} note={data.preparations.currentAvailable ? "Preparing someone does not enroll or email them." : "Current preparations could not be counted, so only older ones are shown."} icon={GitBranch} />
              <StatTile label="Rows imported" value={formatCount(data.imports.total)} note={`${plural(data.providers.total, "paid lookup")} so far`} icon={FileInput} />
            </div>
          </section>

          <section>
            <SectionHeading
              title="Past work by result"
              description="What has already run, and how it ended."
            />
            <div className="grid gap-3 lg:grid-cols-3">
              <StateList title={data.preparations.currentAvailable ? "Preparations" : "Older preparations"} total={data.preparations.total} states={data.preparations.byState} />
              <StateList title="Imports" total={data.imports.total} states={data.imports.byState} />
              <StateList title="Paid lookups" total={data.providers.total} states={data.providers.byState} />
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <Card className="border-border/70 bg-card">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  {data.nativeContracts.state === "verified" ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <XCircle className="h-5 w-5 text-destructive" />
                  )}
                  <CardTitle className="text-base">Database safeguards</CardTitle>
                  <Badge variant={data.nativeContracts.state === "verified" ? "default" : "destructive"} className="ml-auto">
                    {plainLabel(data.nativeContracts.state)}
                  </Badge>
                </div>
                <CardDescription>
                  These rules stop a contact being prepared twice or paid for twice.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  {data.nativeContracts.state === "verified" ? "They are all in place." : "They could not be confirmed, so preparation stays off. Tell an administrator."}
                </p>
                <TechnicalDetails label="Technical details" testId="enrichment-safeguards-technical" text={data.nativeContracts.reason} />
              </CardContent>
            </Card>
            <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-5 dark:border-amber-900/70 dark:bg-amber-950/20">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                <div>
                  <h3 className="font-semibold text-foreground">Check the record before you act</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    These totals do not say who can be contacted. Open the contact or business to see that.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeView === "records" && (
        <div>
          <SectionHeading
            title="Look into a record"
            description="Open the lists behind these totals."
          />
          <div className="grid gap-3 md:grid-cols-2">
            <NavCard href="/dashboard/contacts-leads" title="Contacts and leads" description="Search every contact and open their details." icon={Users} />
            <NavCard href="/dashboard/lead-ops?tab=businesses" title="Businesses" description="Search every business and see who is linked to it." icon={Building2} />
            {isAdmin ? (
              <NavCard href="/dashboard/contact-census" title="Contact census" description="Count contacts by where they came from." icon={Database} />
            ) : (
              <div className="flex h-full items-start gap-4 rounded-xl border border-dashed border-border bg-muted/35 p-4">
                <span className="mt-0.5 rounded-lg bg-muted p-2.5 text-muted-foreground"><Database className="h-4 w-4" /></span>
                <span>
                  <span className="block font-semibold text-foreground">Contact census</span>
                  <span className="mt-1 block text-sm leading-5 text-muted-foreground">Only administrators can open this.</span>
                </span>
              </div>
            )}
            <NavCard href="/dashboard/lead-ops?tab=quality" title="Data quality" description="Find records that are incomplete or disagree with each other." icon={CircleHelp} />
          </div>
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p className="text-sm leading-6 text-muted-foreground">
              A checked email address does not mean the person agreed to be contacted.
            </p>
          </div>
        </div>
      )}

      {activeView === "imports" && (
        <div>
          <SectionHeading
            title="Imports and source history"
            description="See which files and services records came from. Nothing is changed here."
          />
          <UploadLedger />
          <Card>
            <CardHeader>
              <CardTitle>Source records becoming businesses</CardTitle>
              <CardDescription>How far each imported record has got. Location checks and paid validation are separate steps.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <StatTile label="Done" value={formatCount(data.registryProjection.fulfilled)} note="Linked to a business. Not a count of people we can contact." icon={Building2} />
                <StatTile label="Waiting" value={formatCount(data.registryProjection.pending)} note={data.registryProjection.oldestPendingAt ? `Oldest has waited since ${formatDate(data.registryProjection.oldestPendingAt)}` : "Nothing is waiting."} icon={Clock3} />
                <StatTile label="On hold" value={formatCount(data.registryProjection.held)} note={`${formatCount(data.registryProjection.processing)} running now. Records on hold are tried again later.`} icon={AlertTriangle} />
              </div>
              <p className="text-xs text-muted-foreground">{formatCount(data.registryProjection.sourceUnavailable)} source records came from imports that failed or sources we no longer use. There is nothing to do for them.</p>
              {data.registryProjection.recent.map(row=>(
                <div key={row.itemId} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{plainLabel(row.sourceSystem)}</span>
                    <Badge variant="outline">{stateLabel(row.reason ?? row.state)}</Badge>
                  </div>
                  <p className="mt-1 break-all text-xs text-muted-foreground">Source record {row.itemId}, import {row.importRunId}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {row.businessId ? <Link href={`/dashboard/lead-ops/business/${row.businessId}`} className="inline-flex min-h-11 items-center text-primary underline md:min-h-0">Open the business</Link> : <span>Not linked to a business yet</span>}
                    {row.state!=="completed" && <span className="text-xs text-muted-foreground">Next try: {formatOptionalDate(row.nextAttemptAt)}</span>}
                  </div>
                </div>
              ))}
              {!data.registryProjection.recent.length && <p className="text-sm text-muted-foreground">No source records yet.</p>}
            </CardContent>
          </Card>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <StatTile label="Rows imported" value={formatCount(data.imports.total)} note="From files and connected services." icon={FileClock} />
            <StatTile label="Paid lookups" value={formatCount(data.providers.total)} note="All paid lookups so far." icon={Activity} />
            <StatTile label={data.preparations.currentAvailable ? "Preparations so far" : "Older preparations"} value={formatCount(data.preparations.total)} note={data.preparations.currentAvailable ? "People prepared for outreach. Nobody is enrolled by this." : "Current preparations could not be counted."} icon={GitBranch} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <NavCard href="/dashboard/lead-ops?tab=imports" title="Lead imports" description="See past imports and bring in a new file." icon={FileInput} />
            {isAdmin ? (
              <NavCard href="/dashboard/lead-ops?tab=staging&stagingTab=master-leads" title="Staged leads" description="Records waiting to become contacts." icon={Database} />
            ) : (
              <div className="flex h-full items-start gap-4 rounded-xl border border-dashed border-border bg-muted/35 p-4">
                <span className="mt-0.5 rounded-lg bg-muted p-2.5 text-muted-foreground"><Database className="h-4 w-4" /></span>
                <span>
                  <span className="block font-semibold text-foreground">Staged leads</span>
                  <span className="mt-1 block text-sm leading-5 text-muted-foreground">Only administrators can open this.</span>
                </span>
              </div>
            )}
            <NavCard href="/dashboard/lead-ops?tab=sources" title="Sources" description="Every place records come from." icon={Database} />
            <NavCard href="/dashboard/lead-ops?tab=provider-results" title="Paid lookup results" description="What each paid lookup returned and cost." icon={Activity} />
            <NavCard href="/dashboard/ghl-integration" title="GoHighLevel" description="Check the connection and the last sync." icon={Activity} />
            <NavCard href="/dashboard/settings/integrations" title="Connections" description="See which outside services are connected." icon={HeartPulse} />
          </div>
        </div>
      )}

      {activeView === "exceptions" && (
        <div>
          <SectionHeading
            title="What is held and why"
            description="Each reason links to the place where it can be fixed. Nothing is changed here."
          />
          <UploadLedger initialFilter="unfulfilled" />
          <section className="mb-5 rounded-xl border border-border/70 bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-foreground">Why people were put on hold</h3>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">
                  {data.automaticProgress.preparation.observed
                    ? `Put on hold ${plural(data.automaticProgress.preparation.held, "time")}. Someone held twice counts twice.`
                    : "Automatic preparation has not run yet."}
                </p>
              </div>
              <Badge variant={data.automaticProgress.preparation.observed ? "outline" : "secondary"}>
                {data.automaticProgress.preparation.observed ? "Has run" : "Not run yet"}
              </Badge>
            </div>
            {data.automaticProgress.preparation.observed && Object.keys(data.automaticProgress.preparation.reasons).length > 0 ? (
              <div className="mt-4 divide-y divide-border/70 rounded-lg border border-border/70">
                {Object.entries(data.automaticProgress.preparation.reasons)
                  .sort((a, b) => b[1] - a[1])
                  .map(([reason, count]) => (
                    <div key={reason} className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm text-foreground">{stateLabel(reason)}</span>
                      <span className="text-sm text-muted-foreground">{formatCount(count)}</span>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="mt-4 rounded-lg border border-dashed border-border bg-muted/35 px-4 py-3 text-sm leading-5 text-muted-foreground">
                {data.automaticProgress.preparation.observed
                  ? "Nobody has been put on hold."
                  : "Reasons appear after the first run."}
              </p>
            )}
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              {data.automaticProgress.preparation.lastCycleAt ? `Last run ${formatDate(data.automaticProgress.preparation.lastCycleAt)}. ` : ""}{data.automaticProgress.validation.available ? `${plural(data.automaticProgress.validation.pending ?? 0, "email check")} waiting.` : "Waiting email checks could not be counted."}
            </p>
          </section>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label="Blocked contacts" value={formatCount(data.contacts.blocked)} note="These cannot be emailed." icon={XCircle} />
            <StatTile label="Email not checked" value={formatCount(data.contacts.unvalidated)} note="Their email address has not been checked yet." icon={Clock3} />
            <StatTile label="No industry yet" value={formatCount(data.businesses.unresolved)} note="Businesses that still need an industry." icon={AlertTriangle} />
            <StatTile label="Outside our industries" value={formatCount(data.businesses.excluded)} note="Businesses in industries we do not target." icon={CircleHelp} />
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            <NavCard href="/dashboard/blocked-contacts" title="Blocked contacts" description="See who is blocked and why." icon={XCircle} />
            <NavCard href="/dashboard/lead-ops?tab=quality" title="Data quality" description="Businesses with a missing industry or details that disagree." icon={AlertTriangle} />
            <NavCard href="/dashboard/lead-ops?tab=businesses" title="Businesses" description="Open a business to see who is linked to it." icon={Building2} />
            <NavCard href="/dashboard/data-health" title="Data health" description="Checks on the whole CRM." icon={HeartPulse} />
          </div>
        </div>
      )}

      {activeView === "health" && (
        <div>
          <SectionHeading
            title="Settings and health"
            description="Links to system health and connection settings."
          />
          {isAdmin && <SfpStaffEmailTest />}
          <div className="mb-5 rounded-xl border border-border/70 bg-card p-5">
            <div className="flex flex-wrap items-center gap-3">
              {data.nativeContracts.state === "verified" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <XCircle className="h-5 w-5 text-destructive" />
              )}
              <span className="font-semibold">Database safeguards</span>
              <Badge variant={data.nativeContracts.state === "verified" ? "default" : "destructive"} >
                {plainLabel(data.nativeContracts.state)}
              </Badge>
            </div>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              These rules stop a contact being prepared twice or paid for twice.
            </p>
            <TechnicalDetails label="Technical details" testId="enrichment-health-technical" text={data.nativeContracts.reason} />
          </div>
          <div className="mb-5 rounded-xl border border-border/70 bg-card p-5">
            <h3 className="font-semibold">Industry scan progress</h3>
            {data.automaticProgress.projection.observed ? (
              <div className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
                <p>This scan: {formatCount(data.automaticProgress.projection.businessesScanned)} businesses and {formatCount(data.automaticProgress.projection.contactsScanned)} contacts checked, out of {formatCount(data.automaticProgress.projection.populationBusinesses)} businesses and {formatCount(data.automaticProgress.projection.populationContacts)} contacts.</p>
                <p>Full scans completed: {formatCount(data.automaticProgress.projection.verifiedCycles)}.</p>
                {data.automaticProgress.projection.lastCompletedCoverage && (
                  <p>Last full scan: {formatCount(data.automaticProgress.projection.lastCompletedCoverage.businessesScanned)} businesses and {formatCount(data.automaticProgress.projection.lastCompletedCoverage.contactsScanned)} contacts, completed {formatDate(data.automaticProgress.projection.lastCompletedCoverage.completedAt)}.</p>
                )}
                <p>The scan includes test records. It only sorts records by industry.</p>
              </div>
            ) : <p className="mt-3 text-sm text-muted-foreground">No full scan has run yet.</p>}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <NavCard href="/dashboard/system-health" title="System health" description="Is everything running." icon={HeartPulse} />
            <NavCard href="/dashboard/admin-hub" title="Admin hub" description="Settings for administrators." icon={ShieldCheck} />
            <NavCard href="/dashboard/settings/integrations" title="Connections" description="See which outside services are connected." icon={Activity} />
            <NavCard href="/dashboard/ghl-integration" title="GoHighLevel" description="Check the connection and the last sync." icon={Database} />
          </div>
        </div>
      )}

      {data.limitations.length > 0 && (
        <details className="mt-8 rounded-xl border border-border/70 bg-muted/35 px-5">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground">About these counts</summary>
              <div className="pb-4">
              <ul className="mt-2 space-y-1.5">
                {data.limitations.map((limitation, index) => (
                  <li key={`${index}-${limitation}`} className="text-sm leading-6 text-muted-foreground">{limitation}</li>
                ))}
              </ul>
              </div>
        </details>
      )}
    </>
  ) : null;

  // DashboardLayout already provides the page main landmark; this is a labelled section, never a second main.
  const Shell = embedded ? "div" : "section";
  return (
    <Shell className={embedded ? "text-foreground" : "text-foreground lg:min-h-[100dvh] lg:bg-background lg:px-8 lg:py-6"} data-testid="canonical-enrichment">
      {!embedded && (
        <Helmet>
          <title>Enrichment | Liberty Bancard</title>
          <meta name="description" content="See how contact and business records are being filled in and checked." />
        </Helmet>
      )}
      <div className={embedded ? "" : "mx-auto max-w-7xl"}>
        {activeView!=="backlog"&&<ReadStatus query={{data,isLoading,isError,refetch,isFetching,dataUpdatedAt}} source="Enrichment status" scope="This view"/>}
        {viewState.issues.length > 0 && (
          <p role="status" className="mb-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm" data-testid="canonical-view-issue">
            {viewState.issues[0].reason}
          </p>
        )}
        <header className="mb-6 overflow-hidden rounded-2xl border border-border/70 bg-card">
          <div className="border-b border-border/70 px-4 py-4 sm:px-7 sm:py-6">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div className="max-w-3xl">
                <PageTitle level={embedded ? 2 : undefined} className="text-2xl font-semibold tracking-tight">Enrichment</PageTitle>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                  How contact and business records are being filled in and checked.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
                <Badge variant="outline" className="border-primary/25 bg-background/70 px-2.5 py-1 text-primary">
                  {activeView === "backlog" ? "Backlog"
                    : activeView === "health" && isAdmin ? "Health and admin tools" : "Nothing here changes a record"}
                </Badge>
                <Button variant="outline" size="sm" disabled={isFetching}
                  onClick={() => {
                    // Refresh the reader that is visible.
                    if (activeView === "backlog") {
                      void queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/backlog"] });
                      void queryClient.invalidateQueries({ queryKey: ["/api/canonical-enrichment/launch-inventory"] });
                    } else refetch();
                  }}>
                  <RefreshCw className={`mr-2 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                  {activeView === "backlog" ? "Refresh backlog" : "Refresh status"}
                </Button>
              </div>
            </div>
          </div>

          <nav aria-label="Enrichment views" className="flex gap-1 overflow-x-auto px-3 py-1 sm:px-5" data-testid="canonical-view-rail">
            {views.map((view) => {
              const selected = activeView === view.key;
              return (
                <button
                  key={view.key}
                  type="button"
                  onClick={() => setActiveView(view.key)}
                  aria-current={selected ? "page" : undefined}
                  className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <span className="block text-sm font-semibold">{view.label}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {activeView === "backlog" && <CanonicalBacklog isAdmin={isAdmin} />}

        {activeView !== "backlog" && isLoading && (
          <div className="space-y-5" aria-label="Loading enrichment status" aria-busy="true">
            <div className="h-5 w-56 animate-pulse rounded bg-muted" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((item) => <div key={item} className="h-32 animate-pulse rounded-xl border border-border/60 bg-card" />)}
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              {[0, 1, 2].map((item) => <div key={item} className="h-48 animate-pulse rounded-xl border border-border/60 bg-card" />)}
            </div>
          </div>
        )}

        {activeView !== "backlog" && isError && (
          <section className="rounded-2xl border border-destructive/25 bg-card p-6 sm:p-8" role="alert">
            <div className="mx-auto max-w-xl text-center">
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-destructive/10 text-destructive">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <h2 className="mt-4 text-lg font-semibold">Status could not be loaded</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {humanErrorMessage(error)}
              </p>
              <Button className="mt-5" onClick={() => refetch()} disabled={isFetching}>
                <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
                Try again
              </Button>
            </div>
          </section>
        )}

        {activeView !== "backlog" && !isLoading && !isError && data && content}

        {activeView !== "backlog" && !isLoading && !isError && !data && (
          <section className="rounded-2xl border border-border bg-card p-8 text-center">
            <Database className="mx-auto h-6 w-6 text-muted-foreground" />
            <h2 className="mt-3 font-semibold">No status yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">The server returned nothing. Refresh to try again.</p>
            <Button className="mt-4" variant="outline" onClick={() => refetch()}>Refresh status</Button>
          </section>
        )}

        {activeView !== "backlog" && data && data.contacts.total === 0 && data.businesses.total === 0 && (
          <p className="mt-5 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
            There are no contacts or businesses yet. Import a file to start.
          </p>
        )}

        {data && (
          <footer className="mt-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/70 py-4 text-xs text-muted-foreground">
            <span>Counted {formatDate(data.observedAt)}</span>
          </footer>
        )}
      </div>
    </Shell>
  );
}
