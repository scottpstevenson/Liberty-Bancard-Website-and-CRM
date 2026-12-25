import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatBusinessDateTime, NOT_RECORDED, plural } from "@shared/crm-format";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { StaffTable } from "@/components/crm/StaffTable";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { Empty, Figures, Heading, LINK, Loaded, read } from "@/components/operator/MonitorPanels";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const WINDOWS = "/api/admin/arbitration-windows";
interface Windows { humanTouchWindowHours: number; autoSendWindowMinutes: number; replyPendingWindowHours: number }
interface HeldBack { id: number; contactId: number | null; details: { channel?: string; signal?: string; resumeAfter?: string } | null; createdAt: string; contact: { firstName: string | null; lastName: string | null } | null }

const FIELDS: Array<{ key: keyof Windows; label: string; unit: "hour" | "minute"; max: number; hint: string }> = [
  { key: "humanTouchWindowHours", label: "After a rep was in touch", unit: "hour", max: 72, hint: "Gives the rep room to finish the conversation." },
  { key: "autoSendWindowMinutes", label: "After another automatic message", unit: "minute", max: 1440, hint: "Counted for email and text on their own." },
  { key: "replyPendingWindowHours", label: "While a reply waits for an answer", unit: "hour", max: 168, hint: "A person should answer first." },
];
const REASONS: Record<string, string> = { human_touch: "A rep was in touch", recent_auto_send: "Another automatic message went out", reply_pending: "Their reply needs an answer", appointment_proximity: "They have an appointment soon" };
const CHANNELS: Record<string, string> = { email: "Email", sms: "Text", call: "Call", voice: "Call" };
const reason = (signal?: string) => (signal ? REASONS[signal] ?? plainLabel(signal) : NOT_RECORDED);
const DAYS = [1, 3, 7, 14, 30];

/** When the CRM waited instead of sending, and how long it waits. The waits protect people from too many messages: this page only changes their length. */
export default function ArbitrationLog() {
  const { user } = useAuth();
  const [days, setDays] = useState(7);
  const [editing, setEditing] = useState(false);
  const windows = useCrmQuery<Windows>({ queryKey: [WINDOWS] });
  const list = useCrmQuery<{ items: HeldBack[] }>({ queryKey: ["/api/admin/arbitration-suppressions", days], queryFn: read(`/api/admin/arbitration-suppressions?days=${days}&limit=200`), refetchInterval: 60_000 });
  return <CrmPage className="space-y-8">
    <CrmPageHeader title="Waiting times" description="How long automatic messages wait, and who they waited for." />
    <section aria-label="How long to wait" className="space-y-3"><Heading title="How long to wait" action={user?.role === "admin" && windows.data ? <Button variant="outline" className={BUTTON} onClick={() => setEditing(true)} data-testid="button-edit-waits">Change waiting times</Button> : undefined}>{user?.role === "admin" ? undefined : "Only an admin can change these."}</Heading>
      <Loaded query={windows} what="the waiting times">{data => <><Figures testId="figures-waits" items={FIELDS.map(f => ({ label: f.label, value: data[f.key] ? plural(data[f.key], f.unit) : "No wait" }))} />
        {editing && <EditWaits current={data} onClose={() => setEditing(false)} />}</>}</Loaded>
    </section>
    <section aria-label="Messages that waited" className="space-y-3"><Heading title="Messages that waited" action={<div className="space-y-1.5"><Label htmlFor="dayFilter">Show the last</Label><select id="dayFilter" value={days} onChange={e => setDays(Number(e.target.value))} className="block min-h-11 rounded-md border bg-card px-3 text-base">{DAYS.map(d => <option key={d} value={d}>{plural(d, "day")}</option>)}</select></div>} />
      <Loaded query={list} what="the messages that waited">{({ items }) => {
        if (!items.length) return <Empty testId="waits-empty">No automatic message had to wait in the last {plural(days, "day")}.</Empty>;
        const counts = new Map<string, number>();
        for (const item of items) { const key = reason(item.details?.signal); counts.set(key, (counts.get(key) ?? 0) + 1); }
        return <div className="space-y-3"><Figures items={[{ label: "Waited", value: items.length === 200 ? "200 or more" : items.length }, ...[...counts].map(([label, value]) => ({ label, value }))]} />
          <StaffTable aria-label="Messages that waited"><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Message</TableHead><TableHead>Why it waited</TableHead><TableHead>Held back</TableHead><TableHead>Can go after</TableHead></TableRow></TableHeader>
            <TableBody>{items.map(item => { const name = [item.contact?.firstName, item.contact?.lastName].filter(Boolean).join(" ") || (item.contact ? "Contact with no name" : "Contact no longer here"); return <TableRow key={item.id}><TableCell>{item.contact && item.contactId ? <Link className={LINK} href={`/dashboard/contacts/${item.contactId}`}>{name}</Link> : name}</TableCell><TableCell>{item.details?.channel ? CHANNELS[item.details.channel] ?? plainLabel(item.details.channel) : NOT_RECORDED}</TableCell><TableCell>{reason(item.details?.signal)}</TableCell><TableCell>{formatBusinessDateTime(item.createdAt)}</TableCell><TableCell>{item.details?.resumeAfter ? formatBusinessDateTime(item.details.resumeAfter) : "When someone answers"}</TableCell></TableRow>; })}</TableBody></StaffTable></div>;
      }}</Loaded>
    </section>
  </CrmPage>;
}

function EditWaits({ current, onClose }: { current: Windows; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [values, setValues] = useState<Record<keyof Windows, string>>({ humanTouchWindowHours: String(current.humanTouchWindowHours), autoSendWindowMinutes: String(current.autoSendWindowMinutes), replyPendingWindowHours: String(current.replyPendingWindowHours) });
  const problems = Object.fromEntries(FIELDS.map(f => { const n = Number(values[f.key]); return [f.key, values[f.key].trim() === "" || !Number.isInteger(n) || n < 0 || n > f.max ? `Enter a whole number from 0 to ${f.max.toLocaleString("en-US")}.` : ""]; })) as Record<keyof Windows, string>;
  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", "/api/admin/arbitration-windows", Object.fromEntries(FIELDS.map(f => [f.key, Number(values[f.key])]))),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: [WINDOWS] }); toast({ title: "Waiting times saved" }); onClose(); },
    onError: error => toast({ title: requestProblem(error, "The waiting times were not saved. Try again."), variant: "destructive" }),
  });
  const wrong = FIELDS.some(f => problems[f.key]), dirty = FIELDS.some(f => values[f.key] !== String(current[f.key]));
  return <RecordEditDrawer open onOpenChange={open => { if (!open) onClose(); }} title="Change waiting times" description="Used from the next automatic message. 0 means no wait." dirty={dirty} saving={save.isPending} onSubmit={() => { if (!wrong) save.mutate(); }} submitLabel="Save waiting times" submitDisabled={wrong || !dirty} submitTestId="button-save-waits">
    <div className="space-y-5">{FIELDS.map(f => <Field key={f.key} id={f.key} label={`${f.label} (${f.unit}s)`} type="number" inputMode="numeric" min={0} max={f.max} value={values[f.key]} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} hint={f.hint} problem={problems[f.key]} />)}</div>
  </RecordEditDrawer>;
}
