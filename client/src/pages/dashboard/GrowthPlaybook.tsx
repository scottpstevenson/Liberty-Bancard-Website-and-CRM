import { useState } from "react";
import { Link } from "wouter";
import { ChevronDown, ChevronRight, Copy, ExternalLink } from "lucide-react";
import type { PlaybookChannel, PlaybookEntry, PlaybookReview } from "@shared/growth-playbook";
import { businessDayKey } from "@shared/business-time";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { DisclosureRow } from "@/components/crm/DisclosureRow";
import { PageTabs } from "@/components/crm/PageTabs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { savePlaybookEntry, useGrowthPlaybook, usePlaybookForm } from "@/hooks/use-growth-playbook";
import { useToast } from "@/hooks/use-toast";
import { addWeeks, mondayOf, PARTNER_KEYS, partnerCsv, readOldPlaybook, SHARED_KEYS } from "@/lib/growth-playbook-browser";
import { CHANNELS, CONTENT_OUTPUTS, EXTERNAL_TOOLS, INTERNAL_TOOLS, REVIEW_CHECKLIST, SECTIONS, TIMELINE, type Task } from "@/lib/growth-playbook-content";
import { plainError } from "@/lib/report-error";

type Playbook = ReturnType<typeof useGrowthPlaybook>;
/** The week everyone shares starts on Monday in the business time zone, wherever the reader is. */
const thisMonday = () => mondayOf(new Date(`${businessDayKey(new Date())}T12:00:00`));
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const weekLabel = (monday: string) => `${shortDay(monday)} to ${shortDay(new Date(Date.parse(`${monday}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10))}`;

function CopyBlock({ text, label }: { text: string; label?: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  async function handle() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast({ title: "Text copied" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "The text was not copied", description: "Select it and copy it yourself.", variant: "destructive" });
    }
  }
  return (
    <div className="mt-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label ?? "Text"}</p>
        <Button variant="outline" className="min-h-11" onClick={handle} aria-label={`Copy ${label ?? "text"}`}>{copied ? "Copied" : "Copy"}</Button>
      </div>
      <pre tabIndex={0} aria-label={label ?? "Text"} className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-sans text-sm leading-relaxed">{text}</pre>
    </div>
  );
}

// ─── Task card ────────────────────────────────────────────────────────────────

const SPEED_LABEL: Record<string, string> = { immediate: "quick results", weeks: "results in weeks", months: "results in months" };

function TaskCard({ task, checked, busy, onToggle }: { task: Task; checked: boolean; busy: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const more = !!(task.detail || task.template || task.link);
  const facts = [task.impact && `${task.impact.charAt(0).toUpperCase()}${task.impact.slice(1)} impact`, task.speed && SPEED_LABEL[task.speed], task.cost].filter(Boolean).join(" · ");
  return (
    <li className="py-1">
      <div className="flex items-start gap-1">
        <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
          <Checkbox checked={checked} disabled={busy} onCheckedChange={onToggle} data-testid={`check-${task.id}`} aria-label={`Done: ${task.label}`} />
        </label>
        <button type="button" onClick={() => more && setOpen(!open)} aria-expanded={more ? open : undefined} className="flex min-h-11 min-w-0 flex-1 items-start gap-2 rounded-md py-2.5 text-left hover:bg-muted/40">
          <span className="min-w-0 flex-1">
            <span className={`block text-sm font-medium ${checked ? "text-muted-foreground line-through" : ""}`}>{task.label}</span>
            {facts && <span className="mt-0.5 block text-xs text-muted-foreground">{facts}</span>}
          </span>
          {more && (open ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />)}
        </button>
      </div>
      {open && more && (
        <div className="space-y-2 pb-3 pl-12 pr-2">
          {task.detail && <p className="text-sm leading-relaxed text-muted-foreground">{task.detail}</p>}
          {task.template && <CopyBlock text={task.template} label="Text to use" />}
          {task.link && (
            <a href={task.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm text-primary underline underline-offset-2">
              {task.linkLabel || task.link} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </div>
      )}
    </li>
  );
}

function PlanTab({ playbook }: { playbook: Playbook }) {
  const tasks = SECTIONS.flatMap(section => section.tasks);
  const done = tasks.filter(task => playbook.isDone(`task:${task.id}`)).length;
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm">{done} of {tasks.length} tasks done</p>
        <Progress value={Math.round((done / tasks.length) * 100)} className="h-2" aria-label="Tasks done" />
      </div>
      <details className="rounded-lg border bg-card px-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Where to start and how long it takes</summary>
        <div className="space-y-3 pb-4 text-sm">
          <p>Start with Phase 1: those tasks show results within days. Begin Phase 2 in week 2, alongside it.</p>
          <dl className="divide-y">{TIMELINE.map(row => (
            <div key={row.milestone} className="grid gap-x-4 py-2 sm:grid-cols-[14rem_minmax(0,1fr)]"><dt className="font-medium">{row.milestone.replace("/week", " a week")}, {row.when.replace(/^./, first => first.toLowerCase())}</dt><dd className="text-muted-foreground">{row.drivers}</dd></div>))}</dl>
          <p className="text-muted-foreground">These are goals, not a forecast.</p>
        </div>
      </details>
      <ul className="divide-y rounded-lg border bg-card px-4">
        {SECTIONS.map(section => {
          const finished = section.tasks.filter(task => playbook.isDone(`task:${task.id}`)).length;
          return <DisclosureRow key={section.id} testId={`playbook-section-${section.id}`} title={section.title.replace(" — ", ": ")} meta={section.weeklyTarget && `Goal: ${section.weeklyTarget.replace("/week", " a week")}`} value={`${finished} of ${section.tasks.length}`} valueNote="done">
            <p className="text-muted-foreground">{section.description}</p>
            <ul className="divide-y">{section.tasks.map(task => <TaskCard key={task.id} task={task} checked={playbook.isDone(`task:${task.id}`)} busy={playbook.busy.has(`task:${task.id}`)} onToggle={() => void playbook.setDone(`task:${task.id}`, !playbook.isDone(`task:${task.id}`))} />)}</ul>
          </DisclosureRow>;
        })}
      </ul>
    </div>
  );
}

/** Shown when someone else saved the same item while this person was typing. */
function ChangedNotice({ entry, saving, onTheirs, onMine }: { entry: PlaybookEntry; saving: boolean; onTheirs: () => void; onMine: () => void }) {
  return (
    <div role="alert" className="space-y-2 rounded-md border border-destructive/50 p-3 text-sm">
      <p>{entry.updatedByName ?? "Someone else"} saved this on {formatBusinessDateTime(entry.updatedAt)}, after you opened it. What you typed is still here and is not saved.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={onTheirs}>Show their version</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={onMine}>Replace it with mine</Button>
      </div>
    </div>
  );
}

const EMPTY_REVIEW: PlaybookReview = { signupsActual: "", signupsTarget: "", focusChannel: "", notes: "", completedAt: null };

function WeeklyReviewTab({ playbook }: { playbook: Playbook }) {
  const { toast } = useToast();
  const monday = thisMonday(), key = `review:${monday}`;
  const entry = playbook.entries.get(key);
  const form = usePlaybookForm<PlaybookReview>(key, entry, EMPTY_REVIEW);
  const checkKey = (week: string, id: string) => `review-check:${week}:${id}`;
  const checked = (week: string) => REVIEW_CHECKLIST.filter(item => playbook.isDone(checkKey(week, item.id))).length;
  const past = [...new Set([...playbook.entries.keys()].flatMap(name => /^review(?:-check)?:(\d{4}-\d\d-\d\d)/.exec(name)?.[1] ?? []))].filter(week => week < monday).sort().reverse().slice(0, 12);

  return (
    <div className="space-y-6">
      <section aria-labelledby="review-title" className="space-y-3 rounded-lg border bg-card p-4">
        <div><h3 id="review-title" className="text-base font-semibold">This week, {weekLabel(monday)}</h3>
          <p className="text-sm text-muted-foreground">Fifteen minutes every Friday. {checked(monday)} of {REVIEW_CHECKLIST.length} checked.{form.value.completedAt && ` Finished ${formatBusinessDate(form.value.completedAt)}.`}</p></div>
        <div className="grid gap-6 lg:grid-cols-2">
          <ul>
            {REVIEW_CHECKLIST.map(item => {
              const id = checkKey(monday, item.id), on = playbook.isDone(id);
              return <li key={item.id} className="flex flex-wrap items-center gap-x-1" data-testid={`review-item-${item.id}`}>
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
                  <Checkbox checked={on} disabled={playbook.busy.has(id)} onCheckedChange={() => void playbook.setDone(id, !on)} data-testid={`check-review-${item.id}`} />
                  <span className={on ? "text-muted-foreground line-through" : ""}>{item.label}</span>
                </label>
                {item.link && <Link href={item.link} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-2">{item.linkLabel}</Link>}
              </li>;
            })}
          </ul>
          <form className="space-y-3" onSubmit={async event => { event.preventDefault(); if (await form.save()) toast({ title: "Review saved" }); }}>
            {form.changed && <ChangedNotice entry={form.changed} saving={form.saving} onTheirs={form.useTheirs} onMine={() => void form.keepMine()} />}
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-medium">Signups wanted<Input className="min-h-11" inputMode="numeric" maxLength={9} value={form.value.signupsTarget} onChange={e => form.edit({ signupsTarget: e.target.value })} data-testid="input-review-target" /></label>
              <label className="grid gap-1 text-sm font-medium">Signups this week<Input className="min-h-11" inputMode="numeric" maxLength={9} value={form.value.signupsActual} onChange={e => form.edit({ signupsActual: e.target.value })} data-testid="input-review-actual" /></label>
            </div>
            <label className="grid gap-1 text-sm font-medium">Main channel for next week<Input className="min-h-11" maxLength={200} value={form.value.focusChannel} onChange={e => form.edit({ focusChannel: e.target.value })} data-testid="input-review-focus" /></label>
            <label className="grid gap-1 text-sm font-medium">Notes<Textarea rows={4} maxLength={4000} placeholder="What worked, what did not, and what to fix next week" value={form.value.notes} onChange={e => form.edit({ notes: e.target.value })} data-testid="input-review-notes" /></label>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" className="min-h-11" disabled={form.saving || !!form.changed} onClick={async () => { if (await form.save({ completedAt: new Date().toISOString() })) toast({ title: "Review finished" }); }} data-testid="button-review-complete">Finish review</Button>
              <Button type="submit" variant="outline" className="min-h-11" disabled={!form.dirty || form.saving || !!form.changed} data-testid="button-review-save">{form.saving ? "Saving…" : "Save"}</Button>
              <p className="text-xs text-muted-foreground">{form.dirty ? "Not saved yet" : entry && `Saved by ${entry.updatedByName ?? "someone no longer listed"}, ${formatBusinessDateTime(entry.updatedAt)}`}</p>
            </div>
          </form>
        </div>
      </section>

      <Scorecard playbook={playbook} monday={monday} />

      <section aria-labelledby="past-reviews" className="space-y-1 rounded-lg border bg-card px-4 pt-4">
        <h3 id="past-reviews" className="text-base font-semibold">Earlier weeks</h3>
        {past.length === 0 ? <p className="pb-4 text-sm text-muted-foreground">No earlier reviews.</p> : <ul className="divide-y">{past.map(week => {
          const review = playbook.entries.get(`review:${week}`)?.value as PlaybookReview | undefined;
          return <DisclosureRow key={week} testId={`past-review-${week}`} title={weekLabel(week)} meta={review?.focusChannel && `Main channel: ${review.focusChannel}`}
            value={review?.signupsActual ? `${review.signupsActual}${review.signupsTarget ? ` of ${review.signupsTarget}` : ""} signups` : "Signups not recorded"} valueNote={review?.completedAt ? "Finished" : "Not finished"}>
            <p>{checked(week)} of {REVIEW_CHECKLIST.length} checked</p>
            <p className="whitespace-pre-wrap break-words text-muted-foreground">{review?.notes || "No notes."}</p>
          </DisclosureRow>;
        })}</ul>}
      </section>
    </div>
  );
}

function channelStatus(actual: number | undefined, target: number) {
  if (target <= 0) return "No target";
  if (actual === undefined) return "No number yet";
  return actual >= target ? "On target" : "Below target";
}

function Scorecard({ playbook, monday }: { playbook: Playbook; monday: string }) {
  const rows = CHANNELS.map(channel => {
    const entry = playbook.entries.get(`channel:${channel.id}`);
    return { ...channel, entry, saved: (entry?.value as PlaybookChannel | undefined) ?? { owner: "", weeklyTarget: channel.weeklyTarget, weeks: {} } };
  });
  const entered = rows.filter(row => row.saved.weeklyTarget > 0 && row.saved.weeks[monday] !== undefined);
  const onTarget = entered.filter(row => row.saved.weeks[monday]! >= row.saved.weeklyTarget).length;
  return (
    <section aria-labelledby="scorecard-title" className="space-y-1 rounded-lg border bg-card px-4 pt-4">
      <h3 id="scorecard-title" className="text-base font-semibold">Channel scorecard</h3>
      <p className="text-sm text-muted-foreground">{entered.length === 0 ? "No numbers entered for this week yet. Open a channel to fill it in." : `${onTarget} of ${plural(entered.length, "channel")} with a number hit the target this week.`}</p>
      <ul className="divide-y">{rows.map(row => <ChannelLine key={row.id} {...row} monday={monday} />)}</ul>
    </section>
  );
}

const wholeNumber = (value: string) => Math.min(99_999, Math.max(0, Math.round(Number(value) || 0)));

function ChannelLine({ id, channel, entry, saved, monday }: { id: string; channel: string; entry?: PlaybookEntry; saved: PlaybookChannel; monday: string }) {
  const { toast } = useToast();
  const form = usePlaybookForm<PlaybookChannel>(`channel:${id}`, entry, saved);
  const actual = saved.weeks[monday];
  const { [monday]: draftActual, ...otherWeeks } = form.value.weeks;
  return (
    <DisclosureRow testId={`scorecard-row-${id}`} title={channel} meta={`${saved.owner || "No owner"} · ${saved.weeklyTarget > 0 ? `target ${saved.weeklyTarget} a week` : "no target"}`}
      value={actual === undefined ? "—" : saved.weeklyTarget > 0 ? `${actual} of ${saved.weeklyTarget}` : actual} valueNote={channelStatus(actual, saved.weeklyTarget)}>
      <form className="space-y-3" onSubmit={async event => { event.preventDefault(); if (await form.save()) toast({ title: `${channel} saved` }); }}>
        {form.changed && <ChangedNotice entry={form.changed} saving={form.saving} onTheirs={form.useTheirs} onMine={() => void form.keepMine()} />}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_9rem_auto] sm:items-end">
          <label className="col-span-2 grid gap-1 font-medium sm:col-span-1">Owner<Input className="min-h-11" maxLength={80} value={form.value.owner} onChange={e => form.edit({ owner: e.target.value })} data-testid={`input-owner-${id}`} /></label>
          <label className="grid gap-1 font-medium">Target a week<Input type="number" inputMode="numeric" min={0} className="min-h-11" value={form.value.weeklyTarget} onChange={e => form.edit({ weeklyTarget: wholeNumber(e.target.value) })} data-testid={`input-target-${id}`} /></label>
          <label className="grid gap-1 font-medium">This week<Input type="number" inputMode="numeric" min={0} className="min-h-11" value={draftActual ?? ""} onChange={e => form.edit({ weeks: e.target.value === "" ? otherWeeks : { ...otherWeeks, [monday]: wholeNumber(e.target.value) } })} data-testid={`input-actual-${id}`} /></label>
          <Button type="submit" className="col-span-2 min-h-11 sm:col-span-1" disabled={!form.dirty || form.saving || !!form.changed} data-testid={`button-channel-save-${id}`}>{form.saving ? "Saving…" : "Save"}</Button>
        </div>
        <p className="text-xs text-muted-foreground">Last three weeks: {[-3, -2, -1].map(back => { const week = addWeeks(monday, back); return `${shortDay(week)}, ${saved.weeks[week] ?? "no number"}`; }).join(" · ")}</p>
      </form>
    </DisclosureRow>
  );
}

function ContentReuse({ playbook }: { playbook: Playbook }) {
  const { toast } = useToast();
  const monday = thisMonday(), key = (id: string) => `reuse:${monday}:${id}`;
  const done = CONTENT_OUTPUTS.filter(output => playbook.isDone(key(output.id)));
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <section aria-labelledby="reuse-title" className="space-y-1 rounded-lg border bg-card px-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 id="reuse-title" className="text-base font-semibold">Content reuse</h3><p className="text-sm text-muted-foreground">Turn one statement review into {CONTENT_OUTPUTS.length} pieces of content each week. {done.length} done this week.</p></div>
        <Button variant="outline" className="min-h-11" onClick={() => setClearing(true)} disabled={done.length === 0} data-testid="button-repurpose-reset">Clear this week</Button>
      </div>
      <p className="text-sm text-muted-foreground">Take out the merchant's name and any number that identifies them, then replace the words in [BRACKETS] before you copy.</p>
      <ConfirmDialog open={clearing} busy={busy} title="Clear this week's checks?" description="Every item goes back to not done, for everyone." confirmLabel="Clear checks" testId="dialog-clear-repurpose" onClose={() => setClearing(false)}
        onConfirm={async () => { setBusy(true); for (const output of done) await playbook.setDone(key(output.id), false); setBusy(false); setClearing(false); toast({ title: "Checks cleared" }); }} />
      <ul className="divide-y">{CONTENT_OUTPUTS.map(output => {
        const id = key(output.id), on = playbook.isDone(id);
        return <li key={output.id} className="flex items-start gap-1" data-testid={`repurpose-item-${output.id}`}>
          <label className="mt-1.5 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center"><Checkbox checked={on} disabled={playbook.busy.has(id)} onCheckedChange={() => void playbook.setDone(id, !on)} aria-label={`Done: ${output.label}`} data-testid={`check-repurpose-${output.id}`} /></label>
          <ul className="min-w-0 flex-1"><DisclosureRow title={<span className={on ? "text-muted-foreground line-through" : ""}>{output.label}</span>} meta={output.format}><CopyBlock text={output.template} label={`${output.label} text`} /></DisclosureRow></ul>
        </li>;
      })}</ul>
    </section>
  );
}

function ToolLinks() {
  const row = "flex min-h-11 flex-col py-3 hover:bg-muted/40";
  return (
    <div className="space-y-6 rounded-lg border bg-card p-4">
      <section><h3 className="text-sm font-semibold">In this CRM</h3>
        <ul className="grid gap-x-8 md:grid-cols-2">{INTERNAL_TOOLS.map(tool => (
          <li key={tool.name} className="border-b"><Link href={tool.href} className={row} data-testid={`tool-card-${tool.name.toLowerCase().replace(/\s+/g, "-")}`}>
            <span className="text-sm font-medium text-primary underline underline-offset-2">{tool.name}</span><span className="mt-0.5 text-sm text-muted-foreground">{tool.description}</span></Link></li>))}</ul>
      </section>
      <section><h3 className="text-sm font-semibold">Outside tools</h3>
        <ul className="grid gap-x-8 md:grid-cols-2">{EXTERNAL_TOOLS.map(tool => (
          <li key={tool.name} className="border-b"><a href={tool.href} target="_blank" rel="noopener noreferrer" className={row} data-testid={`tool-card-ext-${tool.name.toLowerCase().replace(/\s+/g, "-")}`}>
            <span className="text-sm font-medium text-primary underline underline-offset-2">{tool.name}<span className="sr-only"> (opens in a new tab)</span></span><span className="mt-0.5 text-sm text-muted-foreground">{tool.description}</span></a></li>))}</ul>
      </section>
    </div>
  );
}

const OLD_IDS = { tasks: new Set(SECTIONS.flatMap(s => s.tasks.map(t => t.id))), channels: new Set(CHANNELS.map(c => c.id)), review: new Set(REVIEW_CHECKLIST.map(i => i.id)) };
const readBrowser = () => { try { return readOldPlaybook(key => localStorage.getItem(key), OLD_IDS); } catch { return null; } };
const forget = (keys: string[]) => { try { keys.forEach(key => localStorage.removeItem(key)); } catch { /* blocked storage holds nothing to remove */ } };

/** Work saved before the playbook was shared lives only in the browser it was typed in. This offers it to everyone, once. */
function EarlierWork() {
  const { toast } = useToast();
  const [old, setOld] = useState(readBrowser);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string[] | null>(null);
  if (!old || (!old.items.length && !old.partners.length)) return null;
  const parts = [old.checks && plural(old.checks, "check"), old.channels && plural(old.channels, "channel"), old.reviews && plural(old.reviews, "weekly review")].filter(Boolean).join(", ");

  async function share() {
    setSaving(true);
    let kept = 0;
    try {
      // Version 0 only adds. Anything already in the CRM stays as it is.
      for (const item of old!.items) if ("changed" in await savePlaybookEntry(item.key, item.value, 0)) kept++;
      forget(SHARED_KEYS);
      setOld(readBrowser());
      toast({ title: "Added to the CRM", description: kept ? `${plural(kept, "item")} already in the CRM ${kept === 1 ? "was" : "were"} left as ${kept === 1 ? "it was" : "they were"}.` : undefined });
    } catch (error) {
      toast({ title: "Not everything was added", description: plainError(error, "Your copy is still in this browser. Try again."), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([partnerCsv(old!.partners)], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "partner-list.csv"; a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section aria-label="Work kept in this browser" className="space-y-3 rounded-lg border bg-card p-4 text-sm" data-testid="playbook-earlier-work">
      {old.items.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-64">This browser holds playbook work from before it was shared: {parts}.</p>
        <div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={saving} onClick={() => void share()} data-testid="button-playbook-share">{saving ? "Adding…" : "Add it to the CRM"}</Button>
          <Button variant="outline" className="min-h-11" disabled={saving} onClick={() => setRemoving(SHARED_KEYS)}>Remove</Button></div>
      </div>}
      {old.partners.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-64">This browser also holds your old partner list, with {plural(old.partners.length, "partner")}. Partners are now kept in <Link href="/dashboard/partner-recruitment" className="text-primary underline underline-offset-2">Partners</Link>.</p>
        <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" onClick={download} data-testid="button-partner-export">Download list</Button>
          <Button variant="outline" className="min-h-11" onClick={() => setRemoving(PARTNER_KEYS)}>Remove</Button></div>
      </div>}
      <ConfirmDialog open={!!removing} destructive title={removing === PARTNER_KEYS ? "Remove the old partner list?" : "Remove the earlier playbook work?"} description="It is deleted from this browser and cannot be brought back." confirmLabel="Remove" testId="dialog-forget-playbook"
        onClose={() => setRemoving(null)} onConfirm={() => { forget(removing ?? []); setRemoving(null); setOld(readBrowser()); }} />
    </section>
  );
}

const TABS = [{ value: "plan", label: "Plan", testId: "tab-plan" }, { value: "review", label: "Weekly review", testId: "tab-weekly-review" }, { value: "tools", label: "Tools", testId: "tab-tools" }];

export default function GrowthPlaybook() {
  const playbook = useGrowthPlaybook();
  const [tab, setTab] = useState("plan");
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Growth playbook</h2>
        <p className="mt-1 text-sm text-muted-foreground">A plan for more signups that costs little or nothing. Every manager and admin sees and updates the same checks and numbers.</p>
      </div>
      {playbook.query.isError && !playbook.query.data ? <CrmDataState state="unavailable" message="The saved checks and numbers could not be loaded." onRetry={() => void playbook.query.refetch()} />
        : !playbook.query.data ? <CrmDataState state="loading" message="Loading the growth playbook…" />
        : <><EarlierWork />
          <PageTabs selectTestId="select-playbook-view" label="Playbook view" value={tab} tabs={TABS} onChange={setTab}>
            {tab === "plan" ? <PlanTab playbook={playbook} /> : tab === "review" ? <WeeklyReviewTab playbook={playbook} /> : <div className="space-y-6"><ToolLinks /><ContentReuse playbook={playbook} /></div>}
          </PageTabs></>}
    </div>
  );
}
