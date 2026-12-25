import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDate } from "@shared/crm-format";
import type { Contact } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { Chip, EmptyPanel, FactItem, Facts, offerReason, Panel, sectionButton, words } from "./shared";

/** What each saved offer means to the person selling it. */
const OFFERS: Record<string, string> = {
  beat_square: "Beat their Square rate", beat_stripe: "Beat their Stripe rate", beat_clover: "Beat their Clover rate", beat_toast: "Beat their Toast rate", beat_paypal: "Beat their PayPal rate",
  free_statement_analysis: "Free statement review", free_smart_terminal: "Free smart terminal",
  compliant_cash_discount_review: "Cash discount review", compliant_surcharge_review: "Surcharge review", dual_pricing_review: "Dual pricing review",
  industry_specific_rate_review: "Industry rate review", merchant_application: "Merchant application", partner_referral: "Partner referral",
};
const ACTIONS: Record<string, string> = {
  call_now: "Call now", book_appointment: "Book an appointment", upload_statement: "Get a statement", request_free_analysis: "Offer a free statement review",
  check_terminal_eligibility: "Check if they qualify for a terminal", explore_fee_offset_review: "Discuss passing on card fees", start_application: "Start the application",
  send_proposal: "Send a proposal", manual_review: "Review it yourself",
};
const offerName = (route: string) => OFFERS[route] ?? words(route) ?? route;
const actionName = (action: string) => ACTIONS[action] ?? words(action) ?? action;
/** A clue is stored as "processor:square" or a plain phrase; either way it is shown as words. */
const clue = (signal: string) => { const [kind, ...rest] = signal.split(":"); return rest.length ? `${words(kind)}: ${rest.join(":").replace(/_/g, " ").trim()}` : words(signal) ?? signal; };
const field = "text-base lg:text-sm";

interface OfferIntelligenceTabProps {
  contact: Contact;
  isManagerOrAdmin: boolean;
}

