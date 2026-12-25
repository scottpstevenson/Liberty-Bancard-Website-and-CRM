import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Loader2, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { trackPhoneCallClick } from "@/lib/analytics";

/** The last card on a customer's proposal: accept it, or call or email with questions. */
export function ProposalNextStep({ token, accepted: savedAsAccepted, urgencyCtas }: { token: string; accepted: boolean; urgencyCtas?: string[] }) {
  const [justAccepted, setJustAccepted] = useState(false);
  const accepted = savedAsAccepted || justAccepted;
  const acceptMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/public/proposal/${token}/accept`, { method: "POST" });
      if (!res.ok) throw new Error("Acceptance was not saved");
    },
    onSuccess: () => setJustAccepted(true),
  });

  return (
    <Card className="border-sky-200 bg-sky-50" data-testid="card-cta">
      <CardContent className="p-6 sm:p-8 text-center">
        <h2 className="text-2xl font-bold text-slate-900 mb-3">
          {accepted ? "You accepted this proposal" : "Questions, or ready to go ahead?"}
        </h2>
        <p className="text-slate-600 mb-6 max-w-lg mx-auto">
          {accepted
            ? "We will contact you to confirm your pricing option and the next step. You can also call or email us."
            : "Accepting tells us you want to go ahead. It is not a contract. We will contact you to confirm your pricing option and the next step."}
        </p>

        {!accepted && urgencyCtas && urgencyCtas.length > 0 && (
          <div className="space-y-2 mb-6 max-w-md mx-auto">
            {urgencyCtas.map((cta, i) => (
              <div key={i} className="text-sm text-sky-700 flex items-center gap-2 justify-center">
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                {cta}
              </div>
            ))}
          </div>
        )}

        <div className="mb-3 flex justify-center">
          {accepted ? (
            <p role="status" className="flex items-center gap-2 font-semibold text-emerald-700" data-testid="text-proposal-accepted">
              <CheckCircle2 className="w-5 h-5" />
              Proposal accepted
            </p>
          ) : (
            <Button
              size="lg"
              className="gap-2 bg-sky-700 hover:bg-sky-800 w-full sm:w-auto"
              onClick={() => acceptMutation.mutate()}
              disabled={acceptMutation.isPending}
              data-testid="button-accept-proposal"
            >
              {acceptMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {acceptMutation.isPending ? "Accepting…" : "Accept this proposal"}
            </Button>
          )}
        </div>
        {acceptMutation.isError && !accepted && (
          <p role="alert" className="mb-4 text-sm font-semibold text-red-700" data-testid="text-accept-error">
            Your acceptance was not saved. Try again, or call us.
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button size="lg" variant="outline" className="gap-2 w-full sm:w-auto" asChild>
            <a href="tel:7863759726" data-testid="link-proposal-call" onClick={() => trackPhoneCallClick({ sourcePage: "/proposal" })}>
              <Phone className="w-4 h-4" />
              Call 786-375-9726
            </a>
          </Button>
          <Button size="lg" variant="outline" className="gap-2 w-full sm:w-auto" asChild>
            <a href="mailto:sales@libertybancard.com" data-testid="link-proposal-email">
              <Mail className="w-4 h-4" />
              Email us
            </a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
