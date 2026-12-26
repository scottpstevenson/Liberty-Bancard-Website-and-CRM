import { contactReach } from "@shared/contact-reach";
import { businessInputToInstant, businessZoneAbbreviation } from "@shared/business-time";
import { useEffect, useState } from "react";
import { queryClient, getCsrfToken, apiRequest } from "@/lib/queryClient";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useOfflineQueue } from "@/hooks/use-offline-queue";
import { useAuth } from "@/hooks/use-auth";
import { Phone, MessageSquare, CheckSquare, Camera, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { ChoiceList, MobileContactPicker, MobileSheet, contactName } from "./mobile-parts";

export const CALL_OUTCOMES = [
  { value: "Connected - Interested", label: "Spoke, interested" },
  { value: "Connected - Send Review Summary", label: "Spoke, send the statement review" },
  { value: "Connected - Needs Proposal", label: "Spoke, needs a proposal" },
  { value: "Connected - Not a Fit", label: "Spoke, not a fit" },
  { value: "No Answer", label: "No answer" },
  { value: "Left Voicemail", label: "Left a voicemail" },
  { value: "No Show", label: "Did not show up" },
  { value: "Not Now (Nurture)", label: "Not now, check in later" },
] as const;
type CallOutcome = (typeof CALL_OUTCOMES)[number]["value"];
export const callOutcomeTestId = (outcome: string) => `button-outcome-${outcome.replace(/\s+/g, "-").toLowerCase()}`;

const SMS_TEMPLATES = [
  {
    label: "Quick check-in",
    body: "Hey {name}, just wanted to follow up on our conversation. Would love to connect when you have 10 minutes. — Liberty Bancard",
  },
  {
    label: "Ask for statements",
    body: "Hi {name}, if you send over your last 3 months of processing statements, I can put together a free savings analysis for you. No obligation. — Liberty Bancard",
  },
  {
    label: "Follow up on a proposal",
    body: "Hi {name}, just checking in on the proposal I sent over. Any questions I can answer? Happy to jump on a quick call. — Liberty Bancard",
  },
  {
    label: "Schedule a call",
    body: "Hi {name}, do you have 10 minutes this week for a quick call? I have some ideas that could help lower your processing costs. — Liberty Bancard",
  },
  {
    label: "After a meeting",
    body: "Great connecting with you today, {name}! I'll follow up with the details we discussed. Feel free to reach me anytime at 954-266-8214. — Liberty Bancard",
  },
];

type Tab = "call" | "sms" | "task" | "photo";

export default function MobileQuickLog({
  open,
  onClose,
  preselectedContactId,
}: {
  open: boolean;
  onClose: () => void;
  preselectedContactId?: number;
}) {
  const { toast } = useToast();
  const { user } = useAuth();
  const canUploadPhoto = user?.role === "admin" || user?.role === "manager";
  const [tab, setTab] = useState<Tab>("call");
  const [picked, setPicked] = useState<any | null>(null);
  const [cleared, setCleared] = useState(false);
  const [outcome, setOutcome] = useState<CallOutcome | "">("");
  const [callNotes, setCallNotes] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<number | null>(null);
  const [smsBody, setSmsBody] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState("normal");
  const [taskDue, setTaskDue] = useState("");
  const [photoCaption, setPhotoCaption] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Opened from a contact: read that person's own record, so the form always knows their name, number and refusals.
  const opened = useCrmQuery<any>({
    queryKey: ["/api/contacts", preselectedContactId],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/contacts/${preselectedContactId}`, undefined, undefined, signal)).json(),
    enabled: open && !!preselectedContactId,
  });
  const contact = picked ?? (cleared ? null : opened.data ?? null);
  const choose = (next: any | null) => { setError(""); setPicked(next); if (!next) setCleared(true); };
  const { executeOrQueue } = useOfflineQueue();

  useEffect(() => {
    if (!open) return;
    setTab("call"); setPicked(null); setCleared(false); setOutcome(""); setCallNotes(""); setSelectedTemplate(null); setSmsBody("");
    setTaskTitle(""); setTaskPriority("normal"); setTaskDue(""); setPhotoCaption(""); setError(""); setBusy(false);
  }, [open]);

  const textStop = contact ? contactReach(contact).text : null;
  const dirty = !!(outcome || callNotes.trim() || smsBody || taskTitle.trim() || taskDue || photoCaption.trim());

  async function send(url: string, body: Record<string, unknown>, done: (queued: boolean, reason?: string) => void, failed: string) {
    setError(""); setBusy(true);
    const { ok, queued, reason } = await executeOrQueue("POST", url, body);
    setBusy(false);
    if (ok || queued) done(queued, reason);
    // A contact added a moment ago is still being checked, and the server takes no task for it until that is done.
    else setError(reason === "Work item unavailable" ? "This contact cannot have tasks yet, because a new contact is checked first. Remove the contact to save the task on its own." : reason || failed);
  }

  const logCall = () => send("/api/call-logs", { contactId: contact?.id, direction: "outbound", outcome, summary: callNotes.trim() || undefined }, (queued, reason) => {
    void queryClient.invalidateQueries({ queryKey: ["/api/call-logs"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/contacts", contact?.id, "activity"] });
    toast({ title: queued ? "Call kept on this phone, not logged yet" : "Call logged", description: queued ? reason : contactName(contact) });
    onClose();
  }, "The call was not logged. Try again.");

  const logSms = () => {
    if (textStop) return;
    const body = smsBody.replaceAll("{name}", contact?.firstName || "there");
    return send("/api/call-logs", { contactId: contact?.id, direction: "outbound", outcome: "SMS Draft", summary: `SMS draft prepared (sending not confirmed): ${body.slice(0, 100)}` }, (queued, reason) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/call-logs"] });
      window.location.href = `sms:${contact.phone}?body=${encodeURIComponent(body)}`;
      toast({ title: "Text opened in your messages app", description: queued ? reason : "The CRM cannot see whether you send it." });
      onClose();
    }, "The text was not logged. Try again.");
  };

  const createTask = () => {
    const due = taskDue ? businessInputToInstant(taskDue) : null;
    if (taskDue && !due) { setError("Enter the due date and time in full, or clear it."); return; }
    return send("/api/tasks", { title: taskTitle.trim(), priority: taskPriority, dueDate: due?.toISOString(), contactId: contact?.id, status: "pending" }, (queued, reason) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      toast({ title: queued ? "Task kept on this phone, not saved yet" : "Task created", description: queued ? reason : undefined });
      onClose();
    }, "The task was not saved. Try again.");
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("type", "Photo");
    formData.append("category", "Other");
    formData.append("fileName", file.name);
    if (contact) formData.append("contactId", String(contact.id));
    if (photoCaption) formData.append("notes", photoCaption);
    setError(""); setBusy(true);
    try {
      const uploadHeaders: Record<string, string> = {};
      const csrf = getCsrfToken();
      if (csrf) uploadHeaders["X-CSRF-Token"] = csrf;
      const res = await fetch("/api/documents", { method: "POST", body: formData, headers: uploadHeaders, credentials: "include" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "The photo was not saved. Try again.");
      toast({ title: "Photo uploaded", description: "It is in Documents." });
      onClose();
    } catch (err) {
      setError(err instanceof TypeError ? "The photo was not saved. Check your connection, then try again." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const TABS: { id: Tab; label: string; icon: typeof Phone }[] = [
    { id: "call", label: "Call", icon: Phone },
    { id: "sms", label: "Text", icon: MessageSquare },
    { id: "task", label: "Task", icon: CheckSquare },
    ...(canUploadPhoto ? [{ id: "photo" as Tab, label: "Photo", icon: Camera }] : []),
  ];
  const save = {
    call: { saveLabel: "Log call", saveDisabled: !outcome || !contact, onSave: logCall, saveTestId: "button-log-call-submit" },
    sms: { saveLabel: "Open messages app", saveDisabled: !smsBody.trim() || !contact?.phone || !!textStop, onSave: logSms, saveTestId: "button-send-sms" },
    task: { saveLabel: "Create task", saveDisabled: !taskTitle.trim(), onSave: createTask, saveTestId: "button-create-quick-task" },
    photo: {},
  }[tab];

  return (
    <MobileSheet open={open} onClose={onClose} title="Quick log" dirty={dirty} busy={busy} error={error} testId="mobile-dialog-quick-log" {...save}>
      <div className="flex gap-1 rounded-lg bg-muted p-1" role="tablist" aria-label="What to log">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" role="tab" id={`quick-log-tab-${id}`} aria-controls="quick-log-panel" aria-selected={tab === id} data-testid={`tab-${id}`} onClick={() => { setTab(id); setError(""); }}
            className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md text-sm font-medium ${tab === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label}
          </button>
        ))}
      </div>

      <div id="quick-log-panel" role="tabpanel" aria-labelledby={`quick-log-tab-${tab}`} className="space-y-4">
      <MobileContactPicker label={tab === "call" || tab === "sms" ? "Contact" : "Contact (optional)"} value={contact} onChange={choose}
        testId={tab === "task" ? "select-task-contact" : tab === "photo" ? "select-photo-contact" : "select-contact"} />

      {tab === "call" && (
        <>
          <ChoiceList label="How did it go?" value={outcome} onChange={setOutcome} options={CALL_OUTCOMES} testId={callOutcomeTestId} />
          <div className="space-y-1.5">
            <Label htmlFor="quick-call-notes">Notes (optional)</Label>
            <Textarea id="quick-call-notes" data-testid="input-call-notes" value={callNotes} onChange={(e) => setCallNotes(e.target.value)} rows={3} />
          </div>
        </>
      )}

      {tab === "sms" && (
        <>
          {contact && textStop ? <p className="text-sm font-medium text-destructive" role="alert">{textStop.reason}. Do not text them.</p>
            : contact && !contact.phone && <p className="text-sm text-muted-foreground" role="status">No phone number is recorded for this contact.</p>}
          <ChoiceList label="Start from" value={selectedTemplate === null ? "" : String(selectedTemplate)} testId={(value) => `button-template-${value}`}
            onChange={(value) => { setSelectedTemplate(Number(value)); setSmsBody(SMS_TEMPLATES[Number(value)].body); }}
            options={SMS_TEMPLATES.map((template, index) => ({ value: String(index), label: template.label, hint: template.body }))} />
          {selectedTemplate !== null && (
            <div className="space-y-1.5">
              <Label htmlFor="quick-text-body">Message</Label>
              <Textarea id="quick-text-body" data-testid="input-sms-body" value={smsBody} onChange={(e) => setSmsBody(e.target.value)} rows={4} />
              <p className="text-xs text-muted-foreground">{"{name}"} becomes the contact's first name.</p>
            </div>
          )}
        </>
      )}

      {tab === "task" && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="quick-task-title">Task</Label>
            <Input id="quick-task-title" data-testid="input-quick-task-title" value={taskTitle} maxLength={500} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Call back about the statement" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quick-task-due">Due ({businessZoneAbbreviation()}, optional)</Label>
            <Input id="quick-task-due" data-testid="input-quick-task-due" type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quick-task-priority">Priority</Label>
            <select id="quick-task-priority" data-testid="select-task-priority" value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)} className="min-h-11 w-full rounded-md border bg-background px-3 text-base">
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
        </>
      )}

      {tab === "photo" && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="quick-photo-caption">Caption (optional)</Label>
            <Input id="quick-photo-caption" data-testid="input-photo-caption" value={photoCaption} onChange={(e) => setPhotoCaption(e.target.value)} placeholder="Business card, terminal" />
          </div>
          <label data-testid="button-upload-photo" className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed bg-muted px-4 py-6 text-sm font-medium focus-within:outline focus-within:outline-2 focus-within:outline-ring">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Camera className="h-5 w-5" aria-hidden="true" />}
            {busy ? "Uploading…" : "Take or choose a photo"}
            <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} onChange={handlePhotoUpload} />
          </label>
          <p className="text-xs text-muted-foreground">The photo is saved as soon as you choose it. Find it later in Documents.</p>
        </>
      )}
      </div>
    </MobileSheet>
  );
}