export function OfferIntelligenceTab({ contact, isManagerOrAdmin }: OfferIntelligenceTabProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showOverrideDialog, setShowOverrideDialog] = useState(false);
  const [overrideRoute, setOverrideRoute] = useState<string>("");
  const [overrideAction, setOverrideAction] = useState<string>("");
  const [overrideReason, setOverrideReason] = useState("");
  const [showFullReasoning, setShowFullReasoning] = useState(false);

  const refreshMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", `/api/contacts/${contact.id}/route-offer`, { updateContact: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contact.id] });
      toast({ title: "Offer checked" });
    },
    onError: (err: Error) => toast({ title: "Offer not checked", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const overrideMutation = useMutation({
    mutationFn: () => {
      if (!overrideRoute) throw new Error("Choose an offer");
      if (!overrideReason.trim()) throw new Error("Enter a reason");
      return apiRequest("PATCH", `/api/contacts/${contact.id}/offer-route`, {
        offerRoute: overrideRoute,
        recommendedNextAction: overrideAction || undefined,
        reason: overrideReason.trim(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contact.id] });
      setShowOverrideDialog(false);
      setOverrideRoute("");
      setOverrideAction("");
      setOverrideReason("");
      toast({ title: "Offer changed" });
    },
    onError: (err: Error) => toast({ title: "Offer not changed", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const chosenByPerson = contact.offerRoutingSource === "manual_override";
  const signals = (contact.offerMatchedSignals as string[] | null) ?? [];
  const reasoning = offerReason(contact.offerReasoning ?? ""), long = reasoning.length > 200;
  const check = (label: string, primary = false) => <Button size="sm" variant={primary ? "default" : "outline"} className={sectionButton} onClick={() => refreshMutation.mutate()} disabled={refreshMutation.isPending} data-testid="button-refresh-offer-route">{refreshMutation.isPending ? "Checking…" : label}</Button>;

  if (!contact.primaryOfferPath) return <EmptyPanel title="No suggested offer yet" testId="offer-intelligence-empty" action={check("Suggest an offer", true)}>We can suggest one from what is already on this contact. Nothing is sent to them.</EmptyPanel>;

  return (
    <>
      <Panel title="Suggested offer" testId="offer-intelligence-card" action={<>
        {check("Check again")}
        {isManagerOrAdmin && <Button size="sm" variant="outline" className={sectionButton} onClick={() => setShowOverrideDialog(true)} data-testid="button-override-offer-route">Change offer</Button>}
      </>}>
        <div className="space-y-4">
          <div className="space-y-1" data-testid="section-offer-route">
            <p className="text-lg font-semibold" data-testid="badge-offer-route">{offerName(contact.primaryOfferPath)}</p>
            {contact.recommendedNextAction && <p className="text-sm" data-testid="badge-next-action">Next: {actionName(contact.recommendedNextAction)}</p>}
            {chosenByPerson && <Chip testId="badge-manual-override">Chosen by a person</Chip>}
          </div>
          <Facts>
            {!chosenByPerson && contact.offerConfidence != null && <FactItem label="How sure we are" testId="section-confidence-bar">{contact.offerConfidence}%</FactItem>}
            {contact.processorDetected && <FactItem label="Current provider" testId="badge-processor-detected">{words(contact.processorDetected)}</FactItem>}
            {contact.offerRoutedAt && <FactItem label="Last checked" testId="text-routed-at">{formatBusinessDate(contact.offerRoutedAt)}</FactItem>}
          </Facts>
          {reasoning && <div className="text-sm" data-testid="section-reasoning">
            <h4 className="text-muted-foreground">Why this offer</h4>
            <p className="max-w-[75ch] break-words" data-testid="text-reasoning">{showFullReasoning || !long ? reasoning : `${reasoning.slice(0, 200)}…`}</p>
            {long && <Button variant="ghost" size="sm" className={`-ml-3 ${sectionButton}`} aria-expanded={showFullReasoning} onClick={() => setShowFullReasoning(!showFullReasoning)} data-testid="button-toggle-reasoning">{showFullReasoning ? "Show less" : "Show more"}</Button>}
          </div>}
          {signals.length > 0 && <div className="text-sm" data-testid="section-matched-signals"><h4 className="text-muted-foreground">Based on</h4><ul className="list-disc pl-5">{signals.map((signal, i) => <li key={i} className="break-words" data-testid={`badge-signal-${i}`}>{clue(signal)}</li>)}</ul></div>}
        </div>
      </Panel>

      <Dialog open={showOverrideDialog} onOpenChange={setShowOverrideDialog}>
        <DialogContent data-testid="dialog-override-offer-route">
          <DialogHeader><DialogTitle>Change the suggested offer</DialogTitle><DialogDescription>This updates the contact only. Nothing is sent to them.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="offer-choice">Offer</Label>
              <Select value={overrideRoute} onValueChange={setOverrideRoute}>
                <SelectTrigger id="offer-choice" className={`min-h-11 lg:min-h-9 ${field}`} data-testid="select-override-route"><SelectValue placeholder="Choose an offer" /></SelectTrigger>
                <SelectContent>{Object.keys(OFFERS).map(route => <SelectItem key={route} value={route}>{OFFERS[route]}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-2"><Label htmlFor="offer-action">Next step (optional)</Label>
              <Select value={overrideAction} onValueChange={setOverrideAction}>
                <SelectTrigger id="offer-action" className={`min-h-11 lg:min-h-9 ${field}`} data-testid="select-override-action"><SelectValue placeholder="Choose a next step" /></SelectTrigger>
                <SelectContent>{Object.keys(ACTIONS).map(action => <SelectItem key={action} value={action}>{ACTIONS[action]}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-2"><Label htmlFor="offer-reason">Reason</Label>
              <Input id="offer-reason" className={`min-h-11 lg:min-h-9 ${field}`} value={overrideReason} onChange={event => setOverrideReason(event.target.value)} data-testid="input-override-reason" /></div>
          </div>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setShowOverrideDialog(false)} data-testid="button-cancel-override">Cancel</Button>
            <Button className="min-h-11 lg:min-h-9" onClick={() => overrideMutation.mutate()} disabled={overrideMutation.isPending || !overrideRoute || !overrideReason.trim()} data-testid="button-confirm-override">{overrideMutation.isPending ? "Saving…" : "Save offer"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
