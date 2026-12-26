import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackPhoneCallClick } from "@/lib/analytics";

/** Stays at the bottom of a customer's proposal: accept it, or call or email with questions. */
export function ProposalNextStep({ token, accepted, plan, choosing, onAccepted }: {
  token: string; accepted: boolean; plan?: { name: string; shortName: string };
  /** More than one plan is offered, so the button says which one is being accepted. */
  choosing: boolean;
  onAccepted: () => void;
}) {
  const acceptMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/public/proposal/${token}/accept`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: plan?.shortName }),
      });
      if (!res.ok) throw new Error("Acceptance was not saved");
    },
    onSuccess: onAccepted,
  });

  return (
    <section className="sticky bottom-[var(--consent-height,0px)] z-10 border-t border-slate-200 bg-white" aria-label="Accept or ask a question" data-testid="card-cta">
      <div className="mx-auto max-w-3xl px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center">
        {accepted ? <>
          <p role="status" className="flex items-center justify-center gap-2 font-semibold text-emerald-700" data-testid="text-proposal-accepted"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />Proposal accepted</p>
          <p className="mb-2 mt-1 text-sm text-slate-600">Your rep will contact you to finish.</p>
        </> : <>
          {choosing && plan && <p className="mb-2 text-sm text-slate-600" data-testid="text-accepting-plan">Plan: <span className="font-semibold text-slate-900">{plan.name}</span></p>}
          <Button size="lg" className="min-h-12 w-full gap-2 bg-blue-700 text-base text-white hover:bg-blue-800" onClick={() => acceptMutation.mutate()} disabled={acceptMutation.isPending} data-testid="button-accept-proposal">
            {acceptMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {acceptMutation.isPending ? "Accepting…" : "Accept this proposal"}
          </Button>
          {acceptMutation.isError
            ? <p role="alert" className="my-2 text-sm font-semibold text-red-700" data-testid="text-accept-error">Your acceptance was not saved. Try again, or call us.</p>
            : <p className="my-2 text-sm text-slate-600">This is not a contract. Your rep will contact you to finish.</p>}
        </>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="min-h-11" asChild>
            <a href="tel:7863759726" data-testid="link-proposal-call" onClick={() => trackPhoneCallClick({ sourcePage: "/proposal" })}>Call with a question</a>
          </Button>
          <Button variant="outline" className="min-h-11" asChild>
            <a href="mailto:sales@libertybancard.com" data-testid="link-proposal-email">Email us</a>
          </Button>
        </div>
      </div>
    </section>
  );
}
