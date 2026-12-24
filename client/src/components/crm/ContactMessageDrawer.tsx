import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { plural } from "@shared/crm-format";
import { RecordEditDrawer } from "./RecordEditDrawer";

const receiptShape = z.object({
  total: z.number().int(), sent: z.number().int(), skipped: z.number().int(), errors: z.number().int(),
  results: z.array(z.object({ contactId: z.number().int(), status: z.enum(["sent", "skipped", "denied", "not_configured", "error"]) })),
});

/** One email or text to the ticked contacts through the existing guarded send. It is never sent twice: an unclear answer ends here. */
export function ContactMessageDrawer({ contactIds, channel, onClose, onUnclear }: { contactIds: number[]; channel: "email" | "sms"; onClose: () => void; onUnclear: () => void }) {
  const id = useId(), { toast } = useToast(), [, navigate] = useLocation();
  const [recipients] = useState(contactIds), [subject, setSubject] = useState(""), [message, setMessage] = useState(""), [unclear, setUnclear] = useState(false);
  const send = useMutation({
    retry: false,
    mutationFn: async () => {
      const receipt = receiptShape.parse(await (await apiRequest("POST", "/api/bulk-message", { contactIds: recipients, channel, subject: channel === "email" ? subject : undefined, message })).json());
      const received = new Set(receipt.results.map((row) => row.contactId)), count = (status: string) => receipt.results.filter((row) => row.status === status).length;
      if (receipt.total !== recipients.length || receipt.results.length !== recipients.length || !recipients.every((contact) => received.has(contact))
        || receipt.sent !== count("sent") || receipt.errors !== count("error") || receipt.skipped !== count("skipped")) throw new Error("Incomplete delivery receipt");
      return { ...receipt, denied: count("denied"), unavailable: count("not_configured") };
    },
    onError: () => {
      setUnclear(true);
      onUnclear();
      toast({ title: "Delivery couldn’t be confirmed", description: "Some messages may have been sent. Check conversations before sending again.", variant: "destructive",
        action: <ToastAction altText="Review conversations in Inbox" onClick={() => navigate("/dashboard/comms-hub")}>Open Inbox</ToastAction> });
    },
  });
  const result = send.data, finished = !!result || unclear, locked = finished || send.isPending;
  return <RecordEditDrawer open onOpenChange={(open) => { if (!open) onClose(); }} title={`${channel === "email" ? "Email" : "Text"} ${plural(recipients.length, "contact")}`} testId="contact-message-drawer"
    dirty={!finished && !!(subject || message)} saving={send.isPending} onSubmit={finished ? undefined : () => send.mutate()} submitLabel={channel === "email" ? "Send email" : "Send text"} submitDisabled={!message.trim()}
    submitTestId="button-bulk-send" cancelTestId="button-bulk-cancel" cancelLabel={finished ? "Close" : "Cancel"}>
    {unclear && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">Delivery couldn’t be confirmed. Check conversations in Inbox before writing another message.</p>}
    {result && <div role="status" className="space-y-1 rounded-md border p-3 text-sm" data-testid="bulk-results-summary">
      <p className="font-medium" data-testid="text-bulk-sent">Sent to {result.sent} of {plural(result.total, "contact")}.</p>
      {result.skipped > 0 && <p data-testid="text-bulk-skipped">{result.skipped} skipped.</p>}
      {result.denied > 0 && <p data-testid="text-bulk-blocked">{result.denied} not allowed: no permission to contact, or marked Do not contact.</p>}
      {result.unavailable > 0 && <p data-testid="text-bulk-unavailable">{result.unavailable} not sent because sending is not set up.</p>}
      {result.errors > 0 && <p data-testid="text-bulk-errors">{result.errors} failed.</p>}
    </div>}
    {!finished && <>
      {channel === "email" && <div className="space-y-1.5"><Label htmlFor={`${id}-subject`}>Subject</Label><Input id={`${id}-subject`} className="min-h-11" disabled={locked} value={subject} onChange={(event) => setSubject(event.target.value)} data-testid="input-bulk-subject" /></div>}
      <div className="space-y-1.5"><Label htmlFor={`${id}-message`}>Message</Label><Textarea id={`${id}-message`} rows={8} disabled={locked} value={message} onChange={(event) => setMessage(event.target.value)} data-testid="input-bulk-message" />
        <p className="text-sm text-muted-foreground">{"You can use {{firstName}}, {{lastName}}, {{companyName}} and {{email}}."}</p></div>
      <p className="text-sm text-muted-foreground" data-testid="text-compliance-disclaimer">By sending, you confirm these contacts agreed to hear from us. Anyone marked Do not contact, or without permission for texts, is skipped.</p>
    </>}
  </RecordEditDrawer>;
}
