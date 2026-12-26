import { useRef, useState, type ComponentPropsWithoutRef } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { apiRequest } from "@/lib/queryClient"
import { requestProblem } from "@/lib/request-problem"
import { formatBusinessDateTime } from "@shared/crm-format"
import { ConfirmDialog } from "@/components/crm/ConfirmDialog"
import { useMutation } from "@tanstack/react-query"
import { Sparkles, Copy, Send, Loader2, Tag } from "lucide-react"
import { useMessageDraft } from "@/hooks/use-message-draft"
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation"
import { INDUSTRIES } from "@shared/industries"
import { RecordPicker, type RecordChoice } from "@/components/communications/RecordPicker"

const VERTICAL_SLUG_TO_DISPLAY: Record<string, string> = {
  med_spa: "Med Spa",
  dental: "Dental",
  auto_repair: "Auto Repair",
  salon: "Salon",
  gym: "Gym",
  hotel: "Hotel",
  landscaping: "Landscaping",
  construction: "Construction",
  legal: "Legal",
  restaurant: "Restaurant",
  retail: "Retail",
  healthcare: "Healthcare",
}

function resolveVerticalDisplayName(vertical: string): string {
  if (!vertical) return ""
  const bySlug = VERTICAL_SLUG_TO_DISPLAY[vertical.toLowerCase().replace(/[\s/]+/g, "_")]
  if (bySlug) return bySlug
  const direct = VERTICAL_SLUG_TO_DISPLAY[vertical.toLowerCase()]
  if (direct) return direct
  return vertical
}

interface EmailComposerProps {
  contactId?: number
  prospectId?: number
  initialVertical?: string
  /** Text to start from. It counts as typed, so a saved draft never replaces it. */
  initialDraft?: { subject: string; body: string }
  onClose: () => void
  open: boolean
  onCloseAutoFocus?: ComponentPropsWithoutRef<typeof DialogContent>["onCloseAutoFocus"]
}

