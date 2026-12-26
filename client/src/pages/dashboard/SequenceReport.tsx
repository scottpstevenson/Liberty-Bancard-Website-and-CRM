import { useState, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { SequenceRuntimeStatus } from "@shared/sequence-runtime-status";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { apiRequest } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { useToast } from "@/hooks/use-toast";
import { PageTitle } from "@/components/ui/page-header";
import { CrmDataState, CrmPage } from "@/components/crm/CrmPresentation";
import { ReportsHeader } from "@/components/crm/ReportsHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RefreshCw } from "lucide-react";

interface SequenceRow { id: number; name: string; status: string; trigger_type: string; sequence_family: string | null; eligible_consent_tiers: string[] | null; step_count: number; email_steps: number; sms_steps: number; max_delay_days: string | null; active_enrollments: number; completed_enrollments: number }
interface SendingIdentity { id: number; label: string; email_address: string; is_active: boolean; warmup_status: string; daily_limit: number; sent_today: number; bounces_today: number; complaints_today: number; health_score: number; vertical_assignment: string | null; last_used_at: string | null }
interface ReportData {
  runtime: SequenceRuntimeStatus; generatedAt: string;
  summary: { total: number; active: number; paused: number; totalEmailSteps: number; totalSmsSteps: number; dailyCap: number; stallCount: number; activeIdentities: number };
  sendingIdentities: SendingIdentity[]; activeSequences: SequenceRow[]; stalledEnrollments: SequenceRow[]; enrollmentTotals: Record<string, number>; pausedByFamily: Record<string, SequenceRow[]>; sequences: SequenceRow[];
}
const words = (value: string) => value.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const TRIGGER: Record<string, string> = { manual: "Added by hand", form_submission: "Website form", form_submitted: "Website form", inbound_classification: "Reply or enquiry", contact_created: "New contact", call_outcome: "Call result", deal_stage_changed: "Deal stage change" };
const ENROLLMENT: Record<string, string> = { active: "In progress", completed: "Finished", paused: "On hold", cancelled: "Removed", canceled: "Removed", stopped: "Stopped", replied: "Stopped after a reply", unsubscribed: "Unsubscribed" };
const steps = (s: SequenceRow) => [s.email_steps ? plural(Number(s.email_steps), "email") : "", s.sms_steps ? plural(Number(s.sms_steps), "text") : ""].filter(Boolean).join(", ") || "No messages";
const length = (s: SequenceRow) => s.max_delay_days ? `over ${plural(Number(s.max_delay_days), "day")}` : "";

function Row({ s, extra }: { s: SequenceRow; extra?: ReactNode }) {
  return <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm" data-testid={`row-sequence-${s.id}`}>
    <div className="min-w-0 flex-1 basis-56"><p className="truncate font-medium" title={s.name}>{s.name}</p><p className="text-xs text-muted-foreground">Starts from: {TRIGGER[s.trigger_type] ?? words(s.trigger_type)} · {steps(s)} {length(s)}</p></div>{extra}</li>;
}

function AnalysisPanel({ data }: { data: ReportData }) {
  const { toast } = useToast();
  const analyze = useMutation({
    mutationFn: async (): Promise<{ analysis: string; generatedAt: string }> => (await apiRequest("POST", "/api/sequence-report/analyze", {
      summary: data.summary, activeSequences: data.activeSequences, stalledEnrollments: data.stalledEnrollments, sendingIdentities: data.sendingIdentities, enrollmentTotals: data.enrollmentTotals,
      pausedByFamily: Object.fromEntries(Object.entries(data.pausedByFamily).map(([k, v]) => [k, v.map(s => s.name)])),
    })).json(),
    onError: (error) => toast({ title: "The review was not written", description: plainError(error, "The writing assistant did not answer. Try again later."), variant: "destructive" }),
  });
  return <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3"><CardTitle className="text-base">Written review</CardTitle><Button variant="outline" className="min-h-11" onClick={() => analyze.mutate()} disabled={analyze.isPending} data-testid="button-run-analysis">{analyze.isPending ? "Writing, up to 20 seconds…" : analyze.data ? "Write again" : "Write review"}</Button></CardHeader>
    <CardContent className="text-sm">{analyze.data ? <><p className="mb-2 text-xs text-muted-foreground">Written by AI on {formatBusinessDateTime(analyze.data.generatedAt)}. Not saved. Check it against the figures above.</p><div className="max-w-prose whitespace-pre-wrap leading-relaxed">{analyze.data.analysis}</div></> : <p className="text-muted-foreground">AI reads the figures on this page and lists risks and gaps. It changes nothing.</p>}</CardContent></Card>;
}

export default function SequenceReport() {
  return <CrmPage className="space-y-5"><Helmet><title>Sequence report | Liberty Bancard</title></Helmet><ReportsHeader current="sequence-report" /><SequenceFigures /></CrmPage>;
}

function SequenceFigures() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery<ReportData>({ queryKey: ["/api/sequence-report"] });
  const heading = <PageTitle level={2} className="text-lg font-semibold">Sequence report</PageTitle>;
  if (isLoading) return <div className="space-y-4">{heading}<CrmDataState state="loading" message="Loading the sequence report…" /></div>;
  if (isError || !data) return <div className="space-y-4">{heading}<CrmDataState state="unavailable" message="The sequence report could not be loaded." onRetry={() => void refetch()} /></div>;
  const { summary, sendingIdentities, activeSequences, stalledEnrollments, enrollmentTotals, pausedByFamily } = data;
  const paused = data.runtime.globalPause.state;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>{heading}<p className="text-sm text-muted-foreground">Read {formatBusinessDateTime(data.generatedAt)}</p></div>
        <Button variant="outline" className="min-h-11" disabled={isFetching} onClick={() => void refetch()} data-testid="button-refresh-report"><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />{isFetching ? "Refreshing…" : "Refresh"}</Button>
      </div>
      <p className="rounded-lg border bg-card p-3 text-sm" role="status">{paused === "paused" ? "Outreach is paused for the whole CRM. No sequence sends anything until it is turned back on." : paused === "unpaused" ? "Outreach is on. Each message still needs consent and passes the sending checks." : "The CRM could not confirm whether outreach is paused."}</p>
      <dl className="grid grid-cols-2 gap-4 rounded-lg border bg-card p-4 md:grid-cols-4">
        {([["Sequences", summary.total, `${summary.active} active, ${summary.paused} paused`], ["People in progress", enrollmentTotals.active ?? 0, `${enrollmentTotals.completed ?? 0} finished`], ["Waiting in paused sequences", summary.stallCount, "Nothing is sent to them"], ["Sending addresses in use", summary.activeIdentities, `Limit ${summary.dailyCap.toLocaleString("en-US")} emails a day`]] as const).map(([label, value, note]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString("en-US")}</dd><dd className="text-xs text-muted-foreground">{note}</dd></div>)}
      </dl>

      {stalledEnrollments.length > 0 && <Card><CardHeader className="pb-3"><CardTitle className="text-base">Waiting in paused sequences ({summary.stallCount})</CardTitle></CardHeader><CardContent><ul className="divide-y">{stalledEnrollments.map(s => <Row key={s.id} s={s} extra={<span className="tabular-nums">{Number(s.active_enrollments).toLocaleString("en-US")} waiting</span>} />)}</ul></CardContent></Card>}

      <Card><CardHeader className="pb-3"><CardTitle className="text-base">Active sequences ({activeSequences.length})</CardTitle></CardHeader><CardContent>
        {activeSequences.length === 0 ? <p className="text-sm text-muted-foreground">No sequence is active.</p> : <ul className="divide-y">{activeSequences.map(s => <Row key={s.id} s={s} extra={<span className="text-left sm:text-right"><span className="tabular-nums">{Number(s.active_enrollments).toLocaleString("en-US")} in progress</span><span className="block text-xs text-muted-foreground">{s.eligible_consent_tiers?.length ? `Only: ${s.eligible_consent_tiers.map(t => words(t).toLowerCase()).join(", ")}` : "No consent limit set"}</span></span>} />)}</ul>}
      </CardContent></Card>

      <Card><CardHeader className="pb-3"><CardTitle className="text-base">Sending addresses</CardTitle></CardHeader><CardContent>
        {sendingIdentities.length === 0 ? <p className="text-sm text-muted-foreground">No sending address is set up, so no email can go out.</p> : <ul className="divide-y">{sendingIdentities.map(si => (
          <li key={si.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-56"><p className="truncate font-medium">{si.label}</p><p className="truncate text-xs text-muted-foreground" title={si.email_address}>{si.email_address}{si.vertical_assignment ? ` · for ${words(si.vertical_assignment).toLowerCase()}` : ""}{si.last_used_at ? ` · last used ${formatBusinessDate(si.last_used_at)}` : " · never used"}</p></div>
            <span className="text-xs text-muted-foreground">{si.sent_today} of {si.daily_limit} sent today · {plural(si.bounces_today, "bounce")} · {plural(si.complaints_today, "complaint")} · health {si.health_score} of 100</span>
            <Badge variant={si.is_active ? "default" : "secondary"}>{si.is_active ? words(si.warmup_status) : "Off"}</Badge>
          </li>))}</ul>}
      </CardContent></Card>

      <Card><CardHeader className="pb-3"><CardTitle className="text-base">Paused sequences ({summary.paused})</CardTitle></CardHeader><CardContent className="space-y-2">
        {Object.keys(pausedByFamily).length === 0 ? <p className="text-sm text-muted-foreground">No sequence is paused.</p> : Object.entries(pausedByFamily).sort(([a], [b]) => a.localeCompare(b)).map(([family, rows]) => <details key={family} className="rounded-md border"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 text-sm font-medium"><span>{words(family)}</span><span className="font-normal text-muted-foreground">{plural(rows.length, "sequence")}</span></summary><ul className="divide-y px-3">{rows.map(s => <Row key={s.id} s={s} extra={Number(s.active_enrollments) > 0 ? <span className="tabular-nums">{s.active_enrollments} waiting</span> : undefined} />)}</ul></details>)}
      </CardContent></Card>

      {Object.keys(enrollmentTotals).length > 0 && <Card><CardHeader className="pb-3"><CardTitle className="text-base">People in sequences, by status</CardTitle></CardHeader><CardContent><dl className="flex flex-wrap gap-x-8 gap-y-3">{Object.entries(enrollmentTotals).map(([status, n]) => <div key={status}><dt className="text-sm text-muted-foreground">{ENROLLMENT[status] ?? words(status)}</dt><dd className="text-lg font-semibold tabular-nums">{n.toLocaleString("en-US")}</dd></div>)}</dl></CardContent></Card>}

      <AnalysisPanel data={data} />
    </div>
  );
}
