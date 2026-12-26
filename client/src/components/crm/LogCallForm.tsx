/**
 * The one "Log a call" form. The contact page, Home, the Log a call page and the field app all show these fields and save
 * through the same command, so a result, a note or a follow-up means the same thing wherever it was entered.
 */
import { useId, useRef, useState } from "react";
import { CALL_RESULTS, SPOKE_RESULTS, isSpoke } from "@shared/call-outcomes";
import { BUSINESS_TIMEZONE, businessInputToInstant, businessZoneAbbreviation } from "@shared/business-time";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { humanErrorMessage } from "@/lib/api-error";
import { followUpAt } from "@/lib/follow-up-at";
import { invalidateWorkFacts } from "@/hooks/use-work-commands";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type CallDraft = { outcome: string; notes: string; /** Business wall time, `YYYY-MM-DDTHH:mm`. Empty means no follow-up. */ followUp: string };
export const emptyCall: CallDraft = { outcome: "", notes: "", followUp: "" };
export const callIsDirty = (draft: CallDraft) => !!(draft.outcome || draft.notes.trim() || draft.followUp);

const slug = (value: string) => value.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
export const callResultTestId = (value: string) => `call-result-${slug(value)}`;
const choice = (on: boolean) => cn("min-h-12 whitespace-normal px-3 text-center font-semibold", on && "border-primary bg-primary/10 text-primary ring-1 ring-primary hover:bg-primary/15 dark:text-foreground");

function Choices({ label, quiet, options, value, onChoose, columns, describedBy }: {
  label: string; quiet?: boolean; options: ReadonlyArray<{ value: string; label: string }>; value: string; onChoose: (value: string) => void; columns: string; describedBy?: string;
}) {
  const id = useId();
  return <div role="group" aria-labelledby={id} aria-describedby={describedBy}>
    <p id={id} className={quiet ? "mb-2 text-sm font-medium text-muted-foreground" : "mb-2 text-base font-semibold"}>{label}</p>
    <div className={cn("grid gap-2", columns)}>
      {options.map((option) => <Button key={option.value} type="button" variant="outline" aria-pressed={value === option.value} className={choice(value === option.value)}
        onClick={() => onChoose(option.value)} data-testid={callResultTestId(option.value)}>{option.label}</Button>)}
    </div>
  </div>;
}

/** Six results as buttons. "We spoke" opens a second, optional row. */
export function CallResultChoice({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  const id = useId(), spoke = isSpoke(value);
  return <div className="space-y-4" data-testid="call-results">
    <Choices label="How did it go?" options={CALL_RESULTS} value={spoke ? "Connected" : value} onChoose={onChange} columns="grid-cols-2 sm:grid-cols-3" describedBy={error ? id : undefined} />
    {error && <p id={id} role="alert" className="!mt-2 text-sm text-destructive">{error}</p>}
    {spoke && <Choices quiet label="After you spoke (optional)" options={SPOKE_RESULTS} value={value} onChoose={(next) => onChange(next === value ? "Connected" : next)} columns="grid-cols-3" />}
  </div>;
}

const FOLLOW_UP_TIME = "10:00";
const QUICK = [["Tomorrow", 1], ["In 3 days", 3]] as const;
const dueWords = (at: Date) => at.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: BUSINESS_TIMEZONE });

