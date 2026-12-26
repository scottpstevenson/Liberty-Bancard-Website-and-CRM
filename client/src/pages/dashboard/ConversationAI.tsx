import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Plus, Trash2 } from "lucide-react";
import { formatBusinessDateTime, formatDurationMinutes, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { directorySelectClass } from "@/components/crm/DirectoryTableTools";
import { MailTag } from "@/components/communications/MailParts";
import { PageTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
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
const delayText = (seconds: number) => !Number.isFinite(seconds) || seconds <= 0 ? "—" : seconds < 60 ? plural(seconds, "second") : seconds % 60 ? `${plural(Math.floor(seconds / 60), "minute")} ${plural(seconds % 60, "second")}` : formatDurationMinutes(seconds / 60);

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

function BotDialog({ bot, onClose }: { bot: BotContext; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const start = { name: bot.name, systemPrompt: bot.systemPrompt, active: bot.active, autoReplyEnabled: bot.autoReplyEnabled, delay: String(bot.autoReplyDelaySeconds), confidence: String(bot.confidenceThreshold), channel: bot.channel, faqItems: bot.faqItems ?? [] };
  const [form, setForm] = useState(start), [discarding, setDiscarding] = useState(false);
  const set = (change: Partial<typeof start>) => setForm(now => ({ ...now, ...change }));
  const dirty = JSON.stringify(form) !== JSON.stringify(start);
  const whole = (text: string, low: number, high: number) => /^\d+$/.test(text) && Number(text) >= low && Number(text) <= high;
  const problems = {
    name: form.name.trim() ? "" : "Enter a name.",
    delay: whole(form.delay, 30, 86400) ? "" : "Enter a whole number of seconds from 30 to 86,400.",
    confidence: whole(form.confidence, 0, 100) ? "" : "Enter a whole number from 0 to 100.",
    prompt: form.systemPrompt.trim().length >= 10 ? "" : "Write at least 10 characters.",
    faq: form.faqItems.every(item => item.question.trim() && item.answer.trim()) ? "" : "Fill in both the question and the answer, or remove the row.",
  };
  const valid = Object.values(problems).every(problem => !problem);
  const save = useMutation({
    mutationFn: async () => (await apiRequest("PUT", `/api/bot-contexts/${bot.id}`, { name: form.name.trim(), systemPrompt: form.systemPrompt, active: form.active, autoReplyEnabled: form.autoReplyEnabled,
      autoReplyDelaySeconds: Number(form.delay), confidenceThreshold: Number(form.confidence), channel: form.channel, faqItems: form.faqItems })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/bot-contexts"] }); toast({ title: "Changes saved" }); onClose(); },
  });
  const leave = () => { if (dirty) setDiscarding(true); else onClose(); };
  const setFaq = (index: number, change: Partial<{ question: string; answer: string }>) => set({ faqItems: form.faqItems.map((item, i) => i === index ? { ...item, ...change } : item) });
  const problem = (id: string, text: string) => text && <p id={id} className="text-sm text-destructive">{text}</p>;

  return (
    <Dialog open onOpenChange={open => { if (!open && !save.isPending) leave(); }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-2xl flex-col gap-0 p-0" data-testid="bot-context-dialog" aria-busy={save.isPending}>
        <DialogHeader className="shrink-0 border-b px-5 py-5 pr-14 text-left"><DialogTitle className="break-words">Edit {bot.name}</DialogTitle><DialogDescription>What this bot is told to say and when it answers.</DialogDescription></DialogHeader>
        <form id="bot-form" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4" onSubmit={event => { event.preventDefault(); if (valid && dirty) save.mutate(); }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="bot-name">Name</Label><Input id="bot-name" className="min-h-11 text-base md:text-sm" maxLength={200} value={form.name} onChange={e => set({ name: e.target.value })} aria-invalid={!!problems.name} data-testid="input-bot-name" />{problem("bot-name-problem", problems.name)}</div>
            <div className="space-y-1.5"><Label htmlFor="bot-channel">Answers on</Label><select id="bot-channel" className={directorySelectClass + " block w-full"} value={form.channel} onChange={e => set({ channel: e.target.value })} data-testid="select-bot-channel">{Object.entries(channels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          </div>
          <div className="space-y-1">
            <div className="flex min-h-11 items-center justify-between gap-4"><Label htmlFor="bot-active">On</Label><Switch id="bot-active" checked={form.active} onCheckedChange={active => set({ active })} data-testid="toggle-bot-active" /></div>
            <div className="flex min-h-11 items-center justify-between gap-4"><Label htmlFor="bot-auto">Reply on its own if nobody answers</Label><Switch id="bot-auto" checked={form.autoReplyEnabled} onCheckedChange={autoReplyEnabled => set({ autoReplyEnabled })} data-testid="toggle-auto-reply" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="bot-delay">Wait before replying (seconds)</Label><Input id="bot-delay" inputMode="numeric" className="min-h-11 text-base md:text-sm" value={form.delay} disabled={!form.autoReplyEnabled} onChange={e => set({ delay: e.target.value })} aria-invalid={!!problems.delay} data-testid="input-auto-reply-delay" />
              {problems.delay ? problem("bot-delay-problem", problems.delay) : <p className="text-sm text-muted-foreground">{delayText(Number(form.delay))}</p>}</div>
            <div className="space-y-1.5"><Label htmlFor="bot-confidence">How sure it must be (%)</Label><Input id="bot-confidence" inputMode="numeric" className="min-h-11 text-base md:text-sm" value={form.confidence} onChange={e => set({ confidence: e.target.value })} aria-invalid={!!problems.confidence} data-testid="input-confidence-threshold" />
              {problems.confidence ? problem("bot-confidence-problem", problems.confidence) : <p className="text-sm text-muted-foreground">Less sure than this, it passes the chat to staff.</p>}</div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="bot-prompt">Instructions for the bot</Label><Textarea id="bot-prompt" rows={9} className="text-base md:text-sm" value={form.systemPrompt} onChange={e => set({ systemPrompt: e.target.value })} aria-invalid={!!problems.prompt} data-testid="textarea-system-prompt" />{problem("bot-prompt-problem", problems.prompt)}</div>
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Common questions</legend>
            {form.faqItems.length === 0 && <p className="text-sm text-muted-foreground">None yet. Add questions the bot should answer in your words.</p>}
            {form.faqItems.map((item, i) => <div key={i} className="flex items-start gap-2">
              <div className="grid flex-1 gap-2 sm:grid-cols-2">
                <Input aria-label={`Question ${i + 1}`} placeholder="Question" className="min-h-11 text-base md:text-sm" value={item.question} onChange={e => setFaq(i, { question: e.target.value })} data-testid={`input-faq-question-${i}`} />
                <Input aria-label={`Answer ${i + 1}`} placeholder="Answer" className="min-h-11 text-base md:text-sm" value={item.answer} onChange={e => setFaq(i, { answer: e.target.value })} data-testid={`input-faq-answer-${i}`} />
              </div>
              <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Remove question ${i + 1}`} onClick={() => set({ faqItems: form.faqItems.filter((_, index) => index !== i) })} data-testid={`button-remove-faq-${i}`}><Trash2 className="size-4" aria-hidden="true" /></Button>
            </div>)}
            {problem("bot-faq-problem", problems.faq)}
            <Button type="button" variant="outline" className="min-h-11 gap-1.5" onClick={() => set({ faqItems: [...form.faqItems, { question: "", answer: "" }] })} data-testid="button-add-faq"><Plus className="size-4" aria-hidden="true" />Add question</Button>
          </fieldset>
        </form>
        <DialogFooter className="crm-dialog-footer shrink-0 gap-2 border-t px-5 py-3">
          {save.isError && <p role="alert" className="mr-auto self-center text-sm text-destructive">{requestProblem(save.error, "The changes were not saved. Try again.")}</p>}
          <Button type="button" variant="outline" className="min-h-11" disabled={save.isPending} onClick={leave}>Cancel</Button>
          <Button type="submit" form="bot-form" className="min-h-11" disabled={save.isPending || !valid || !dirty} data-testid="button-save-bot-context">{save.isPending ? "Saving…" : "Save changes"}</Button>
        </DialogFooter>
        <ConfirmDialog open={discarding} title="Discard your changes?" description="What you changed here will not be saved." confirmLabel="Discard" cancelLabel="Keep editing" destructive onConfirm={onClose} onClose={() => setDiscarding(false)} testId="dialog-discard-bot" />
      </DialogContent>
    </Dialog>
  );
}

function BotsTab() {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<BotContext | null>(null), [resetting, setResetting] = useState(false);
  const bots = useList<BotContext>("/api/bot-contexts");
  const reset = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/bot-contexts/seed", {})).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/bot-contexts"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/handoff-rules"] });
      toast({ title: "Bots reset" }); setResetting(false);
    },
  });
  if (bots.isError) return <CrmDataState state="unavailable" message="The bots could not be loaded. This does not mean there are none." onRetry={() => void bots.refetch()} />;
  if (!bots.data) return <ListLoading label="Loading bots" />;
  return <div className="space-y-3">
    {bots.data.length === 0 ? <p className="rounded-lg border p-8 text-center text-sm">No bots are set up. An administrator can add the standard ones with Reset bots.</p>
      : <ul className="divide-y rounded-lg border bg-card">{bots.data.map(bot => (
        <li key={bot.id} className="flex flex-wrap items-center justify-between gap-3 p-4" data-testid={`card-bot-context-${bot.id}`}>
          <div className="min-w-0 flex-1 basis-60"><div className="flex flex-wrap items-center gap-2"><h3 className="break-words text-sm font-semibold">{bot.name}</h3><MailTag tone={bot.active ? "good" : "quiet"}>{bot.active ? "On" : "Off"}</MailTag></div>
            <p className="mt-1 text-sm text-muted-foreground">{channels[bot.channel] ?? "Channel not recorded"}{bot.verticalKey ? ` for ${bot.verticalKey}` : ""}. {bot.autoReplyEnabled ? `Replies on its own after ${delayText(bot.autoReplyDelaySeconds)}.` : "Does not reply on its own."}{bot.faqItems?.length ? ` ${plural(bot.faqItems.length, "common question")}.` : ""}</p></div>
          <Button variant="outline" className="min-h-11" aria-label={`Edit ${bot.name}`} onClick={() => setEditing(bot)} data-testid={`button-edit-bot-context-${bot.id}`}>Edit</Button>
        </li>))}</ul>}
    {user?.role === "admin" && <Button variant="ghost" className="min-h-11" onClick={() => { reset.reset(); setResetting(true); }} data-testid="button-reset-defaults">Reset bots</Button>}
    {editing && <BotDialog bot={editing} onClose={() => setEditing(null)} />}
    <ConfirmDialog open={resetting} title="Reset all bots and rules?" description="Every bot and every rule goes back to the standard version. Changes your team made, including added rules, are deleted and cannot be brought back." confirmLabel="Reset all" destructive
      busy={reset.isPending} problem={reset.isError ? requestProblem(reset.error, "Nothing was reset. Try again.") : undefined} onConfirm={() => reset.mutate()} onClose={() => setResetting(false)} testId="button-reset" />
  </div>;
}

function RulesTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [pattern, setPattern] = useState(""), [type, setType] = useState<RuleType>("explicit"), [description, setDescription] = useState("");
  const [deleting, setDeleting] = useState<HandoffRule | null>(null);
  const rules = useList<HandoffRule>("/api/handoff-rules");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/handoff-rules"] });
  const add = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/handoff-rules", { pattern: pattern.trim(), type, description: description.trim() || undefined })).json(),
    onSuccess: () => { void refresh(); toast({ title: "Rule added" }); setPattern(""); setDescription(""); },
  });
  const toggle = useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => (await apiRequest("PATCH", `/api/handoff-rules/${id}`, { active })).json(),
    onSuccess: (_row, { active }) => { void refresh(); toast({ title: active ? "Rule turned on" : "Rule turned off" }); },
    onError: error => toast({ title: "The rule was not changed", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/handoff-rules/${id}`),
    onSuccess: () => { void refresh(); toast({ title: "Rule deleted" }); setDeleting(null); },
  });
  if (rules.isError) return <CrmDataState state="unavailable" message="The rules could not be loaded. This does not mean there are none." onRetry={() => void rules.refetch()} />;
  if (!rules.data) return <ListLoading label="Loading rules" />;
  return <div className="space-y-6">
    <p className="max-w-[68ch] text-sm text-muted-foreground">When a message contains one of these phrases, the chat should go to a person.</p>
    {(Object.keys(ruleTypes) as RuleType[]).map(group => {
      const rows = rules.data.filter(rule => rule.type === group);
      return <section key={group} aria-labelledby={`rules-${group}`}>
        <h3 id={`rules-${group}`} className="mb-2 text-sm font-semibold">{ruleTypes[group]}</h3>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No rules yet.</p> : <ul className="divide-y rounded-lg border bg-card">{rows.map(rule => {
          const name = rule.description || rule.pattern;
          return <li key={rule.id} className="flex items-center gap-3 px-4 py-2" data-testid={`row-handoff-rule-${rule.id}`}>
            <div className="min-w-0 flex-1"><p className="break-words text-sm">{name}{!rule.active && <span className="text-muted-foreground"> (off)</span>}</p>
              {rule.description && <details className="text-sm"><summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground md:min-h-6">Phrase it looks for</summary><code className="block break-words text-sm [overflow-wrap:anywhere]">{rule.pattern}</code></details>}</div>
            <span className="flex min-h-11 items-center"><Switch checked={rule.active} disabled={toggle.isPending} aria-label={`Use the rule: ${name}`} onCheckedChange={active => toggle.mutate({ id: rule.id, active })} data-testid={`toggle-handoff-rule-${rule.id}`} /></span>
            <Button variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Delete the rule: ${name}`} onClick={() => { remove.reset(); setDeleting(rule); }} data-testid={`button-delete-rule-${rule.id}`}><Trash2 className="size-4" aria-hidden="true" /></Button>
          </li>;
        })}</ul>}
      </section>;
    })}
    <form className="max-w-2xl space-y-4 border-t pt-5" onSubmit={event => { event.preventDefault(); if (pattern.trim()) add.mutate(); }}>
      <h3 className="text-sm font-semibold">Add a rule</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="rule-pattern">Phrase to look for</Label><Input id="rule-pattern" maxLength={500} placeholder="speak to a manager" className="min-h-11 text-base md:text-sm" value={pattern} onChange={e => setPattern(e.target.value)} data-testid="input-new-handoff-pattern" />
          <p className="text-sm text-muted-foreground">Separate choices with a bar, like human|person.</p></div>
        <div className="space-y-1.5"><Label htmlFor="rule-type">What it means</Label><select id="rule-type" className={directorySelectClass + " block w-full"} value={type} onChange={e => setType(e.target.value as RuleType)} data-testid="select-handoff-type">{Object.entries(ruleTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="rule-description">Description (optional)</Label><Input id="rule-description" maxLength={300} className="min-h-11 text-base md:text-sm" value={description} onChange={e => setDescription(e.target.value)} data-testid="input-new-handoff-description" /></div>
      {add.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(add.error, "The rule was not added. Try again.")}</p>}
      <Button type="submit" className="min-h-11" disabled={!pattern.trim() || add.isPending} data-testid="button-add-handoff-rule">{add.isPending ? "Adding…" : "Add rule"}</Button>
    </form>
    <ConfirmDialog open={!!deleting} title="Delete this rule?" description={`"${deleting?.description || deleting?.pattern || ""}" cannot be brought back. To stop using it for now, turn it off instead.`} confirmLabel="Delete" destructive busy={remove.isPending}
      problem={remove.isError ? requestProblem(remove.error, "The rule was not deleted. Try again.") : undefined} onConfirm={() => deleting && remove.mutate(deleting.id)} onClose={() => setDeleting(null)} testId="dialog-delete-rule" />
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

/** Settings for the website and message bots, the rules that hand a chat to staff, and the chats a bot is in now. */
export default function ConversationAI() {
  const [openTab, setOpenTab] = useState("contexts");
  const live = useList<LiveSession>("/api/bot-conversations/live", 30000);
  return (
    <div className="space-y-4">
      <div>
        <PageTitle className="text-xl font-semibold">Chat bot settings</PageTitle>
        <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">Bots and rules are saved in the CRM only. The live bot does not read them yet, so a change here does not change what it says.</p>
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