/** Opened from a contact it writes to that contact. Opened from the header, the writer chooses the contact first. */
export function EmailComposer({ contactId: givenContactId, prospectId, initialVertical, initialDraft, onClose, open, onCloseAutoFocus }: EmailComposerProps) {
  const [context, setContext] = useState("")
  const [tone, setTone] = useState("")
  const [vertical, setVertical] = useState(initialVertical || "")
  const [subject, setSubject] = useState(initialDraft?.subject ?? "")
  const [body, setBody] = useState(initialDraft?.body ?? "")
  const { toast } = useToast()
  const [recipient, setRecipient] = useState<RecordChoice | null>(null)
  const [keptText, setKeptText] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const reopenSaved = () => { setReplacing(false); typed.current = false; void draft.reopen() }
  // Text already typed is never replaced because a recipient was chosen.
  const typed = useRef(!!initialDraft)
  const choosesRecipient = !givenContactId && !prospectId
  const contactId = givenContactId ?? recipient?.id
  const outbound = useOutboundPauseObservation()
  const sendingOpen = outbound.data?.state === "unpaused"
  const draft = useMessageDraft({
    contextType: contactId ? "contact" : prospectId ? "prospect" : "global",
    contextId: String(contactId || prospectId || "unaddressed"),
    channel: "email",
  }, open, saved => {
    if (typed.current && (subject || body)) { setKeptText(true); return }
    setKeptText(false); setSubject(saved.subject); setBody(saved.body)
  })
  const edit = (field: "subject" | "body", value: string) => { typed.current = true; field === "subject" ? setSubject(value) : setBody(value) }
  const choose = (next: RecordChoice | null) => {
    setKeptText(false)
    if (!typed.current) { setSubject(""); setBody("") }
    setRecipient(next)
  }
  const sendBlocked = !sendingOpen ? outbound.reason
    : !contactId ? "Choose a recipient to send."
    : recipient && !recipient.email ? "This contact has no email address saved."
    : !subject.trim() || !body.trim() ? "Add a subject and a message to send." : null

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/ai/compose-email", {
        contactId,
        prospectId,
        context: vertical ? `[Vertical: ${vertical}] ${context}` : context,
        tone,
        vertical,
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return res.json() as Promise<any>
    },
    onSuccess: (data) => {
      if (data?.error) {
        toast({ title: data.errorType === "quota" ? "Writing help has reached its limit" : "Writing help is not available", description: data.message || "Write the email yourself, or try again later.", variant: "destructive" })
        return
      }
      typed.current = true
      setSubject(data.subject)
      setBody(data.body)
      toast({ title: "Draft written", description: "Check and edit it before you save." })
    },
    onError: (error: Error) => {
      toast({ title: "The draft was not written", description: requestProblem(error, "Write the email yourself, or try again."), variant: "destructive" })
    },
  })

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!contactId) throw new Error("Choose a recipient first")
      if (!sendingOpen) throw new Error(outbound.reason)
      const res = await apiRequest("POST", `/api/contacts/${contactId}/send-email`, { subject, body })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as any).message ?? "The email was not sent")
      }
      return res.json() as Promise<{ success: boolean; messageId?: string }>
    },
    onSuccess: () => {
      toast({ title: "Email sent", description: "HighLevel accepted the email. Delivery shows under Sent emails." })
      typed.current = false; setSubject(""); setBody("")
      onClose()
    },
    onError: (error: Error) => {
      toast({ title: "The email was not sent", description: requestProblem(error, "Your text is still here. Try again."), variant: "destructive" })
    },
  })

  const handleCopy = async () => {
    const fullEmail = `Subject: ${subject}\n\n${body}`
    await navigator.clipboard.writeText(fullEmail)
    toast({ title: "Email copied" })
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} aria-describedby={undefined} className="flex max-h-[calc(100dvh-2rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 max-sm:fixed max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:!w-screen max-sm:!max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none" data-testid="dialog-email-composer">
        <DialogHeader className="shrink-0 border-b px-5 py-6 text-left">
          <DialogTitle>New email</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {choosesRecipient && (
            <div>
              <RecordPicker kind="contact" label="To" placeholder="Choose a contact by name or email" testId="select-email-recipient" value={recipient?.id} onSelect={choose} disabled={draft.save.isPending || sendMutation.isPending} />
              <p className="mt-1 text-xs text-muted-foreground" data-testid="text-email-recipient">
                {recipient ? recipient.email ? `Goes to ${recipient.email}` : "This contact has no email address saved. Add one on the contact record." : "Email can go only to people saved as contacts. You can write and save first."}
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email-subject">Subject</Label>
            <Input id="email-subject" data-testid="input-email-subject" className="min-h-11 text-base md:text-sm" value={subject} onChange={(e) => edit("subject", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email-body">Message</Label>
            <Textarea id="email-body" data-testid="textarea-email-body" className="min-h-[180px] text-base md:text-sm" value={body} onChange={(e) => edit("body", e.target.value)} />
          </div>
          {keptText && <p role="status" className="text-sm">This contact already has a saved draft. Your text was kept. Choose Reopen saved draft to use the saved one instead.</p>}

          <details className="rounded-lg border">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm font-medium"><Sparkles className="size-4" aria-hidden="true" />Help me write it</summary>
            <div className="space-y-3 border-t p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="email-vertical">Industry</Label>
                  <Select value={vertical} onValueChange={(v) => setVertical(v === "_none" ? "" : v)}>
                    <SelectTrigger id="email-vertical" className="min-h-11" data-testid="select-email-vertical">
                      <SelectValue placeholder="Any industry" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Any industry</SelectItem>
                      {/* The industry saved on the record stays on offer, even under an older name. */}
                      {[...(vertical && !(INDUSTRIES as readonly string[]).includes(vertical) ? [vertical] : []), ...INDUSTRIES].map(v => (
                        <SelectItem key={v} value={v} data-testid={`option-email-vertical-${v.toLowerCase().replace(/\W+/g, "-")}`}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email-tone">Tone</Label>
                  <Select value={tone} onValueChange={setTone}>
                    <SelectTrigger id="email-tone" className="min-h-11" data-testid="select-email-tone">
                      <SelectValue placeholder="Choose a tone" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="consultative and professional">Professional</SelectItem>
                      <SelectItem value="friendly and casual">Friendly</SelectItem>
                      <SelectItem value="urgent follow-up">Urgent follow-up</SelectItem>
                      <SelectItem value="value-driven pitch">Focused on savings</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email-context">What is this email about?</Label>
                <Textarea id="email-context" data-testid="input-email-context" className="text-base md:text-sm" value={context} onChange={(e) => setContext(e.target.value)} />
              </div>
              {vertical && (
                <p className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="vertical-context-indicator">
                  <Tag className="size-3" aria-hidden="true" />Written for {resolveVerticalDisplayName(vertical)}
                </p>
              )}
              <Button data-testid="button-generate-email" variant="outline" className="min-h-11 w-full" onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending || !context || !tone}>
                {generateMutation.isPending ? <><Loader2 className="mr-2 size-4 motion-safe:animate-spin" />Writing…</> : "Write a draft"}
              </Button>
              {(subject || body) && <p className="text-xs text-muted-foreground">This replaces the subject and message above.</p>}
            </div>
          </details>
        </div>

        <div className="shrink-0 space-y-2 border-t px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {sendBlocked && <p id="email-send-blocked" className="text-sm" role="status" data-testid="text-email-send-blocked" data-crm-paused={!sendingOpen ? "true" : undefined}>{sendBlocked}</p>}
          <p role={draft.error ? "alert" : "status"} className={draft.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {draft.error || (draft.loading ? "Loading saved draft…" : draft.savedAt ? `Draft saved ${formatBusinessDateTime(draft.savedAt)}. Not sent.` : "No saved draft. Saving never sends.")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="min-h-11" data-testid="button-save-email-draft" disabled={draft.loading || draft.save.isPending || (!subject.trim() && !body.trim())} onClick={() => { setKeptText(false); draft.retrySave({ subject, body }) }}>
              {draft.save.isPending ? "Saving…" : "Save draft"}
            </Button>
            {(draft.savedAt || draft.error) && <Button variant="ghost" className="min-h-11" disabled={draft.loading}
              onClick={() => { if (typed.current && (body || subject)) setReplacing(true); else reopenSaved() }}>Reopen saved draft</Button>}
            <Button data-testid="button-copy-email" variant="ghost" className="min-h-11" disabled={!subject && !body} onClick={handleCopy}><Copy className="mr-2 size-4" aria-hidden="true" />Copy</Button>
            <Button data-testid="button-send-email" className="ml-auto min-h-11" onClick={() => sendMutation.mutate()} disabled={sendMutation.isPending || !!sendBlocked} aria-describedby={sendBlocked ? "email-send-blocked" : undefined}>
              {sendMutation.isPending ? <><Loader2 className="mr-2 size-4 motion-safe:animate-spin" />Sending…</> : <><Send className="mr-2 size-4" aria-hidden="true" />{sendingOpen ? "Send" : "Send paused"}</>}
            </Button>
          </div>
        </div>
        <ConfirmDialog open={replacing} title="Replace your text with the saved draft?" description="Anything you typed after the last save will be lost." confirmLabel="Use saved draft" cancelLabel="Keep my text" onConfirm={reopenSaved} onClose={() => setReplacing(false)} testId="dialog-reopen-draft" />
      </DialogContent>
    </Dialog>
  )
}