/** A follow-up always becomes a task, and the line below says exactly when it is due. */
export function FollowUpChoice({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId(), [picking, setPicking] = useState(false);
  const quick = QUICK.map(([label, days]) => ({ label, at: followUpAt(days, new Date(), FOLLOW_UP_TIME) }));
  const matched = quick.find((item) => item.at === value), custom = picking || (!!value && !matched), due = value ? businessInputToInstant(value) : null;
  return <div role="group" aria-labelledby={id}>
    <p id={id} className="mb-2 text-base font-semibold">Follow up</p>
    <div className="flex flex-wrap gap-2">
      {quick.map((item) => <Button key={item.label} type="button" variant="outline" className={choice(!custom && matched === item)} aria-pressed={!custom && matched === item}
        data-testid={`follow-up-${slug(item.label)}`} onClick={() => { setPicking(false); onChange(!custom && matched === item ? "" : item.at); }}>{item.label}</Button>)}
      <Button type="button" variant="outline" className={choice(custom)} aria-pressed={custom} data-testid="follow-up-pick" onClick={() => { setPicking(!custom); if (custom) onChange(""); }}>Pick a day</Button>
    </div>
    {custom && <div className="mt-3 space-y-1.5">
      <Label htmlFor={`${id}-when`}>Day and time ({businessZoneAbbreviation()})</Label>
      <Input id={`${id}-when`} type="datetime-local" className="min-h-11 max-w-xs text-base lg:text-sm" value={value} onChange={(event) => onChange(event.target.value)} data-testid="input-follow-up-date" />
    </div>}
    <p className="mt-2 text-sm text-muted-foreground" role="status" data-testid="follow-up-summary">
      {due ? `Adds a follow-up task for ${dueWords(due)}.` : custom ? "Choose a day and time." : "No follow-up task yet."}
    </p>
  </div>;
}

export function LogCallFields({ draft, onChange, outcomeError, canFollowUp = true }: { draft: CallDraft; onChange: (draft: CallDraft) => void; outcomeError?: string; /** A contact who is not approved yet cannot have tasks. */ canFollowUp?: boolean }) {
  const id = useId();
  return <div className="space-y-5">
    <CallResultChoice value={draft.outcome} error={outcomeError} onChange={(outcome) => onChange({ ...draft, outcome })} />
    <div className="space-y-2">
      <Label htmlFor={`${id}-notes`} className="text-base font-semibold">What was said</Label>
      <Textarea id={`${id}-notes`} rows={3} placeholder="Notes for next time" className="text-base lg:text-sm" value={draft.notes} onChange={(event) => onChange({ ...draft, notes: event.target.value })} data-testid="textarea-call-notes" />
    </div>
    {canFollowUp ? <FollowUpChoice value={draft.followUp} onChange={(followUp) => onChange({ ...draft, followUp })} />
      : <p className="text-sm text-muted-foreground">A follow-up can be added once this contact is approved.</p>}
  </div>;
}

/** The fields every form sends. The follow-up is saved with the call or not at all. */
export function callPayload(draft: CallDraft) {
  const [followUpOn, followUpTime] = draft.followUp ? draft.followUp.split("T") : [];
  return { direction: "outbound" as const, outcome: draft.outcome, summary: draft.notes.trim() || undefined, followUpOn, followUpTime };
}
export const saveCallLabel = (draft: Pick<CallDraft, "followUp">) => draft.followUp ? "Save call and follow-up" : "Save call";
export type SavedCall = { id: number; contactId: number; followUpTask?: { id: number; dueDate: string | null } | null };

/**
 * Saves one call once. The same form saved again after a lost answer reads the first call back instead of adding a second.
 */
export function useSaveCall() {
  const command = useRef<{ key: string; body: Record<string, unknown>; attempted: boolean } | null>(null), busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const save = async (contactId: number, fields: Record<string, unknown>): Promise<SavedCall | null> => {
    if (busy.current) return null;
    const payload = { contactId, ...fields }, key = JSON.stringify(payload);
    if (command.current?.key !== key) command.current = { key, body: { ...payload, idempotencyKey: crypto.randomUUID() }, attempted: false };
    const current = command.current;
    const readback = async (): Promise<SavedCall | undefined> => {
      const rows = await (await apiRequest("GET", `/api/call-logs/contact/${contactId}`)).json();
      if (!Array.isArray(rows)) throw new Error("The saved calls could not be read.");
      return rows.find((row) => row.idempotencyKey === current.body.idempotencyKey);
    };
    busy.current = true; setSaving(true);
    try {
      let saved = current.attempted ? await readback() : undefined;
      if (!saved) {
        current.attempted = true;
        try { saved = await (await apiRequest("POST", "/api/call-logs", current.body)).json(); }
        catch (error) { saved = await readback().catch(() => undefined); if (!saved) throw error; }
      }
      if (!saved || !Number.isSafeInteger(saved.id) || saved.contactId !== contactId) throw new Error("The saved call could not be read.");
      command.current = null;
      // Covers the page behind the form, so its next step, task count and activity follow the call.
      for (const queryKey of [["/api/call-logs"], ["/api/contacts", contactId], ["/api/tasks"], ["/api/my-day"]]) void queryClient.invalidateQueries({ queryKey });
      invalidateWorkFacts();
      return saved;
    } finally { busy.current = false; setSaving(false); }
  };
  return { save, saving };
}
export const callNotSaved = (error: unknown) => `${humanErrorMessage(error)} Save again. The call will not be saved twice.`;
