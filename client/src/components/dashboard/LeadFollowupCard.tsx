import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import type { LeadDecision, LeadFollowupInput, LeadFollowupSettings } from "@shared/lead-followup";

interface Status {
  settings: LeadFollowupSettings;
  ready: { firstEmail: boolean; repliesRead: boolean; texting: "ready" | "not_connected" | "carrier_approval_required"; postalAddress: boolean; backup: boolean };
  lastRun: { at: string; unreadTextAnswers?: number } | null;
  leads: Array<{ requestId: string; contactId: number; name: string; businessName: string | null; waitingSince: string | null; next: LeadDecision }>;
}
interface Preview {
  firstEmails: Array<{ label: string; subject: string; body: string }>;
  followUps: Array<{ tip: boolean; day: number; channel: "email" | "sms"; subject?: string; body: string }>;
}
interface Staff { id: string; name: string; email: string }

const KEY = ["/api/admin/lead-followup"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STOPPED: Record<string, string> = {
  replied: "Stopped: they replied", booked: "Stopped: they booked", applied: "Stopped: they applied", newer_request: "Stopped: they sent a newer request",
  staff_replied: "Stopped: someone answered them", stopped_by_staff: "Stopped by staff", deal_moved_on: "Stopped: the deal moved on",
  blocked: "Stopped: do not contact", other_series: "Stopped: other follow-up is running", finished: "Finished",
};
/** 17.5 is 5:30 PM, shown as 17:30 to the time field. */
const clock = (h: number) => `${String(Math.floor(h) % 24).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
const hours = (value: string) => Number(value.slice(0, 2)) + Number(value.slice(3, 5)) / 60;
const describe = (n: LeadDecision) => n.kind === "stop" ? STOPPED[n.reason] ?? "Stopped"
  : n.kind === "wait" && n.reason === "reply_check" ? "Waiting: replies are not being read"
  : n.kind === "wait" && n.reason === "first_email" ? "Waiting for the first email" : "Running";

export function LeadFollowupCard({ canControl }: { canControl: boolean }) {
  const { toast } = useToast();
  const [edited, setEdited] = useState<Partial<LeadFollowupInput>>({});
  const [showWords, setShowWords] = useState(false);
  const status = useQuery<Status>({ queryKey: KEY });
  const words = useQuery<Preview>({ queryKey: ["/api/admin/lead-followup/preview"], enabled: showWords });
  const staff = useQuery<Staff[]>({ queryKey: ["/api/records/staff?reviewers=true"], enabled: canControl });
  const save = useMutation({
    mutationFn: (body: LeadFollowupInput) => apiRequest("PUT", KEY[0], body),
    onSuccess: async (_r, body) => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      setEdited({});
      toast({ title: !body.enabled ? "Lead follow-up saved. It is off" : body.testOnly ? "Lead follow-up saved. It is on for your test only" : "Lead follow-up saved. It is on for new leads" });
    },
    onError: (e: Error) => toast({ title: "Lead follow-up was not saved", description: humanErrorMessage(e, "Try again."), variant: "destructive" }),
  });
  const mark = useMutation({
    mutationFn: (v: { id: string; mark: "stop" | "answered" }) => apiRequest("POST", `/api/admin/lead-followup/${v.id}/${v.mark}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onError: (e: Error) => toast({ title: "Nothing was changed", description: humanErrorMessage(e, "Try again."), variant: "destructive" }),
  });

  const data = status.data;
  const saved: LeadFollowupInput | null = data ? (({ enabledAt: _enabledAt, tipsEnabledAt: _tipsEnabledAt, ...rest }) => rest)(data.settings) : null;
  const form = saved && { ...saved, ...edited };
  const set = (patch: Partial<LeadFollowupInput>) => setEdited((e) => ({ ...e, ...patch }));
  const missing = data ? [
    !data.ready.firstEmail && "Turn on receipts for sales requests above, so the first email can go out.",
    !data.ready.repliesRead && "Turn on reply reading for the support mailbox. Until then only the first email goes out.",
    !data.ready.postalAddress && "Add the company mailing address. Follow-up emails need it.",
    form?.textsEnabled && data.ready.texting === "not_connected" && "Connect GoHighLevel before texts can go out.",
    form?.textsEnabled && data.ready.texting === "carrier_approval_required" && "Record the carrier approval for texting before texts can go out.",
  ].filter((x): x is string => !!x) : [];

  return (
    <Card data-testid="card-lead-followup">
      <CardHeader>
        <div className="flex items-center gap-2">
          <MessagesSquare className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          <CardTitle className="text-base">Lead follow-up</CardTitle>
          {data && <Badge variant={data.settings.enabled ? "default" : "secondary"} className="text-xs" data-testid="badge-lead-followup">{!data.settings.enabled ? "Off" : data.settings.testOnly ? "Test only" : "On"}</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          New website, Facebook and Instagram leads get a personal first email, then a few short follow-ups over two weeks. It stops when they reply, book or apply, and sends a reminder if nobody answers them.
        </p>
        {status.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !data || !form ? (
          <p role="alert" className="text-sm text-destructive">Lead follow-up could not be loaded. Refresh the page to try again.</p>
        ) : (
          <>
            {missing.length > 0 && (
              <div className="space-y-1 text-sm" data-testid="lead-followup-missing">
                <p className="font-medium">Before it can do everything</p>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            )}
            {canControl && (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(form); }}>
                <fieldset className="space-y-1">
                  <legend className="sr-only">What is sent</legend>
                  <div className="flex min-h-11 items-center gap-2"><Checkbox id="lf-on" checked={form.enabled} onCheckedChange={(v) => set({ enabled: v === true })} data-testid="checkbox-lead-followup" /><Label htmlFor="lf-on">Follow up with new website and Meta leads</Label></div>
                  <div className="flex min-h-11 items-center gap-2"><Checkbox id="lf-text" checked={form.textsEnabled} onCheckedChange={(v) => set({ textsEnabled: v === true })} /><Label htmlFor="lf-text">Also text leads who agreed to texts</Label></div>
                  <div className="flex min-h-11 items-center gap-2"><Checkbox id="lf-tips" checked={form.tipsEnabled} onCheckedChange={(v) => set({ tipsEnabled: v === true })} data-testid="checkbox-lead-followup-tips" /><Label htmlFor="lf-tips">Then send ten education emails over six weeks to people told about our tips</Label></div>
                  <div className="flex min-h-11 items-center gap-2"><Checkbox id="lf-test" checked={form.testOnly} onCheckedChange={(v) => set({ testOnly: v === true })} data-testid="checkbox-lead-followup-test" /><Label htmlFor="lf-test">Test it on one person only</Label></div>
                  {form.testOnly && (
                    <div className="space-y-4 rounded-md border p-4" data-testid="lead-followup-test">
                      <p id="lf-test-help" className="text-sm text-muted-foreground">Only a form sent with this email address and phone number gets the follow-up, and those messages are real. Everyone else gets the usual confirmation email. Fill in the form with a normal name and business name. Forms marked as a test are skipped.</p>
                      <div className="space-y-4">
                        <div className="space-y-1"><Label htmlFor="lf-test-email">Test email address</Label><Input id="lf-test-email" type="email" required aria-describedby="lf-test-help" value={form.testEmail ?? ""} onChange={(e) => set({ testEmail: e.target.value || null })} /></div>
                        <div className="space-y-1"><Label htmlFor="lf-test-phone">Test phone number</Label><Input id="lf-test-phone" type="tel" required aria-describedby="lf-test-help" value={form.testPhone ?? ""} onChange={(e) => set({ testPhone: e.target.value || null })} /></div>
                      </div>
                    </div>
                  )}
                </fieldset>
                <fieldset>
                  <legend className="text-sm font-medium">Working days</legend>
                  <div className="flex flex-wrap gap-x-4">{DAYS.map((d, i) => (
                    <div key={d} className="flex min-h-11 items-center gap-2"><Checkbox id={`lf-day-${i}`} checked={form.staffedDays.includes(i)} onCheckedChange={(v) => set({ staffedDays: v === true ? [...form.staffedDays, i].sort() : form.staffedDays.filter((x) => x !== i) })} /><Label htmlFor={`lf-day-${i}`}>{d}</Label></div>
                  ))}</div>
                </fieldset>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1"><Label htmlFor="lf-start">Start time, New York</Label><Input id="lf-start" type="time" step={1800} required value={clock(form.staffedStartHour)} onChange={(e) => e.target.value && set({ staffedStartHour: hours(e.target.value) })} /></div>
                  <div className="space-y-1"><Label htmlFor="lf-end">End time, New York</Label><Input id="lf-end" type="time" step={1800} required value={clock(form.staffedEndHour)} onChange={(e) => e.target.value && set({ staffedEndHour: hours(e.target.value) || 24 })} /></div>
                  <div className="space-y-1"><Label htmlFor="lf-min">Minutes before a reminder</Label><Input id="lf-min" type="number" min={5} max={240} value={form.responseMinutes} onChange={(e) => set({ responseMinutes: Number(e.target.value) })} /></div>
                  <div className="space-y-1"><Label htmlFor="lf-name">First name on the messages</Label><Input id="lf-name" value={form.senderFirstName} maxLength={40} onChange={(e) => set({ senderFirstName: e.target.value })} /></div>
                  <div className="space-y-1"><Label htmlFor="lf-backup">Backup person (optional)</Label>
                    <select id="lf-backup" className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.backupUserId ?? ""} onChange={(e) => set({ backupUserId: e.target.value || null })}>
                      <option value="">None, remind the owner</option>
                      {(staff.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name.trim() || s.email}</option>)}
                    </select>
                  </div>
                </div>
                <Button type="submit" className="min-h-11" disabled={save.isPending || Object.keys(edited).length === 0} data-testid="button-lead-followup-save">Save</Button>
              </form>
            )}
            <details onToggle={(e) => setShowWords(e.currentTarget.open)}>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium underline">Read the exact messages</summary>
              {words.isError ? <p role="alert" className="text-sm text-destructive">The messages could not be loaded.</p> : words.data && (
                <div className="space-y-4 text-sm" data-testid="lead-followup-words">
                  {words.data.firstEmails.map((m) => <Message key={m.label} title={`First email: ${m.label}`} subject={m.subject} body={m.body} />)}
                  {words.data.followUps.map((m) => <Message key={`${m.day}-${m.channel}`} title={`${m.day === 0 ? "Same day" : `Day ${m.day}`}, ${m.tip ? "education email" : m.channel === "sms" ? "text" : "email"}`} subject={m.subject} body={m.body} />)}
                </div>
              )}
            </details>
            {data.leads.length > 0 && (
              <div>
                <p className="text-sm font-medium">Leads in the last three weeks</p>
                <ul className="divide-y">{data.leads.slice(0, 25).map((l) => (
                  <li key={l.requestId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                    <span className="min-w-0 flex-1"><Link href={`/dashboard/contacts/${l.contactId}`} className="font-medium underline">{l.name}</Link>{l.businessName ? `, ${l.businessName}` : ""}
                      <span className="block text-muted-foreground">{l.waitingSince ? `Waiting for an answer since ${formatBusinessDateTime(l.waitingSince)}` : describe(l.next)}</span></span>
                    {l.waitingSince ? <Button variant="outline" className="min-h-11" disabled={mark.isPending} onClick={() => mark.mutate({ id: l.requestId, mark: "answered" })}>Mark answered</Button>
                      : l.next.kind !== "stop" && <Button variant="outline" className="min-h-11" disabled={mark.isPending} onClick={() => mark.mutate({ id: l.requestId, mark: "stop" })}>Stop follow-up</Button>}
                  </li>
                ))}</ul>
              </div>
            )}
            {data.settings.enabled && !!data.lastRun?.unreadTextAnswers && <p role="status" className="text-sm text-destructive">Facebook has not told us whether {plural(data.lastRun.unreadTextAnswers, "lead")} from the last day agreed to texts. We are not texting them.</p>}
            {data.settings.enabled && <p className="text-sm text-muted-foreground">Last check: {data.lastRun ? formatBusinessDateTime(data.lastRun.at) : "has not run yet"}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Message({ title, subject, body }: { title: string; subject?: string; body: string }) {
  return (
    <div className="space-y-1">
      <p className="font-medium">{title}</p>
      {subject && <p className="text-muted-foreground">Subject: {subject}</p>}
      <p className="whitespace-pre-line break-words">{body}</p>
    </div>
  );
}
