import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { ReadAge } from "@/components/crm/ReadAge";
import { WebsiteEmailLaneCard } from "@/components/dashboard/WebsiteEmailLaneCard";
import { BUTTON, OUTBOUND_KEY, PauseControls, type OutboundSettings } from "@/components/operator/GoLiveControls";
import { Figures, Heading, LINK, Loaded } from "@/components/operator/MonitorPanels";
import { StatusSummary, TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { useOutreachChecks } from "./outreach-checks";

interface RecentSending { sends24h: number; sends7d: number; bounceRate7d: number; replyRate7d: number; optOutRate7d: number; bounces7d: number; replies7d: number; optouts7d: number }
type ChannelKey = "emailChannelPaused" | "coldEmailChannelPaused" | "smsChannelPaused";
const CHANNELS: ReadonlyArray<{ key: ChannelKey; name: string; label: string; what: string; testId: string }> = [
  { key: "emailChannelPaused", name: "all email", label: "Pause all email", what: "Every outgoing email, including department email.", testId: "toggle-all-email" },
  { key: "coldEmailChannelPaused", name: "first-contact email", label: "Pause first-contact email", what: "Email to people who have not heard from us before.", testId: "toggle-cold-email-only" },
  { key: "smsChannelPaused", name: "texts", label: "Pause texts", what: "Every text sent by a sequence.", testId: "toggle-sms" },
];

/** A rate over nothing sent is not 0%. */
const rate = (percent: number, sent: number) => sent ? `${percent}%` : "—";

function ChannelPauses({ data, canEdit }: { data: OutboundSettings; canEdit: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState<(typeof CHANNELS)[number] | null>(null);
  const save = useMutation({
    mutationFn: (patch: Partial<OutboundSettings>) => apiRequest("PATCH", OUTBOUND_KEY[0], patch),
    onSuccess: () => { toast({ title: "Saved" }); void qc.invalidateQueries({ queryKey: OUTBOUND_KEY }); },
    onError: (error) => toast({ title: "Not changed", description: humanErrorMessage(error), variant: "destructive" }),
    onSettled: () => setAsking(null),
  });
  return <section className="space-y-3" aria-label="Pause one kind of message">
    <Heading title="Pause one kind of message">{data.outboundGlobalPaused ? "Outreach is paused, so these change nothing until it is turned on." : "The rest keep going out."}</Heading>
    <ul className="divide-y rounded-lg border bg-card">{CHANNELS.map(channel => {
      const paused = data[channel.key] === true, id = `switch-${channel.testId}`;
      return <li key={channel.key}><Label htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4 px-4 py-3">
        <span className="min-w-0"><span className="block text-sm font-medium">{channel.label}</span><span className="block text-sm font-normal text-muted-foreground">{channel.what}</span></span>
        <span className="flex shrink-0 items-center gap-2 text-sm font-normal text-muted-foreground">{paused ? "Paused" : "Not paused"}
          {/* Pausing is always safe. Turning a kind back on while outreach is on can start messages at once, so ask first. */}
          <Switch id={id} checked={paused} disabled={!canEdit || save.isPending} data-testid={channel.testId} onCheckedChange={next => !next && !data.outboundGlobalPaused ? setAsking(channel) : save.mutate({ [channel.key]: next })} /></span>
      </Label></li>;
    })}</ul>
    <ConfirmDialog open={!!asking} title={`Turn ${asking?.name ?? "this"} back on?`} description="Outreach is on, so messages can start going to real people straight away." confirmLabel="Turn on" busy={save.isPending}
      onConfirm={() => { if (asking) save.mutate({ [asking.key]: false }); }} onClose={() => setAsking(null)} testId="dialog-channel-on" />
  </section>;
}

/** One status for sending: is it on, what still has to be in place, and what went out. */
export function SendingStatus() {
  const canEdit = useAuth().user?.role === "admin";
  const settings = useCrmQuery<OutboundSettings>({ queryKey: OUTBOUND_KEY, refetchInterval: 30_000 });
  const checks = useOutreachChecks();
  const recent = useCrmQuery<RecentSending>({ queryKey: ["/api/admin/outbound/cohort-metrics"], refetchInterval: 5 * 60_000 });
  const addressChecks = useCrmQuery<{ usedToday: number }>({ queryKey: ["/api/admin/settings/zerobounce-usage"], refetchInterval: 60_000 });
  const saved = settings.data;
  const waiting = checks.items.some(item => item.status === "checking");
  const attention = checks.items.filter(item => item.tone === "attention").length, unread = checks.notPassed.length - attention;

  return <div className="space-y-6" data-testid="sending-status">
    <Loaded query={settings} what="the outreach settings" testId="outbound-settings-problem">{data => <PauseControls key={`${data.outboundGlobalPausedReason}-${data.outboundDailyEmailCap}`} data={data} canEdit={canEdit} />}</Loaded>
    {settings.isError && !saved && <p className="text-sm">Until it loads, treat outreach as paused.</p>}

    <section className="space-y-3">
      <Heading title="What has to be in place" action={<div className="flex flex-wrap items-center gap-3">
        {checks.asOf && <ReadAge asOf={checks.asOf} refreshing={checks.isFetching} failed={false} testId="sending-checks-age" />}
        <Button variant="outline" className={BUTTON} disabled={checks.isFetching} onClick={checks.refetch} data-testid="button-recheck-sending">{checks.isFetching ? "Checking…" : "Check again"}</Button>
      </div>}>Passing every check does not turn outreach on.</Heading>
      <StatusSummary testId="sending-checks" label="What has to be in place"
        headline={waiting ? "Checking" : checks.notPassed.length ? [attention && `${plural(attention, "check")} not passed`, unread && `${unread} could not be read`].filter(Boolean).join(", ") : "Every check passed"}
        note="Three more are confirmed on the server, not here: GoHighLevel updates are signed, the mailing address is in email footers, and unsubscribe links are signed."
        items={checks.items} />
    </section>

    {saved && <ChannelPauses data={saved} canEdit={canEdit} />}

    <section className="space-y-3" data-testid="preflight-recent-sending">
      <Heading title="Last 7 days">
        {addressChecks.data ? `${plural(addressChecks.data.usedToday, "email address", "email addresses")} checked before sending today.` : addressChecks.isError ? "Today's email address checks could not be read." : "Reading today's email address checks."}
      </Heading>
      <Loaded query={recent} what="recent sending" testId="preflight-metrics-problem">{data => <Figures items={[
        { label: "Sent", value: data.sends7d.toLocaleString("en-US"), note: `${data.sends24h.toLocaleString("en-US")} in the last 24 hours` },
        { label: "Bounced", value: rate(data.bounceRate7d, data.sends7d), note: plural(data.bounces7d, "bounce") },
        { label: "Replied", value: rate(data.replyRate7d, data.sends7d), note: plural(data.replies7d, "reply", "replies") },
        { label: "Opted out", value: rate(data.optOutRate7d, data.sends7d), note: plural(data.optouts7d, "opt-out") },
      ]} />}</Loaded>
    </section>

    <WebsiteEmailLaneCard canControl={canEdit} />

    <section className="space-y-3">
      <Heading title="How each message is sent" />
      <dl className="space-y-3 rounded-lg border bg-card px-4 py-3 text-sm">
        <div><dt className="font-medium">First-contact email</dt><dd className="text-muted-foreground">Comes from Scott&apos;s address through our mail server, with an unsubscribe link.</dd></div>
        <div><dt className="font-medium">Department email</dt><dd className="text-muted-foreground">Comes from accounts, onboarding or security through Gmail only. If Gmail is down, it does not go out another way.</dd></div>
        <div><dt className="font-medium">Texts</dt><dd className="text-muted-foreground">Go through GoHighLevel once the number is approved, and only to someone who agreed in writing to get them.</dd></div>
      </dl>
      <p className="text-sm text-muted-foreground">An admin reviews and releases each group before it is sent. See also <Link href="/dashboard/blocked-contacts" className={LINK}>contacts we may not message</Link> and <Link href="/dashboard/outbound-center?tab=command" className={LINK}>counts and email signatures</Link>.</p>
      <TechnicalSection testId="details-send-safety">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Each sequence step has one key (seq-{"{enrollId}"}-s{"{stepOrder}"}), so a step already sent is skipped, never sent twice.</li>
          <li>GoHighLevel webhooks are verified (Ed25519, or HMAC-SHA256 for older ones) before duplicates are dropped by SHA-256 hash. Events older than 5 minutes are rejected.</li>
          <li>GHL_WEBHOOK_SIGNATURE_PUBLIC_KEY holds the Ed25519 key from the GoHighLevel Marketplace portal.</li>
          <li>Tables: outbound_send_log and webhook_event_log (migration 0076), outbound_admin_attestations (migration 0077).</li>
          <li>Email address checks are counted per UTC day. The app sets no daily ceiling on them.</li>
        </ul>
      </TechnicalSection>
    </section>
  </div>;
}
