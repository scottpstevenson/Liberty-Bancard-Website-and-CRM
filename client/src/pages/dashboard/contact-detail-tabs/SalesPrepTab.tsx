import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDate } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { RowMenu } from "@/components/crm/RowMenu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { emailStopWords, seriesRefusal, seriesStatus } from "@/lib/contact-section-words";
import { apiRequest } from "@/lib/queryClient";
import { Chip, EmptyPanel, LoadProblem, Panel, SectionLoading, sectionButton } from "./shared";

type CallNotes = {
  callOpener?: string; processorAngle?: string; likelyObjection?: string; recommendedCta?: string; statementAsk?: string;
  talkingPoints?: string[]; objections?: string[]; unavailable?: boolean;
};
type PrepStatus = { sdrSourced: boolean; cached: CallNotes | null; generatedAt: string | null; canGenerate: boolean };
type PrepResult = { output: CallNotes; generatedAt: string };
type EmailCheck = { sdrSourced: boolean; allowed?: boolean; reason?: string };
type Series = { id: number; name: string; status: string; channelsAllowed?: string[] | null; eligibleConsentTiers?: string[] | null };
type SeriesEntry = { id: number; sequenceId: number | null; status: string; createdAt: string | null; nextActionAt?: string | null };

const blockedEmail: Record<string, string> = { bounced: "Their email address bounced, so these may not arrive.", invalid: "Their email address does not work, so these may not arrive.", opted_out: "They asked us to stop emailing them." };
const text = (value: string | undefined) => value?.trim() || null;

function Notes({ notes, writtenAt }: { notes: CallNotes; writtenAt: string | null }) {
  // The first point is already the opening line, so it is not repeated under "Points to make".
  const points = (notes.talkingPoints?.length ? notes.talkingPoints.slice(1) : [notes.processorAngle ?? ""]).map(point => point.trim()).filter(Boolean);
  const objections = (notes.objections?.length ? notes.objections : [notes.likelyObjection ?? ""]).map(item => item.trim()).filter(Boolean);
  const rows = [
    { id: "call-opener", title: "Start with", body: text(notes.callOpener) },
    { id: "processor-angle", title: "Points to make", body: points },
    { id: "recommended-cta", title: "Ask them", body: text(notes.recommendedCta) },
    { id: "statement-ask", title: "Then ask", body: text(notes.statementAsk) },
    { id: "likely-objection", title: "They may say", body: objections },
  ].filter(row => Array.isArray(row.body) ? row.body.length : row.body);
  return (
    <Panel title={<span data-testid="text-sales-prep-heading">Notes for your call</span>} note={<>Written by AI{writtenAt ? <span data-testid="badge-generated-at"> on {formatBusinessDate(writtenAt)}</span> : null}. Check any fact before you say it.</>}>
      <dl className="divide-y text-sm">{rows.map(row => <div key={row.id} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4" data-testid={`card-${row.id}`}>
        <dt className="font-medium">{row.title}</dt>
        <dd className="max-w-[70ch] break-words" data-testid={`text-${row.id}`}>{!Array.isArray(row.body) ? row.body : row.body.length === 1 ? row.body[0] : <ul className="list-disc space-y-1 pl-4">{row.body.map((item, index) => <li key={index}>{item}</li>)}</ul>}</dd>
      </div>)}</dl>
    </Panel>
  );
}

