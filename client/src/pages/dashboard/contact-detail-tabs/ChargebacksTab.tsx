import { useState, useRef, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDate, formatMoney } from "@shared/crm-format";
import { byChargebackUrgency, chargebackDue, chargebackSettled } from "@shared/chargeback-due";
import type { Chargeback } from "@shared/schema";
import { ChargebackCommandStatus } from "@/components/crm/ChargebackCommandStatus";
import { ChargebackMidSelect } from "@/components/crm/ChargebackMidSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { humanErrorMessage } from "@/lib/api-error";
import { observeChargebackBeforeNewKey } from "@/lib/chargeback-intent-readback";
import { actorIdentity, apiRequest } from "@/lib/queryClient";
import { Chip, EmptyPanel, FactItem, Facts, LoadProblem, Panel, SectionLoading, sectionButton, words, type Tone } from "./shared";

const field = "min-h-11 text-base lg:min-h-9 lg:text-sm";
const settled = (chargeback: Chargeback) => chargebackSettled(chargeback.status);
const wholeDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const TONE: Record<string, Tone> = { Won: "good", Lost: "bad", Responded: "plain" };

export function ContactChargebacksTab({ contactId }: { contactId: number }) {
  const queryClient = useQueryClient();
  const {user}=useAuth();
  const actor=actorIdentity(user);
  const intents=useRef<{actor:string;contactId:number;requests:Map<number,{key:string;payload:{midId:number;evidenceNotes?:string;caseNumber?:string}}>}>({actor,contactId,requests:new Map()});
  if (intents.current.actor!==actor || intents.current.contactId!==contactId) intents.current={actor,contactId,requests:new Map()};
  const [expandedSubmit, setExpandedSubmit] = useState<number | null>(null);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
  const [submitMid, setSubmitMid] = useState<Record<number, string>>({});
  const [submitNotes, setSubmitNotes] = useState<Record<number, string>>({});
  const [submitCase, setSubmitCase] = useState<Record<number,string>>({});
  const [submitResult, setSubmitResult] = useState<Record<number, { success: boolean; message: string }>>({});

  const { data: chargebacks = [], isLoading, isError, refetch } = useQuery<Chargeback[]>({
    queryKey: ["/api/chargebacks/contact", contactId],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/chargebacks/contact/${contactId}`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Authorized chargebacks unavailable");
      const rows=await res.json();
      if (!Array.isArray(rows)) throw new Error("Invalid chargeback collection");
      return rows;
    },
    enabled: !!contactId,
  });

  const submitMutation = useMutation({
    onMutate:()=>({boundary:intents.current}),
    mutationFn: async ({ id, mid, evidenceNotes }: { id: number; mid: string; evidenceNotes?: string }) => {
       const captured=intents.current;
      const payload={midId:Number(mid),evidenceNotes,caseNumber:submitCase[id]?.trim() || undefined};
      if (!Number.isSafeInteger(payload.midId) || payload.midId<=0) throw new Error("Choose the merchant ID first.");
      let intent=intents.current.requests.get(id);
       if(!intent){
         await observeChargebackBeforeNewKey(id);
         if(!mounted.current || captured!==intents.current)throw new Error("You moved to another contact or account, so nothing was sent.");
         intent=intents.current.requests.get(id);
       }
      if (!intent) {intent={key:crypto.randomUUID(),payload};intents.current.requests.set(id,intent);}
      if (JSON.stringify(payload)!==JSON.stringify(intent.payload)) throw new Error("Your first try is still being checked. Put the details back as they were and try again.");
      const res = await apiRequest("POST", `/api/chargebacks/${id}/submit-to-card-brand`, intent.payload,{"Idempotency-Key":intent.key});
      const receipt=await res.json();
      if (receipt?.accepted!==true || receipt.command?.chargebackId!==id) throw new Error("We could not confirm it. Try again without changing anything.");
      return receipt;
    },
    onSuccess: (data, variables, context) => {
      if(!mounted.current || context?.boundary!==intents.current)return;
      setSubmitResult(prev => ({
        ...prev,
        [variables.id]: { success: true, message: "Accepted and queued. The card brand has not confirmed it yet." },
      }));
      setExpandedSubmit(null);
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks/contact", contactId] });
      queryClient.invalidateQueries({queryKey:[`/api/chargebacks/${variables.id}/submission-commands`]});
    },
    onError: (err: any, variables, context) => {
      if(!mounted.current || context?.boundary!==intents.current)return;
      setSubmitResult(prev => ({
        ...prev,
        [variables.id]: { success: false, message: humanErrorMessage(err, "The response was not submitted.") },
      }));
    },
  });

  if (isLoading) return <SectionLoading label="Loading chargebacks" />;
  if (isError) return <LoadProblem what="Chargebacks" onRetry={() => void refetch()} />;
  if (chargebacks.length === 0) return <EmptyPanel title="No chargebacks" testId="text-no-chargebacks-contact">If a cardholder disputes a payment to this merchant, it appears here with the reply date.</EmptyPanel>;

  const open = byChargebackUrgency(chargebacks).filter(cb => !settled(cb)), closed = chargebacks.filter(settled);
  const won = closed.filter(cb => cb.status === "Won").length, lost = closed.filter(cb => cb.status === "Lost").length;

  const row = (cb: Chargeback) => {
    const isOpen = !settled(cb), due = chargebackDue(cb).state, late = due === "late", isExpanded = expandedSubmit === cb.id, result = submitResult[cb.id];
    return (
      <li key={cb.id} className="space-y-3 py-4 text-sm first:pt-0 last:pb-0" data-testid={`card-cb-${cb.id}`}>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-60 space-y-1">
            <div className="flex flex-wrap items-center gap-2"><p className="text-base font-semibold">{formatMoney(cb.amount)}</p><Chip tone={TONE[cb.status] ?? "warn"}>{words(cb.status)}</Chip></div>
            <p className="break-words">{(cb as Chargeback & { reasonDescription?: string | null }).reasonDescription || `Reason code ${cb.reasonCode}`}</p>
            <p className="text-muted-foreground">{words(cb.cardBrand)}{cb.transactionDate ? `, paid ${wholeDay.format(new Date(cb.transactionDate))}` : ""}</p>
            {isOpen && <p className={late || due === "today" ? "font-medium text-destructive" : undefined}>{cb.responseDeadline ? due === "today" ? "Reply due today" : `${late ? "Reply was due" : "Reply by"} ${wholeDay.format(new Date(cb.responseDeadline))}` : "Reply date not recorded"}</p>}
          </div>
          {isOpen && !isExpanded && <Button variant="outline" size="sm" className={sectionButton} aria-expanded={false} onClick={() => setExpandedSubmit(cb.id)} data-testid={`button-cb-submit-${cb.id}`}>Send evidence</Button>}
        </div>

        {isExpanded && <div className="space-y-4 border-t pt-4" data-testid={`form-cb-submit-${cb.id}`}>
          <h4 className="font-semibold">Send evidence for this chargeback</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <ChargebackMidSelect id={cb.id} value={submitMid[cb.id] ?? ""} disabled={submitMutation.isPending || !!result?.success} onChange={value => setSubmitMid(prev => ({ ...prev, [cb.id]: value }))} />
            <div className="space-y-1"><Label htmlFor={`cb-case-${cb.id}`}>Card brand case number (optional)</Label>
              <Input id={`cb-case-${cb.id}`} className={field} value={submitCase[cb.id] ?? ""} onChange={event => setSubmitCase(previous => ({ ...previous, [cb.id]: event.target.value }))} data-testid={`input-cb-case-${cb.id}`} /></div>
          </div>
          <div className="space-y-1"><Label htmlFor={`cb-notes-${cb.id}`}>What the evidence shows (optional)</Label>
            <Textarea id={`cb-notes-${cb.id}`} rows={3} className="text-base lg:text-sm" placeholder="Signed receipt, proof of delivery, messages with the customer" value={submitNotes[cb.id] ?? ""} onChange={e => setSubmitNotes(prev => ({ ...prev, [cb.id]: e.target.value }))} data-testid={`textarea-cb-notes-${cb.id}`} /></div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className={sectionButton} disabled={!submitMid[cb.id]?.trim() || submitMutation.isPending || result?.success} onClick={() => submitMutation.mutate({ id: cb.id, mid: submitMid[cb.id] ?? "", evidenceNotes: submitNotes[cb.id] })} data-testid={`button-cb-submit-confirm-${cb.id}`}>{submitMutation.isPending ? "Sending…" : "Send evidence"}</Button>
            <Button variant="outline" size="sm" className={sectionButton} onClick={() => setExpandedSubmit(null)}>Cancel</Button>
          </div>
          <ChargebackCommandStatus id={cb.id} />
        </div>}
        {result && <p role={result.success ? "status" : "alert"} className={result.success ? undefined : "text-destructive"} data-testid={`result-cb-submit-${cb.id}`}>{result.message}</p>}
        {result?.success && !isExpanded && <ChargebackCommandStatus id={cb.id} />}
      </li>
    );
  };

  return (
    <div className="space-y-4" data-testid="contact-chargebacks-tab">
      <Panel title="Chargebacks">
        <Facts>
          <FactItem label="Total" testId="text-cb-total">{chargebacks.length}</FactItem>
          <FactItem label="Reply overdue" testId="text-cb-overdue">{open.filter(cb => chargebackDue(cb).state === "late").length}</FactItem>
          <FactItem label="Amount disputed" testId="text-cb-amount">{formatMoney(chargebacks.reduce((sum, cb) => sum + (cb.amount || 0), 0))}</FactItem>
          <FactItem label="Won" testId="text-cb-winrate">{won + lost ? `${won} of ${won + lost} decided` : "—"}</FactItem>
        </Facts>
      </Panel>
      {open.length > 0 && <Panel title="Needs a reply"><ul className="divide-y">{open.map(row)}</ul></Panel>}
      {closed.length > 0 && <Panel title="Replied or decided"><ul className="divide-y">{closed.map(row)}</ul></Panel>}
    </div>
  );
}
