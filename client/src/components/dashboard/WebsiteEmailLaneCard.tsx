import { formatBusinessDateTime } from "@shared/crm-format";
import { humanErrorMessage } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2, MailCheck } from "lucide-react";
import { apiRequest, queryClient, parseApiRequestError } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  describeWebsiteEmailReason, WEBSITE_PROGRAM_EXPLANATION, WEBSITE_SOURCE_LABELS, WEBSITE_SOURCE_PROGRAMS,
} from "@/lib/website-email-reasons";
import {
  applyServerLane, describeChange, diffAgainstSaved, draftFromLane, editDraft, editMapping, hasUnsavedEdits, proposedFromDraft,
  rebaseOnServer, reloadFromServer, snapshotKey, type LaneEditSession, type LaneStatus,
} from "@/lib/website-lane-draft";

export interface WebsiteEmailStatus {
  generatedAt: string;
  lane: {
    effectiveState: "closed" | "open" | "revoked" | "malformed";
    revision: number | null;
    senderAccount: string | null;
    senderCategory: string | null;
    eligibilityStartsAt: string | null;
    dailyLimit: number | null;
    sourceProgramMap: Record<string, Record<string, number>>;
  };
  sender: { category: string; replyTo: string; replyPathProven: boolean; account: string | null } | null;
  reader: { account: string | null; state: string; lastSuccessAt: string | null; lastError: string | null; hasCursor: boolean; unappliedEvidence: number; freshWithinMs: number };
  ledger: { acceptsGmail: boolean };
  capacity: { used: number; limit: number | null; day: string };
  warmRevisions: Array<{ id: number; program: string; state: string; steps: number; unsupportedSteps: number; sourceSequenceId: number | null; snapshotHash: string; createdAt: string; approvedAt: string | null }>;
  intents: Array<{ program: string; state: string; reason: string | null; count: number }>;
  admissions: Array<{ program: string; state: string; count: number }>;
  receipts: Array<{ outcome: string; count: number }>;
  uncertainReceipts: Array<{ id: number; admissionId: number | null; contactId: number | null; stepOrder: number; createdAt: string }>;
  meaning: Record<string, string>;
}

interface LaneReview { ok: boolean; problems: string[]; currentRevision: number; nextRevision: number; effectiveEligibilityStartsAt: string | null }

export const WEBSITE_EMAIL_STATUS_KEY = ["/api/admin/website-email/status"];

const STATE_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  open: "default", closed: "secondary", revoked: "destructive", malformed: "destructive",
};

const STATE_TEXT: Record<string, string> = {
  open: "People who fill in a website form after the start time below can get these emails. Nothing sends while outreach is paused.",
  revoked: "This was shut down. Everyone who was due an email was removed, and nothing is sent.",
  malformed: "The saved settings are damaged, so nothing is sent. Save them again below.",
};

const when = (iso: string | null) => (iso ? formatBusinessDateTime(iso) : "never");
const CLOSED_TEXT = "Nobody is added and nothing is sent. This is how it starts.";
const STATE_LABEL: Record<string, string> = { open: "Open", closed: "Closed", revoked: "Shut down", malformed: "Settings damaged" };
const programLabel = (program: string) => (program === "nurture" ? "Opted-in nurture" : program === "requested_followup" ? "Requested follow-up" : plainLabel(program));
const ageOf = (iso: string | null) => {
  if (!iso) return null;
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return seconds < 120 ? `${seconds} seconds ago` : seconds < 7200 ? `${Math.round(seconds / 60)} min ago` : `${Math.round(seconds / 3600)} hours ago`;
};

