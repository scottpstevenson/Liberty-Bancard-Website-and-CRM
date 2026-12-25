import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Pause, XCircle } from "lucide-react";
import { Helmet } from "react-helmet-async";
import { Link } from "wouter";
import { plural } from "@shared/crm-format";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { toReadableText } from "@/lib/api-error";

// ── Types ──────────────────────────────────────────────────────────────────────

interface PreflightCheck {
  id: string;
  label: string;
  status: "pass" | "fail" | "warn" | "blocked";
  detail: string;
}

interface PreflightReport {
  verdict: "GO" | "NO-GO" | "BLOCKED";
  timestamp: string;
  checks: PreflightCheck[];
  summary: {
    total: number;
    pass: number;
    warn: number;
    fail: number;
    blocked: number;
  };
}

interface CohortMetrics {
  sendsPerHour: number;
  sends24h: number;
  sends7d: number;
  bounceRate7d: number;
  replyRate7d: number;
  optOutRate7d: number;
  bounces7d: number;
  replies7d: number;
  optouts7d: number;
}

interface ZeroBounceUsage {
  usedToday: number;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function CheckIcon({ status }: { status: PreflightCheck["status"] }) {
  if (status === "pass") return <CheckCircle2 className="h-5 w-5 text-green-500 shrink-0" />;
  if (status === "warn") return <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0" />;
  if (status === "blocked") return <Pause className="h-5 w-5 text-blue-500 shrink-0" />;
  return <XCircle className="h-5 w-5 text-red-500 shrink-0" />;
}

const STATUS_LABEL: Record<PreflightCheck["status"], string> = { pass: "Passed", warn: "Review", fail: "Failed", blocked: "Paused" };
/** A rate over nothing sent is not 0%. */
const rate = (percent: number, sent: number) => sent ? `${percent}%` : "—";

/** The server's checks in plain words; the first sentence is for a pass, the second for anything else. */
const CHECK_TEXT: Record<string, [label: string, pass: string, other: string]> = {
  ghl_token: ["GoHighLevel access", "An access token is saved.", "No valid access token is saved."],
  active_sequences: ["Campaign packages in place", "Every current package has its campaign and sequence. This does not permit sending.", "A current package is missing its campaign or sequence, or could not be read."],
  package_qualification: ["Campaign packages reviewed", "Every current package has approved, unchanged content.", "At least one package has content that is not approved or has changed since approval."],
  bounce_handler: ["Bounced email handling", "Bounced addresses are recorded.", "Bounces cannot be received until GoHighLevel is connected."],
  reply_stop: ["Stop after a reply", "A reply pauses the contact's sequence.", "Replies cannot pause a sequence until GoHighLevel is connected."],
  global_pause: ["Sending pause", "The pause is off.", "The pause is on, so nothing is sent."],
  sending_identity: ["Sending address", "A sending address is set up.", "No sending address is set up."],
  daily_cap: ["Daily email limit", "", "No daily limit is set."],
};

// ── Links from check ID to the relevant settings page ─────────────────────────

const CHECK_LINKS: Record<string, { label: string; href: string }> = {
  ghl_token: { label: "GoHighLevel settings", href: "/dashboard/ghl-integration" },
  active_sequences: { label: "Sequences", href: "/dashboard/outbound-center?tab=sequences" },
  global_pause: { label: "Outreach readiness", href: "/dashboard/outbound-readiness" },
  sending_identity: { label: "Outreach readiness", href: "/dashboard/outbound-readiness" },
  daily_cap: { label: "Outreach readiness", href: "/dashboard/outbound-readiness" },
};

// ── Component ──────────────────────────────────────────────────────────────────

export default function OutboundPreflight() {
  const report = useQuery<PreflightReport>({ queryKey: ["/api/admin/outbound-preflight"], refetchInterval: 60_000 });
  const cohort = useQuery<CohortMetrics>({ queryKey: ["/api/admin/outbound/cohort-metrics"], refetchInterval: 5 * 60_000 });
  const validation = useQuery<ZeroBounceUsage>({ queryKey: ["/api/admin/settings/zerobounce-usage"], refetchInterval: 60_000 });
  const data = report.data, metrics = cohort.data;
  const verdict = data && {
    GO: { icon: CheckCircle2, title: "Every check passes", detail: "This page only reports. It cannot start sending." },
    BLOCKED: { icon: Pause, title: "Sending is paused", detail: "This is the safe state. Nothing goes out while the pause is on." },
    "NO-GO": { icon: XCircle, title: "Some checks need attention", detail: "Sending will not work until the failed checks are fixed." },
  }[data.verdict];

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <Helmet><title>Sending readiness — Liberty Bancard</title></Helmet>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <PageTitle className="text-2xl font-semibold">Sending readiness</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">What has to be in place before outreach can send. Nothing can be sent from here.</p>
        </div>
        {data && <ReadAge asOf={data.timestamp} refreshing={report.isFetching} failed={report.isError} onRefresh={() => void report.refetch()} testId="preflight-age" />}
      </div>

      {report.isLoading && <div role="status" aria-label="Checking readiness" className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-64 w-full" /></div>}
      {report.isError && !data && <ReadProblem error={report.error} subject="The readiness report" onRetry={() => void report.refetch()} retrying={report.isFetching} testId="preflight-problem" />}
      {data && verdict && (
        <section className="rounded-lg border" aria-label="Readiness checks">
          <div className="flex items-center gap-3 border-b p-4">
            <verdict.icon className="h-6 w-6 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-semibold">{verdict.title}</h2>
              <p className="text-sm text-muted-foreground">{verdict.detail} {data.summary.pass} passed, {data.summary.warn} to review, {data.summary.fail} failed, {data.summary.blocked} paused.</p>
            </div>
          </div>
          <ul className="divide-y">
            {data.checks.map((check) => { const known = CHECK_TEXT[check.id]; return (
              <li key={check.id} className="flex items-start gap-3 p-4">
                <CheckIcon status={check.status} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{known?.[0] ?? check.label} <span className="font-normal text-muted-foreground">{STATUS_LABEL[check.status]}</span></p>
                  <p className="mt-0.5 break-words text-muted-foreground">{known?.[check.status === "pass" ? 1 : 2] || toReadableText(check.detail)}</p>
                </div>
                {check.status !== "pass" && CHECK_LINKS[check.id] && <Link href={CHECK_LINKS[check.id].href} className="inline-flex min-h-11 shrink-0 items-center text-sm underline underline-offset-2 md:min-h-0">{CHECK_LINKS[check.id].label}</Link>}
              </li>
            ); })}
          </ul>
        </section>
      )}

      <section className="rounded-lg border p-4" aria-label="Recent sending" data-testid="preflight-recent-sending">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Last 7 days</h2>
          {metrics && <ReadAge asOf={cohort.dataUpdatedAt} refreshing={cohort.isFetching} failed={cohort.isError} testId="preflight-metrics-age" />}
        </div>
        {metrics ? (
          <dl className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            {[
              ["Sent", metrics.sends7d.toLocaleString("en-US"), `${metrics.sends24h.toLocaleString("en-US")} in the last 24 hours`],
              ["Bounce rate", rate(metrics.bounceRate7d, metrics.sends7d), plural(metrics.bounces7d, "bounce")],
              ["Reply rate", rate(metrics.replyRate7d, metrics.sends7d), plural(metrics.replies7d, "reply", "replies")],
              ["Opt-out rate", rate(metrics.optOutRate7d, metrics.sends7d), plural(metrics.optouts7d, "opt-out")],
            ].map(([label, value, detail]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd><dd className="text-xs text-muted-foreground">{detail}</dd></div>)}
          </dl>
        ) : cohort.isError ? <div className="mt-3"><ReadProblem error={cohort.error} subject="Recent sending" onRetry={() => void cohort.refetch()} retrying={cohort.isFetching} testId="preflight-metrics-problem" /></div>
          : <Skeleton className="mt-3 h-16 w-full" />}
        <p className="mt-4 border-t pt-3 text-sm text-muted-foreground" data-testid="preflight-validation-usage">
          {validation.data ? `${plural(validation.data.usedToday, "email address", "email addresses")} checked by ZeroBounce today.` : validation.isError ? "Today's ZeroBounce usage could not be loaded." : "Loading today's ZeroBounce usage."}
        </p>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm" data-testid="preflight-governed-preparation">
        <p>Prepared outreach stays on hold until an administrator reviews and releases it.</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline" className="min-h-11 md:min-h-9"><Link href="/dashboard/outbound-readiness">Outbound readiness</Link></Button>
          <Button asChild size="sm" variant="outline" className="min-h-11 md:min-h-9"><Link href="/dashboard/activation">Go-live controls</Link></Button>
        </div>
      </section>
    </div>
  );
}