/** Emails this person is getting now, and the ones that ended. */
function FollowUpEmails({ contactId, series }: { contactId: number; series: ReturnType<typeof useSeries> }) {
  const { user } = useAuth(), { toast } = useToast(), queryClient = useQueryClient();
  const [asking, setAsking] = useState<{ entry: SeriesEntry; action: "pause" | "remove" } | null>(null);
  const read = useQuery<SeriesEntry[]>({ queryKey: [`/api/contacts/${contactId}/enrollments`], staleTime: 30_000 });
  const change = useMutation({
    mutationFn: async ({ entry, action }: { entry: SeriesEntry; action: "pause" | "remove" }) => {
      const path = `/api/sequences/${entry.sequenceId}/enrollments/${contactId}`;
      await apiRequest(action === "pause" ? "PATCH" : "DELETE", action === "pause" ? `${path}/pause` : path);
    },
    onSuccess: (_, { action }) => { void queryClient.invalidateQueries({ queryKey: [`/api/contacts/${contactId}/enrollments`] }); setAsking(null); toast({ title: action === "pause" ? "Emails paused" : "Emails stopped" }); },
  });
  if (read.isError) return <LoadProblem what="Follow-up emails" onRetry={() => void read.refetch()} testId="enrollments-error" />;
  if (!read.data) return <SectionLoading label="Loading follow-up emails" />;
  const nameOf = (entry: SeriesEntry) => series.data?.find(item => item.id === entry.sequenceId)?.name ?? "Email series without a name";
  const current = read.data.filter(entry => entry.status === "active" || entry.status === "paused"), past = read.data.filter(entry => !current.includes(entry)).sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")));
  const ended = Array.from(past.reduce((all, entry) => all.set(entry.sequenceId ?? -1, [...(all.get(entry.sequenceId ?? -1) ?? []), entry]), new Map<number, SeriesEntry[]>()));
  // A manager is sent only the series they own, so an empty list is not proof that nothing is being sent.
  const managerNote = user?.role === "manager" ? "Only the series you own are listed." : undefined;
  const nextLine = (entry: SeriesEntry) => {
    if (entry.status === "paused") return "Nothing more will be sent. A paused series cannot be started again here.";
    if (!entry.nextActionAt) return "No date is set for the next email.";
    return `Next email ${new Date(entry.nextActionAt).getTime() < Date.now() ? "was due" : "goes out"} ${formatBusinessDate(entry.nextActionAt)}`;
  };
  return (
    <Panel title="Follow-up emails" note={managerNote} testId="card-active-enrollments">
      {current.length === 0 ? <p className="text-sm text-muted-foreground" data-testid="text-no-enrollments">{managerNote ? "None of your series is sending to them." : "No series is sending to them now."}</p>
        : <ul className="divide-y">{current.map(entry => { const status = seriesStatus(entry.status); return (
          <li key={entry.id} className="flex items-start justify-between gap-2 py-3 text-sm">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="flex flex-wrap items-center gap-2"><span className="break-words font-medium" data-testid={`enrollment-name-${entry.id}`}>{nameOf(entry)}</span><Chip tone={status.tone}>{status.label}</Chip></p>
              <p className="text-muted-foreground" data-testid={`text-next-action-${entry.id}`}>{nextLine(entry)}</p>
            </div>
            {entry.sequenceId && <RowMenu label={`Actions for ${nameOf(entry)}`} testId={`button-enrollment-menu-${entry.id}`}>
              {entry.status === "active" && <DropdownMenuItem onSelect={() => { change.reset(); window.setTimeout(() => setAsking({ entry, action: "pause" }), 0); }} data-testid={`button-pause-enrollment-${entry.id}`}>Pause</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => { change.reset(); window.setTimeout(() => setAsking({ entry, action: "remove" }), 0); }} data-testid={`button-remove-enrollment-${entry.id}`}>Stop these emails</DropdownMenuItem>
            </RowMenu>}
          </li>); })}</ul>}
      {ended.length > 0 && <div className="mt-3 border-t pt-3 text-sm"><p className="font-medium">Earlier</p>
        <ul className="mt-1 space-y-1 text-muted-foreground">{ended.map(([id, entries]) => <li key={id} className="break-words">{nameOf(entries[0])}. {seriesStatus(entries[entries.length - 1].status).label}{entries.length > 1 && <span data-testid={`text-reenrollment-count-${id}`}>, added {entries.length} times</span>}.</li>)}</ul></div>}
      <ConfirmDialog open={!!asking} title={asking?.action === "pause" ? "Pause these emails?" : "Stop these emails?"}
        description={asking?.action === "pause" ? "No more emails from this series will go to them. It cannot be started again from here." : "No more emails from this series will go to them. Emails already sent are not changed."}
        confirmLabel={asking?.action === "pause" ? "Pause emails" : "Stop emails"} destructive={asking?.action === "remove"} busy={change.isPending}
        problem={change.isError ? humanErrorMessage(change.error, "This was not saved. Try again.") : undefined} onConfirm={() => { if (asking) change.mutate(asking); }} onClose={() => setAsking(null)} testId="dialog-change-enrollment" />
    </Panel>
  );
}