/** Readiness card for the narrow website email lane: read-only facts for admins and managers, explicit controls for admins. */
export function WebsiteEmailLaneCard({ canControl }: { canControl: boolean }) {
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<WebsiteEmailStatus>({ queryKey: WEBSITE_EMAIL_STATUS_KEY, refetchInterval: 30_000 });

  // The editor works on a session over the SAVED revision: it starts from what is saved, keeps unsaved edits across the 30 s
  // refetch, and asks before carrying edits onto a revision someone else saved in the meantime.
  const [session, setSession] = useState<LaneEditSession | null>(null);
  const [understood, setUnderstood] = useState(false);
  const [review, setReview] = useState<{ key: string; value: LaneReview } | null>(null);
  const [resolving, setResolving] = useState<{ id: number; resolution: "accepted" | "not_sent" } | null>(null);

  const laneKey = data ? snapshotKey(data.lane) : null;
  if (data && laneKey !== null && (!session || session.seenKey !== laneKey)) setSession(applyServerLane(session, data.lane));
  const live = session ?? (data ? applyServerLane(null, data.lane) : null);

  const draft = live?.draft ?? null;
  const status: LaneStatus = draft?.status ?? "closed";
  const senderAccount = draft?.senderAccount ?? "";
  const dailyLimit = draft?.dailyLimit ?? "0";
  const mapping = useMemo(() => draft?.mapping ?? {}, [draft]);
  const conflict = live?.conflict ?? null;
  const dirty = live ? hasUnsavedEdits(live) : false;
  const changes = useMemo(() => (live ? diffAgainstSaved(live.baseline, live.draft) : []), [live]);
  const edit = (change: (s: LaneEditSession) => LaneEditSession) => {
    setSession((current) => {
      const base = current ?? (data ? applyServerLane(null, data.lane) : null);
      return base ? change(base) : current;
    });
  };
  const setStatus = (value: LaneStatus) => edit((s) => editDraft(s, { status: value }));
  const setSenderAccount = (value: string) => edit((s) => editDraft(s, { senderAccount: value }));
  const setDailyLimit = (value: string) => edit((s) => editDraft(s, { dailyLimit: value }));
  const setMappingValue = (key: string, value: string) => edit((s) => editMapping(s, key, value));
  const resolveConflict = (how: "reload" | "keep") => {
    edit((s) => (how === "reload" ? reloadFromServer(s) : rebaseOnServer(s)));
    setReview(null);
    setUnderstood(false);
  };

  const hiddenMappings = useMemo(() => Object.entries(mapping).filter(([key, value]) => {
    if (!value) return false;
    const [source, program] = key.split("::");
    return !(WEBSITE_SOURCE_PROGRAMS[source] ?? []).includes(program);
  }).length, [mapping]);

  const approved = useMemo(() => (data?.warmRevisions ?? []).filter((r) => r.state === "approved" && r.unsupportedSteps === 0), [data]);

  const proposed = useMemo(() => proposedFromDraft(draft ?? draftFromLane({
    effectiveState: "closed", revision: null, senderAccount: null, dailyLimit: null, sourceProgramMap: {},
  })), [draft]);
  // A review belongs to the exact input AND the saved revision it was measured against.
  const proposedKey = `${live?.baseline.revision ?? 0}:${JSON.stringify(proposed)}`;
  const currentReview = review && review.key === proposedKey ? review.value : null;

  const previewMutation = useMutation({
    // The review is keyed by the input and saved revision captured when the preview was requested, never by later edits.
    mutationFn: async (input: { body: typeof proposed; key: string }) => {
      if (conflict) throw new Error("Choose which settings to use first.");
      if (!Number.isInteger(input.body.dailyLimit)) throw new Error("Enter a whole number for the daily limit.");
      const res = await apiRequest("POST", "/api/admin/website-email/config/preview", input.body);
      return (await res.json()) as LaneReview;
    },
    onSuccess: (value, input) => setReview({ key: input.key, value }),
    onError: (e: Error) => toast({ title: "Settings not checked", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (conflict) throw new Error("Choose which settings to use first.");
      if (!currentReview) throw new Error("Check these settings first.");
      const res = await apiRequest("POST", "/api/admin/website-email/config", { ...proposed, expectedRevision: currentReview.currentRevision });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Settings saved", description: "Nothing was sent." });
      setReview(null);
      setUnderstood(false);
      queryClient.invalidateQueries({ queryKey: WEBSITE_EMAIL_STATUS_KEY });
    },
    onError: (e: Error) => {
      const parsed = parseApiRequestError(e.message);
      toast({ title: "Settings not saved", description: describeWebsiteEmailReason(parsed.code) || humanErrorMessage(e), variant: "destructive" });
      setReview(null);
      queryClient.invalidateQueries({ queryKey: WEBSITE_EMAIL_STATUS_KEY });
    },
  });

  const readerMutation = useMutation({
    mutationFn: async (action: "open" | "close") => (await apiRequest("POST", `/api/admin/website-email/reader/${action}`, {})).json(),
    onSuccess: (_result, action) => {
      toast({ title: action === "open" ? "Reading replies" : "Stopped reading replies" });
      queryClient.invalidateQueries({ queryKey: WEBSITE_EMAIL_STATUS_KEY });
    },
    onError: (e: Error) => toast({ title: "Not changed", description: describeWebsiteEmailReason(parseApiRequestError(e.message).code) || humanErrorMessage(e), variant: "destructive" }),
  });

  const resolveMutation = useMutation({
    mutationFn: async (input: { id: number; resolution: "accepted" | "not_sent" }) =>
      (await apiRequest("POST", `/api/admin/website-email/receipts/${input.id}/resolve`, { resolution: input.resolution })).json(),
    onSuccess: () => { setResolving(null); queryClient.invalidateQueries({ queryKey: WEBSITE_EMAIL_STATUS_KEY }); },
    onError: (e: Error) => { setResolving(null); toast({ title: "Not recorded", description: humanErrorMessage(e), variant: "destructive" }); },
  });

  const state = data?.lane.effectiveState ?? "closed";
  const needsAcknowledgement = status === "open";
  const canSave = Boolean(currentReview?.ok) && !conflict && (!needsAcknowledgement || understood) && !saveMutation.isPending;

  return (
    <Card data-testid="card-website-email-lane">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <MailCheck className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-base">Emails to website leads</CardTitle>
          {data && (
            <Badge variant={STATE_VARIANT[state] ?? "outline"} className="text-xs" data-testid="badge-website-lane-state">
              {STATE_LABEL[state] ?? STATE_LABEL.malformed}
            </Badge>
          )}
        </div>
        <CardDescription>
          Follow-up from our own Gmail to people who filled in a website form. It is separate from outreach to new leads and from texts,
          and it never switches outreach back on.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : isError || !data ? (
          <p className="text-sm text-destructive" data-testid="text-website-lane-error">This could not be loaded, so we cannot say whether it is open. Refresh the page to try again.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground" data-testid="text-website-lane-meaning">{STATE_TEXT[state] ?? CLOSED_TEXT}</p>

            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="list-website-lane-facts">
              <Fact label="Settings version" value={data.lane.revision === null ? "none (default closed)" : String(data.lane.revision)} />
              <Fact label="Sender account" value={data.lane.senderAccount ?? "not selected"} />
              <Fact label="Counts requests from" value={data.lane.eligibilityStartsAt ? when(data.lane.eligibilityStartsAt) : "not set"} />
              <Fact label="Daily limit" value={data.lane.dailyLimit === null ? "not set" : String(data.lane.dailyLimit)} />
              <Fact label="Sent or about to send today" value={`${data.capacity.used}${data.capacity.limit === null ? "" : ` of ${data.capacity.limit}`}`} testId="text-website-lane-capacity" />
              <Fact
                label="Replies reach us"
                value={data.sender ? (data.sender.replyPathProven ? `proven (${data.sender.replyTo})` : `not proven (${data.sender.replyTo})`) : "unavailable"}
                testId="text-website-lane-reply-path"
              />
              <Fact
                label="Reading replies"
                value={`${plainLabel(data.reader.state)}${data.reader.lastSuccessAt ? `, last read ${ageOf(data.reader.lastSuccessAt)}` : ", no success yet"}`}
                testId="text-website-lane-reader"
              />
              <Fact label="Replies not matched to a person" value={String(data.reader.unappliedEvidence)} />
              <Fact
                label="Ready to record Gmail messages"
                value={data.ledger.acceptsGmail ? "yes" : "no, the database needs an update first"}
                testId="text-website-lane-ledger"
              />
            </dl>
            {data.reader.lastError && (
              <div data-testid="text-website-lane-reader-error">
                <p className="text-sm text-destructive">The last attempt to read replies failed.</p>
                <TechnicalDetails testId="details-website-lane-reader-error" label="Technical details" text={data.reader.lastError} />
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-3">
              <CountList title="Requests" rows={data.intents.map((r) => ({ key: `${r.program}/${r.state}/${r.reason ?? ""}`, label: `${programLabel(r.program)}, ${plainLabel(r.state).toLowerCase()}${r.reason ? `. ${describeWebsiteEmailReason(r.reason)}` : ""}`, count: r.count }))} testId="list-website-lane-intents" />
              <CountList title="People being emailed" rows={data.admissions.map((r) => ({ key: `${r.program}/${r.state}`, label: `${programLabel(r.program)}, ${plainLabel(r.state).toLowerCase()}`, count: r.count }))} testId="list-website-lane-admissions" />
              <CountList title="Emails tried" rows={data.receipts.map((r) => ({ key: r.outcome, label: r.outcome === "accepted" ? "Accepted by Gmail, which does not prove it arrived" : plainLabel(r.outcome), count: r.count }))} testId="list-website-lane-receipts" />
            </div>

            {data.uncertainReceipts.length > 0 && (
              <div className="space-y-2 rounded-md border border-input p-3" data-testid="section-website-lane-uncertain">
                <p className="text-sm font-medium">Emails that may or may not have gone out</p>
                <p className="text-xs text-muted-foreground">Gmail did not answer. They are never sent again by themselves: look in the mailbox, then say here what you found.</p>
                {data.uncertainReceipts.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>Email {r.stepOrder + 1}, tried {when(r.createdAt)}</span>
                    {canControl ? (
                      <span className="flex gap-2">
                        <Button size="sm" variant="outline" className="min-h-11" onClick={() => setResolving({ id: r.id, resolution: "not_sent" })} data-testid={`button-resolve-not-sent-${r.id}`}>Not in the mailbox</Button>
                        <Button size="sm" variant="outline" className="min-h-11" onClick={() => setResolving({ id: r.id, resolution: "accepted" })} data-testid={`button-resolve-accepted-${r.id}`}>Found in the mailbox</Button>
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Approve the emails on the <Link href="/dashboard/sequences" className="underline">Sequences page</Link>. Switch background
              sending on the <Link href="/dashboard/activation" className="underline">Activation panel</Link>. Updated {when(data.generatedAt)}.
            </p>

            {canControl ? (
              <div className="space-y-4 border-t pt-4" data-testid="section-website-lane-controls">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">Reading replies</span>
                  <Button size="sm" variant="outline" className="min-h-11" disabled={readerMutation.isPending} onClick={() => readerMutation.mutate("open")} data-testid="button-website-reader-open">Start reading replies</Button>
                  <Button size="sm" variant="outline" className="min-h-11" disabled={readerMutation.isPending} onClick={() => readerMutation.mutate("close")} data-testid="button-website-reader-close">Stop reading replies</Button>
                  <span className="text-xs text-muted-foreground">Reads new replies only. Older mail is not read and nothing is sent.</span>
                </div>

                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium">Settings</legend>
                  <p className="text-xs text-muted-foreground" data-testid="text-website-lane-draft-source">
                    {live?.baseline.revision == null
                      ? "Nothing has been saved yet; these fields show the closed starting point."
                      : `These fields start from saved revision ${live.baseline.revision}.`}
                    {dirty ? " You have unsaved edits." : ""}
                  </p>
                  {conflict && (
                    <div className="space-y-2 rounded-md border border-input p-3 text-sm" role="alert" data-testid="section-website-lane-conflict">
                      <p className="font-medium">Someone else saved new settings while you were editing.</p>
                      <p className="text-muted-foreground">
                        They saved revision {conflict.revision ?? "none"}; you started from {live?.baseline.revision ?? "none"}. Your edits are kept. Choose which to use before you save.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" className="min-h-11" onClick={() => resolveConflict("reload")} data-testid="button-website-lane-reload">
                          Reload revision {conflict.revision ?? "none"} (discard my edits)
                        </Button>
                        <Button variant="outline" className="min-h-11" onClick={() => resolveConflict("keep")} data-testid="button-website-lane-keep">
                          Keep my edits on revision {conflict.revision ?? "none"}
                        </Button>
                      </div>
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="website-lane-status">Status</Label>
                      <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                        <SelectTrigger id="website-lane-status" className="min-h-11" data-testid="select-website-lane-status"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="closed">Closed</SelectItem>
                          <SelectItem value="open">Open</SelectItem>
                          <SelectItem value="revoked">Shut down</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="website-lane-sender">Sender account</Label>
                      <Input id="website-lane-sender" className="min-h-11" value={senderAccount} onChange={(e) => setSenderAccount(e.target.value)} placeholder="accounts@libertybancard.com" data-testid="input-website-lane-sender" />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="website-lane-limit">Most emails a day</Label>
                      <Input id="website-lane-limit" className="min-h-11" inputMode="numeric" value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} data-testid="input-website-lane-limit" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">Which approved emails each form uses{approved.length === 0 ? ". None are approved yet: create and approve them on the Sequences page" : ""}.</p>
                    {Object.entries(WEBSITE_SOURCE_PROGRAMS).map(([source, programs]) => (
                      <div key={source} className="grid items-center gap-2 sm:grid-cols-[12rem_1fr]">
                        <span className="text-sm">{WEBSITE_SOURCE_LABELS[source]}</span>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {programs.map((program) => {
                            const key = `${source}::${program}`;
                            return (
                              <Select key={key} value={mapping[key] || "none"} onValueChange={(v) => setMappingValue(key, v === "none" ? "" : v)}>
                                <SelectTrigger className="min-h-11" aria-label={`${WEBSITE_SOURCE_LABELS[source]}, ${programLabel(program)}`} data-testid={`select-map-${source.split("|")[1]}-${program}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">{program === "nurture" ? "No nurture" : "No follow-up"}</SelectItem>
                                  {approved.filter((r) => r.program === program).map((r) => (
                                    <SelectItem key={r.id} value={String(r.id)}>Revision {r.id} ({r.steps} step{r.steps === 1 ? "" : "s"})</SelectItem>
                                  ))}
                                  {mapping[key] && !approved.some((r) => r.program === program && String(r.id) === mapping[key]) ? (
                                    <SelectItem value={mapping[key]}>Revision {mapping[key]} (saved; not currently approved)</SelectItem>
                                  ) : null}
                                </SelectContent>
                              </Select>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <p className="text-xs text-muted-foreground"><span data-testid="text-website-lane-programs">{WEBSITE_PROGRAM_EXPLANATION}.</span></p>
                    {hiddenMappings > 0 ? (
                      <p className="text-xs text-muted-foreground" data-testid="text-website-lane-hidden-mappings">
                        {hiddenMappings} saved {hiddenMappings === 1 ? "choice" : "choices"} for a form not listed here will stay as {hiddenMappings === 1 ? "it is" : "they are"}.
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-1 text-sm" data-testid="section-website-lane-diff">
                    <p className="font-medium">
                      {live?.baseline.revision == null ? "What will change" : `Changes from saved revision ${live.baseline.revision}`}
                    </p>
                    {changes.length === 0 ? (
                      <p className="text-xs text-muted-foreground" data-testid="text-website-lane-no-changes">No changes: this matches what is saved.</p>
                    ) : (
                      <ul className="list-disc pl-5 text-xs" data-testid="list-website-lane-diff">
                        {changes.map((c) => (
                          <li key={`${c.field}:${c.label}`} className={c.removed ? "text-destructive" : undefined}>{describeChange(c)}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="min-h-11" disabled={previewMutation.isPending || Boolean(conflict)} onClick={() => previewMutation.mutate({ body: proposed, key: proposedKey })} data-testid="button-website-lane-preview">
                      {previewMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Check these settings
                    </Button>
                  </div>
                  {currentReview && (
                    <div className={`rounded-md border p-3 text-sm ${currentReview.ok ? "border-input" : "border-destructive/50"}`} role="status" data-testid="section-website-lane-review">
                      {currentReview.ok ? (
                        <p>This passes every check. Saving makes revision {currentReview.nextRevision}{currentReview.effectiveEligibilityStartsAt ? `, for requests received after ${when(currentReview.effectiveEligibilityStartsAt)}` : ""}. Saving sends nothing.</p>
                      ) : (
                        <div>
                          <p className="font-medium">Fix these before saving:</p>
                          <ul className="list-disc pl-5" data-testid="list-website-lane-problems">
                            {currentReview.problems.map((p) => <li key={p}>{describeWebsiteEmailReason(p)}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  {needsAcknowledgement && (
                    <div className="flex items-start gap-2 min-h-11">
                      <Checkbox id="website-lane-ack" checked={understood} onCheckedChange={(c) => setUnderstood(c === true)} data-testid="checkbox-website-lane-ack" />
                      <Label htmlFor="website-lane-ack" className="text-sm leading-snug">
                        I understand that once outreach is resumed, website leads who asked for a follow-up or opted in will get emails from this account, up to the daily limit.
                      </Label>
                    </div>
                  )}
                  <Button className="min-h-11" disabled={!canSave} onClick={() => saveMutation.mutate()} data-testid="button-website-lane-save">
                    {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save settings
                  </Button>
                </fieldset>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Only an administrator can change these settings.</p>
            )}
          </>
        )}
      </CardContent>

      <AlertDialog open={resolving !== null} onOpenChange={(o) => { if (!o) setResolving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{resolving?.resolution === "accepted" ? "Record that Gmail accepted this message?" : "Record that this message was not sent?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {resolving?.resolution === "accepted"
                ? "Use this only after finding the sent message in the mailbox. It is recorded as sent and is not sent again."
                : "Use this only after confirming the message is not in the mailbox. It will be tried once more, and never sent twice."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => resolving && resolveMutation.mutate(resolving)} data-testid="button-website-resolve-confirm">Record</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function Fact({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex justify-between gap-4 border-b py-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right" data-testid={testId}>{value}</dd>
    </div>
  );
}

function CountList({ title, rows, testId }: { title: string; rows: Array<{ key: string; label: string; count: number }>; testId: string }) {
  return (
    <div className="space-y-1" data-testid={testId}>
      <p className="text-sm font-medium">{title}</p>
      {rows.length === 0 ? <p className="text-xs text-muted-foreground">None.</p> : (
        <ul className="space-y-0.5 text-xs">
          {rows.map((r) => (
            <li key={r.key} className="flex justify-between gap-3"><span className="text-muted-foreground">{r.label}</span><span className="tabular-nums">{r.count}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Read-only summary for the Activation panel. It reports the lane state and capacity and links to the one place where the
 * lane is configured; it has no control that enables anything.
 */
export function WebsiteEmailLaneSummary() {
  const { data, isLoading, isError } = useQuery<WebsiteEmailStatus>({ queryKey: WEBSITE_EMAIL_STATUS_KEY, refetchInterval: 30_000 });
  const state = data?.lane.effectiveState ?? "closed";
  return (
    <Card data-testid="card-website-email-lane-summary">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <MailCheck className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-base">Emails to website leads</CardTitle>
          {data && <Badge variant={STATE_VARIANT[state] ?? "outline"} className="text-xs" data-testid="badge-website-lane-summary-state">{STATE_LABEL[state] ?? STATE_LABEL.malformed}</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : isError || !data ? (
          <p className="text-destructive" data-testid="text-website-lane-summary-error">This could not be loaded, so we cannot say whether it is open.</p>
        ) : (
          <p className="text-muted-foreground" data-testid="text-website-lane-summary">
            {STATE_TEXT[state] ?? CLOSED_TEXT} Sent or about to send today: {data.capacity.used}{data.capacity.limit === null ? "" : ` of ${data.capacity.limit}`}.
            Reading replies: {plainLabel(data.reader.state).toLowerCase()}.
          </p>
        )}
        <p className="text-muted-foreground">
          The controls on this tab do not change it. Its settings are on the{" "}
          <Link href="/dashboard/outbound-readiness" className="underline" data-testid="link-website-lane-outbound-readiness">Outbound Launch Readiness page</Link>.
        </p>
      </CardContent>
    </Card>
  );
}
