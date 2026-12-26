import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { formatBusinessDateTime, formatDurationMinutes, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { MailTag } from "@/components/communications/MailParts";
import { PageTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface BotContext {
  id: number; contextId: string; name: string; systemPrompt: string; faqItems: { question: string; answer: string }[];
  active: boolean; autoReplyEnabled: boolean; autoReplyDelaySeconds: number; confidenceThreshold: number; channel: string; verticalKey?: string | null;
}
type RuleType = "explicit" | "angry" | "complex_pricing" | "low_confidence";
interface HandoffRule { id: number; pattern: string; type: RuleType; description?: string | null; active: boolean }
interface LiveSession { contactId: number; contactName: string; companyName: string; channel: string; minutesActive: number; messageCount: number; lastMessage?: string }

const channels: Record<string, string> = { all: "All channels", chat: "Website chat", sms: "Text messages", email: "Email" };
const ruleTypes: Record<RuleType, string> = { explicit: "They ask for a person", angry: "They are upset", complex_pricing: "They ask detailed pricing questions", low_confidence: "They seem confused" };

function useList<T>(url: string, refetchInterval?: number) {
  return useCrmQuery<T[]>({ queryKey: [url], refetchInterval, queryFn: async ({ signal }) => {
    const rows = await (await apiRequest("GET", url, undefined, undefined, signal)).json();
    if (!Array.isArray(rows)) throw new Error("The list could not be read.");
    return rows;
  } });
}
const ListLoading = ({ label }: { label: string }) => <div role="status" aria-label={label} className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>;

function CopyButton({ value, name }: { value: string; name: string }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");
  const copy = useCallback(() => {
    navigator.clipboard.writeText(value).then(() => setState("copied"), () => setState("failed")).finally(() => setTimeout(() => setState("ready"), 2000));
  }, [value]);
  return <Button variant="outline" size="sm" onClick={copy} className="min-h-11 shrink-0 gap-1.5" aria-label={`Copy the ${name} address`} data-testid="button-copy-webhook-url">
    {state === "copied" ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}<span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Not copied" : "Copy"}</span></Button>;
}

/** The live bot runs in GoHighLevel and does not read these settings, so they are shown and cannot be changed here. */
const NotConnected = () => <MailTag tone="quiet">Not connected</MailTag>;

function BotsTab() {
  const bots = useList<BotContext>("/api/bot-contexts");
  if (bots.isError) return <CrmDataState state="unavailable" message="The bots could not be loaded. This does not mean there are none." onRetry={() => void bots.refetch()} />;
  if (!bots.data) return <ListLoading label="Loading bots" />;
  if (!bots.data.length) return <p className="rounded-lg border p-8 text-center text-sm">No bots are saved in the CRM.</p>;
  return <ul className="divide-y rounded-lg border bg-card">{bots.data.map(bot => (
    <li key={bot.id} className="p-4 text-sm" data-testid={`card-bot-context-${bot.id}`}>
      <div className="flex flex-wrap items-center gap-2"><h3 className="break-words font-semibold">{bot.name}</h3><NotConnected /></div>
      <p className="mt-1 text-muted-foreground">Written for {(channels[bot.channel] ?? "a channel that is not recorded").toLowerCase()}{bot.verticalKey ? `, ${bot.verticalKey}` : ""}.{bot.faqItems?.length ? ` ${plural(bot.faqItems.length, "common question")}.` : ""}</p>
      <details><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium">Read what is saved</summary>
        <p className="max-w-[70ch] whitespace-pre-wrap break-words">{bot.systemPrompt}</p>
        {bot.faqItems?.length > 0 && <dl className="mt-3 max-w-[70ch] space-y-2">{bot.faqItems.map((item, i) => <div key={i}><dt className="font-medium">{item.question}</dt><dd>{item.answer}</dd></div>)}</dl>}
      </details>
    </li>))}</ul>;
}

function RulesTab() {
  const rules = useList<HandoffRule>("/api/handoff-rules");
  if (rules.isError) return <CrmDataState state="unavailable" message="The rules could not be loaded. This does not mean there are none." onRetry={() => void rules.refetch()} />;
  if (!rules.data) return <ListLoading label="Loading rules" />;
  return <div className="space-y-6">
    <p className="flex max-w-[68ch] flex-wrap items-center gap-2 text-sm text-muted-foreground"><NotConnected />Phrases that should send a chat to a person.</p>
    {(Object.keys(ruleTypes) as RuleType[]).map(group => {
      const rows = rules.data.filter(rule => rule.type === group);
      return <section key={group} aria-labelledby={`rules-${group}`}>
        <h3 id={`rules-${group}`} className="mb-2 text-sm font-semibold">{ruleTypes[group]}</h3>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No rules.</p> : <ul className="divide-y rounded-lg border bg-card">{rows.map(rule => (
          <li key={rule.id} className="px-4 py-2 text-sm" data-testid={`row-handoff-rule-${rule.id}`}><p className="break-words">{rule.description || rule.pattern}</p>
            {rule.description && <details><summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground md:min-h-6">Phrase it looks for</summary><code className="block break-words [overflow-wrap:anywhere]">{rule.pattern}</code></details>}</li>))}</ul>}
      </section>;
    })}
  </div>;
}

function LiveTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<LiveSession | null>(null);
  const sessions = useList<LiveSession>("/api/bot-conversations/live", 30000);
  const takeOver = useMutation({
    mutationFn: async (contactId: number) => (await apiRequest("POST", `/api/bot-conversations/${contactId}/takeover`, {})).json() as Promise<{ botStopped?: boolean }>,
    onSuccess: result => {
      void queryClient.invalidateQueries({ queryKey: ["/api/bot-conversations/live"] });
      toast(result.botStopped ? { title: "The bot is off for this contact", description: "Reply to them yourself." }
        : { title: "Takeover recorded, but the bot was not turned off", description: "This contact is not connected to GoHighLevel here. Turn the bot off in GoHighLevel.", variant: "destructive" });
      setTarget(null);
    },
  });
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">People the bot wrote to in the last 4 hours.{sessions.dataUpdatedAt ? ` Updated ${formatBusinessDateTime(new Date(sessions.dataUpdatedAt))}.` : ""}</p>
      <Button variant="outline" className="min-h-11" disabled={sessions.isFetching} onClick={() => void sessions.refetch()} data-testid="button-refresh-live">{sessions.isFetching ? "Refreshing…" : "Refresh"}</Button>
    </div>
    {sessions.isError ? <CrmDataState state="unavailable" message="Bot chats could not be loaded. This does not mean there are none." onRetry={() => void sessions.refetch()} />
      : !sessions.data ? <ListLoading label="Loading bot chats" />
      : sessions.data.length === 0 ? <div className="rounded-lg border p-8 text-center text-sm"><p className="font-medium">No bot chats in the last 4 hours</p><p className="mt-1 text-muted-foreground">When the bot writes to someone, you can take over from here.</p></div>
      : <ul className="divide-y rounded-lg border bg-card">{sessions.data.map(session => {
        const name = /^Contact #\d+$/.test(session.contactName) || !session.contactName ? "Name not recorded" : session.contactName;
        return <li key={session.contactId} className="flex flex-wrap items-center justify-between gap-3 p-4" data-testid={`row-live-session-${session.contactId}`}>
          <div className="min-w-0 flex-1 basis-60"><p className="break-words text-sm"><span className="font-semibold" data-testid={`text-contact-name-${session.contactId}`}>{name}</span>{session.companyName && <span className="text-muted-foreground"> {session.companyName}</span>}</p>
            {session.lastMessage && <p className="line-clamp-2 break-words text-sm">{session.lastMessage}</p>}
            <p className="text-sm text-muted-foreground">{channels[session.channel] ?? "Channel not recorded"}, {plural(session.messageCount, "message")}, last {session.minutesActive < 1 ? "just now" : `${formatDurationMinutes(session.minutesActive)} ago`}</p></div>
          <Button variant="outline" className="min-h-11" aria-label={`Take over from the bot for ${name}`} onClick={() => { takeOver.reset(); setTarget(session); }} data-testid={`button-takeover-${session.contactId}`}>Take over</Button>
        </li>;
      })}</ul>}
    <ConfirmDialog open={!!target} title="Take over this chat?" description="The bot stops writing to this contact. You reply to them yourself." confirmLabel="Take over" busy={takeOver.isPending}
      problem={takeOver.isError ? requestProblem(takeOver.error, "The bot was not turned off. Try again.") : undefined} onConfirm={() => target && takeOver.mutate(target.contactId)} onClose={() => setTarget(null)} testId="button-takeover" />
  </div>;
}

function ConnectionTab() {
  const endpoints = [
    { event: "InboundMessage", path: "/api/webhooks/ghl/message-received", name: "incoming message", description: "Text and email replies." },
    { event: "ChatWidgetMessage", path: "/api/webhooks/ghl/chat-message", name: "website chat", description: "Messages from the website chat box." },
    { event: "ContactUpdated", path: "/api/webhooks/ghl/contact-updated", name: "contact change", description: "Changes to a contact." },
    { event: "AppointmentBooked", path: "/api/webhooks/ghl/appointment-booked", name: "booking", description: "New appointments." },
  ];
  return <div className="max-w-3xl space-y-5">
    <p className="text-sm text-muted-foreground">For the person who sets up GoHighLevel. In GoHighLevel, open Settings, Integrations, Webhooks, then add each address below with its event.</p>
    <ul className="divide-y rounded-lg border bg-card">{endpoints.map(endpoint => (
      <li key={endpoint.event} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 flex-1 basis-60"><p className="text-sm"><span className="font-semibold">{endpoint.event}</span> <span className="text-muted-foreground">{endpoint.description}</span></p>
          <code className="mt-1 block break-all text-sm">{window.location.origin}{endpoint.path}</code></div>
        <CopyButton value={`${window.location.origin}${endpoint.path}`} name={endpoint.name} />
      </li>))}</ul>
    <details className="text-sm"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium">Technical details</summary>
      <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
        <li>Set GHL_WEBHOOK_SECRET on the server to a random value of at least 32 characters.</li>
        <li>Enter the same value as the signing secret in GoHighLevel's webhook settings.</li>
        <li>Check that GoHighLevel sends the X-GHL-Signature header with each request.</li>
        <li>Send a test message from a GoHighLevel contact, then look for it under webhook events in the CRM's system pages.</li>
      </ol></details>
  </div>;
}

/** The bots and handoff rules saved in the CRM (view only until the live bot reads them), and the chats a bot is in now. */
export default function ConversationAI() {
  const [openTab, setOpenTab] = useState("contexts");
  const live = useList<LiveSession>("/api/bot-conversations/live", 30000);
  return (
    <div className="space-y-4">
      <div>
        <PageTitle className="text-xl font-semibold">Chat bot settings</PageTitle>
        <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">The live bot runs in GoHighLevel and does not read these bots and rules, so they are view only here. Change what the bot says in GoHighLevel.</p>
      </div>
      <Tabs value={openTab} onValueChange={setOpenTab} className="space-y-4">
        <PageTabsRow label="Website chat section" value={openTab} onChange={setOpenTab} tabs={[
          { value: "contexts", label: "Bots", testId: "tab-bot-contexts" },
          { value: "handoff", label: "Rules", testId: "tab-handoff-rules" },
          { value: "live", label: `Bot chats${live.data?.length ? ` (${live.data.length})` : ""}`, testId: "tab-live-conversations" },
          { value: "webhooks", label: "Connection", testId: "tab-webhooks" },
        ]} />
        <TabsContent value="contexts"><BotsTab /></TabsContent>
        <TabsContent value="handoff"><RulesTab /></TabsContent>
        <TabsContent value="live"><LiveTab /></TabsContent>
        <TabsContent value="webhooks"><ConnectionTab /></TabsContent>
      </Tabs>
    </div>
  );
}