const useSeries = (enabled: boolean) => useQuery<Series[]>({ queryKey: ["/api/sequences"], staleTime: 60_000, enabled });

/** Whether they may get marketing email, and a way to start a series. */
function StartEmails({ contactId, canManage, series }: { contactId: number; canManage: boolean; series: ReturnType<typeof useSeries> }) {
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState(""), [confirmed, setConfirmed] = useState(false), [added, setAdded] = useState<string | null>(null);
  const contact = useQuery<{ emailStatus?: string | null; consentTier?: string | null }>({ queryKey: [`/api/contacts/${contactId}`], staleTime: 60_000 });
  const check = useQuery<EmailCheck>({ queryKey: [`/api/contacts/${contactId}/contactability-status`], staleTime: 30_000 });
  const start = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/contacts/${contactId}/sdr-enroll`, { sequenceId: Number(chosen), confirmed: true })).json() as Promise<{ sequenceName?: string }>,
    onSuccess: result => {
      setAdded(result.sequenceName ?? "the series"); setConfirmed(false); setChosen("");
      void queryClient.invalidateQueries({ queryKey: [`/api/contacts/${contactId}/contactability-status`] });
      void queryClient.invalidateQueries({ queryKey: [`/api/contacts/${contactId}/enrollments`] });
    },
  });
  if (check.isError) return <LoadProblem what="Email permission" onRetry={() => void check.refetch()} testId="eligibility-error" />;
  if (!check.data) return <SectionLoading label="Checking email permission" />;
  if (!check.data.sdrSourced) return null;
  // Only series that send nothing but email, and that accept the permission on record. The server checks both again.
  const tier = contact.data?.consentTier;
  const choices = (series.data ?? []).filter(item => item.status === "active" && (!item.channelsAllowed?.length || (item.channelsAllowed.length === 1 && item.channelsAllowed[0] === "email"))
    && (!tier || !item.eligibleConsentTiers?.length || item.eligibleConsentTiers.includes(tier)));
  let already = false, problem = "";
  if (start.isError) {
    const raw = start.error instanceof ApiRequestError ? start.error.rawBody : "";
    already = /"alreadyEnrolled"\s*:\s*true/.test(raw);
    problem = already ? "They are already getting this series." : seriesRefusal(raw) ?? (start.error instanceof ApiRequestError && start.error.status === 409 ? "This series cannot take new people right now. Choose another one." : humanErrorMessage(start.error, "They were not added. Try again."));
  }
  const warning = blockedEmail[contact.data?.emailStatus ?? ""];
  return (
    <Panel title="Start a series of emails" testId="card-outreach-eligibility">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        {check.data.allowed ? <><Chip tone="good" testId="badge-eligibility-allowed">Email allowed</Chip><span className="text-muted-foreground">You may send them marketing email.</span></>
          : <><Chip tone="bad" testId="badge-eligibility-blocked">No marketing email</Chip><span data-testid="text-eligibility-reason">{emailStopWords(check.data.reason)}</span></>}
      </p>
      {added && <p role="status" className="mt-3 text-sm font-medium" data-testid="text-enroll-success">Added to {added}.</p>}
      {check.data.allowed && (!canManage ? <p className="mt-3 text-sm text-muted-foreground" data-testid="text-ask-manager">Ask a manager to add them to an email series.</p>
        : series.isError ? <div className="mt-3"><LoadProblem what="Email series" onRetry={() => void series.refetch()} testId="sequences-error" /></div>
        : !series.data ? <p role="status" className="mt-3 text-sm text-muted-foreground" data-testid="loader-sequences">Loading email series…</p>
        : choices.length === 0 ? <p className="mt-3 text-sm text-muted-foreground" data-testid="text-no-sequences">No email series that fits them is running.</p>
        : <form className="mt-4 max-w-xl space-y-4" onSubmit={event => { event.preventDefault(); if (chosen && confirmed) start.mutate(); }}>
          <div className="space-y-2">
            <Label htmlFor={`series-${contactId}`}>Email series</Label>
            <select id={`series-${contactId}`} className="block min-h-11 w-full rounded-md border border-input bg-background px-3 text-base lg:min-h-9 lg:text-sm" value={chosen} onChange={event => { setChosen(event.target.value); setConfirmed(false); setAdded(null); start.reset(); }} data-testid="select-sequence">
              <option value="">Choose a series</option>{choices.map(item => <option key={item.id} value={item.id} data-testid={`option-sequence-${item.id}`}>{item.name}</option>)}
            </select>
          </div>
          {warning && <p className="text-sm font-medium text-amber-800 dark:text-amber-300" data-testid="alert-email-blocked">{warning}</p>}
          {chosen && <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm"><Checkbox className="mt-0.5" checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} data-testid="checkbox-confirm-enroll" /><span>They agreed to get marketing emails from us.</span></label>}
          {problem && <p role="alert" className="text-sm text-destructive" data-testid={already ? "text-already-enrolled" : "text-enroll-problem"}>{problem}</p>}
          <Button type="submit" size="sm" className={sectionButton} disabled={!chosen || !confirmed || start.isPending} data-testid="button-enroll-submit">{start.isPending ? "Adding…" : "Start emails"}</Button>
        </form>)}
    </Panel>
  );
}

export function SalesPrepTab({ contactId }: { contactId: number }) {
  return <Prep key={contactId} contactId={contactId} />;
}

function Prep({ contactId }: { contactId: number }) {
  const { user } = useAuth(), canManage = user?.role === "admin" || user?.role === "manager";
  const read = useQuery<PrepStatus>({ queryKey: [`/api/contacts/${contactId}/sales-prep`] });
  const series = useSeries(canManage);
  const write = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/contacts/${contactId}/sales-prep/generate`)).json() as Promise<PrepResult>,
    onSuccess: () => void read.refetch(),
  });
  if (read.isError) return <LoadProblem what="Sales prep" onRetry={() => void read.refetch()} testId="sales-prep-error" />;
  if (!read.data) return <SectionLoading label="Loading sales prep" testId="loader-sales-prep" />;
  if (!read.data.sdrSourced) return <EmptyPanel title="No sales prep for this contact" testId="text-not-sdr-sourced">Sales prep is only for leads that our prospecting team found.</EmptyPanel>;
  const written = write.data && !write.data.output.unavailable ? write.data : null, notes = read.data.cached && !read.data.cached.unavailable ? read.data.cached : written?.output ?? null;
  const failed = write.isError ? humanErrorMessage(write.error, "The notes were not written. Try again.") : write.data?.output.unavailable ? "The notes could not be written right now. Try again later, or open the scripts under Training." : "";
  return (
    <div className="space-y-4">
      {notes ? <Notes notes={notes} writtenAt={read.data.cached ? read.data.generatedAt : written?.generatedAt ?? null} />
        : <EmptyPanel title="Get ready for your call" testId="text-no-cache" action={<Button size="sm" className={sectionButton} onClick={() => write.mutate()} disabled={write.isPending} data-testid="button-generate-sales-prep">{write.isPending ? "Writing…" : "Write my call notes"}</Button>}>
          AI writes an opening line, points to make, questions to ask and what they may push back on. It uses their industry and the processor on record.
        </EmptyPanel>}
      {!notes && failed && <p role="alert" className="text-sm text-destructive" data-testid="text-sales-prep-problem">{failed}</p>}
      {canManage ? <FollowUpEmails contactId={contactId} series={series} /> : <EmptyPanel title="Ask a manager about follow-up emails" testId="enrollments-managers-only">Only managers can see which email series are sending to this person.</EmptyPanel>}
      <StartEmails contactId={contactId} canManage={canManage} series={series} />
    </div>
  );
}
