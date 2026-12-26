import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import { useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, Phone } from "lucide-react";
import { trackPhoneCallClick } from "@/lib/analytics";
import { ProposalNextStep } from "@/components/public/ProposalNextStep";
import { PublicThemeShell } from "@/components/PublicThemeShell";

interface PlanData {
  name: string;
  shortName: string;
  headline: string;
  effectiveRate: string;
  monthlyFees: number;
  monthlySavings: number;
  annualSavings: number;
  savingsPercent: number;
  howItWorks: string;
  pros: string[];
  cons: string[];
  bestFor: string;
}

interface ProposalData {
  merchantName: string;
  contactFirstName: string;
  vertical: string;
  generatedAt: string;
  currentState: {
    monthlyVolume: number;
    effectiveRate: string;
    monthlyFees: number;
    annualFees: number;
    avgTicket: number;
    topIssues: string[];
  };
  plans: PlanData[];
  recommendedPlan: string;
  recommendedReason: string;
  recommendedTerminal: string;
  urgencyCtas: string[];
  complianceDisclaimer: string;
  accepted: boolean;
  acceptedPlan: string | null;
  feeBreakdown: {
    currentInterchange: string;
    currentMarkup: string;
    currentMonthlyFees: string;
    currentPciFees: string;
    hiddenFees: string[];
  };
}

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(val);
}

function formatCurrencyExact(val: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(val);
}

/** A customer document with a fixed light design, so it stays light when the phone or computer uses dark mode. */
export default function ProposalViewer() {
  return <PublicThemeShell><ProposalDocument /></PublicThemeShell>;
}

function ProposalDocument() {
  const { token } = useParams<{ token: string }>();

  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<string | null>(null);

  const { data: proposal, isLoading, error } = useQuery<ProposalData>({
    queryKey: ["/api/public/proposal", token],
    queryFn: async () => {
      const res = await fetch(`/api/public/proposal/${token}`);
      if (!res.ok) throw new Error("Proposal not found");
      return res.json();
    },
    enabled: !!token,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" data-testid="proposal-loading">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-sky-500 mx-auto mb-4" />
          <p className="text-slate-600">Loading your proposal…</p>
        </div>
      </div>
    );
  }

  if (error || !proposal) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" data-testid="proposal-not-found">
        <div className="text-center max-w-md px-6">
          <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Proposal not found</h1>
          <p className="text-slate-600 mb-6">
            This link has expired or was copied incompletely. Call us and we will send you a new proposal.
          </p>
          <Button className="gap-2" data-testid="button-call-us" asChild>
            <a href="tel:7863759726" onClick={() => trackPhoneCallClick({ sourcePage: "/proposal" })}>
              <Phone className="w-4 h-4" />
              Call 786-375-9726
            </a>
          </Button>
        </div>
      </div>
    );
  }

  const { currentState, plans, feeBreakdown, urgencyCtas, complianceDisclaimer } = proposal;
  const recommended = plans.find((p) => p.shortName === proposal.recommendedPlan) ?? plans[0];
  const plan = plans.find((p) => p.shortName === (proposal.accepted ? proposal.acceptedPlan : picked)) ?? recommended;
  const isRecommended = plan === recommended;
  const others = plans.filter((p) => p !== plan);
  const link = "inline-flex min-h-11 cursor-pointer items-center font-semibold text-blue-700 underline underline-offset-4";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" data-testid="page-proposal-viewer">
      <SEO title="Your Liberty Bancard Proposal" description="Review your custom Liberty Bancard processing proposal: pricing, projected savings, equipment, and next steps." path={`/proposal/${token || ""}`} noindex />
      <header className="bg-slate-900 text-white" data-testid="proposal-header">
        <div className="mx-auto flex max-w-3xl flex-wrap items-baseline justify-between gap-x-4 px-5 py-4">
          <span className="font-semibold">Liberty Bancard</span>
          <span className="text-sm text-slate-300"><span data-testid="text-proposal-merchant-name">Prepared for {proposal.merchantName}</span>
            {proposal.generatedAt && `, ${new Date(proposal.generatedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`}</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-5 py-6 sm:py-10">
        <div>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl" data-testid="text-proposal-heading">
            {plan && plan.annualSavings > 0 ? `${proposal.merchantName} could save ${formatCurrency(plan.annualSavings)} a year` : `A proposal for ${proposal.merchantName}`}
          </h1>
          <p className="mt-2 text-slate-600">
            {plan && plan.annualSavings < 0 ? `This plan is estimated to cost ${formatCurrency(-plan.annualSavings)} more a year than you pay now, based on the same card sales.`
              : `An estimate, based on ${formatCurrency(currentState.monthlyVolume)} a month in card sales and the fees you pay now.`}
          </p>
        </div>

        {plan && <dl className="grid grid-cols-2 divide-x rounded-xl border border-slate-200 bg-white" data-testid="proposal-comparison">
          <div className="p-4 sm:p-5">
            <dt className="text-sm text-slate-600">You pay now</dt>
            <dd><span className="block text-2xl font-bold" data-testid="text-proposal-now">{formatCurrency(currentState.monthlyFees)}</span><span className="text-sm text-slate-600">a month</span></dd>
          </div>
          <div className="p-4 sm:p-5">
            <dt className="text-sm text-slate-600">With this plan</dt>
            <dd><span className={`block text-2xl font-bold ${plan.monthlySavings > 0 ? "text-emerald-700" : ""}`} data-testid="text-proposal-new">{formatCurrency(plan.monthlyFees)}</span><span className="text-sm text-slate-600">a month, estimated</span></dd>
          </div>
        </dl>}

        {plan && <section className="rounded-xl border-2 border-blue-700 bg-white p-4 sm:p-6" data-testid="proposal-plan">
          <h2 className="text-lg font-bold sm:text-xl" data-testid="text-proposal-plan">{proposal.accepted && proposal.acceptedPlan === plan.shortName ? "Your plan" : isRecommended ? "Recommended" : "You chose"}: {plan.name}</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 marker:text-slate-500">
            <li>{plan.effectiveRate} effective rate on your card sales</li>
            {plan.howItWorks && <li>{plan.howItWorks}</li>}
            {plan.pros?.slice(0, 3).map((pro) => <li key={pro}>{pro}</li>)}
          </ul>
          {plan.cons?.length > 0 && <><h3 className="mt-4 text-sm font-semibold">Good to know</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-600">{plan.cons.map((con) => <li key={con}>{con}</li>)}</ul></>}
          {isRecommended && proposal.recommendedReason && <p className="mt-3 text-slate-600">{proposal.recommendedReason}</p>}
          {proposal.recommendedTerminal && <p className="mt-3 text-slate-600" data-testid="card-terminal-recommendation"><span className="font-semibold text-slate-900">Terminal:</span> {proposal.recommendedTerminal}</p>}
          {!isRecommended && !proposal.accepted && <button type="button" className={`${link} mt-2`} onClick={() => setPicked(null)} data-testid="button-use-recommended">Go back to the recommended plan</button>}
        </section>}

        {others.length > 0 && <details className="group" data-testid="proposal-other-plans">
          <summary className={`${link} list-none [&::-webkit-details-marker]:hidden`}>Compare the other {others.length === 1 ? "plan" : "plans"}</summary>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            {others.map((other) => (
              <section key={other.shortName} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4" data-testid={`card-pub-plan-${other.shortName}`}>
                <h3 className="font-bold">{other.name}{other === recommended && <span className="ml-2 text-sm font-medium text-blue-700">Recommended</span>}</h3>
                <p className="mt-1 text-sm text-slate-600">{other.headline}</p>
                <dl className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between gap-3"><dt className="text-slate-600">Effective rate</dt><dd className="font-semibold" data-testid={`text-pub-rate-${other.shortName}`}>{other.effectiveRate}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-slate-600">Monthly cost, estimated</dt><dd className="font-semibold">{formatCurrency(other.monthlyFees)}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-slate-600">{other.annualSavings < 0 ? "Extra cost a year" : "Savings a year"}</dt>
                    <dd className={`font-semibold ${other.annualSavings > 0 ? "text-emerald-700" : ""}`} data-testid={`text-pub-annual-savings-${other.shortName}`}>{formatCurrency(Math.abs(other.annualSavings))}</dd></div>
                </dl>
                {[...(other.pros ?? []), ...(other.cons ?? [])].length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">{[...(other.pros ?? []), ...(other.cons ?? [])].map((point) => <li key={point}>{point}</li>)}</ul>}
                {other.bestFor && <p className="mb-3 mt-3 text-sm"><span className="text-slate-600">Best for:</span> {other.bestFor}</p>}
                {!proposal.accepted && <Button variant="outline" className="mt-auto min-h-11 w-full" onClick={() => { setPicked(other.shortName); window.scrollTo({ top: 0, behavior: "smooth" }); }} data-testid={`button-choose-plan-${other.shortName}`}>Choose this plan</Button>}
              </section>
            ))}
          </div>
        </details>}

        <details data-testid="card-current-costs">
          <summary className={`${link} list-none [&::-webkit-details-marker]:hidden`}>See your current fees in detail</summary>
          <div className="mt-2 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {([
                ["Monthly card sales", formatCurrency(currentState.monthlyVolume), "text-pub-current-volume"],
                ["Effective rate", currentState.effectiveRate, "text-pub-current-rate"],
                ["Monthly fees", formatCurrencyExact(currentState.monthlyFees), "text-pub-current-monthly"],
                ["Yearly fees", formatCurrency(currentState.annualFees), "text-pub-current-annual"],
              ] as const).map(([label, value, testId]) => <div key={testId}><dt className="text-sm text-slate-600">{label}</dt><dd className="text-lg font-bold" data-testid={testId}>{value}</dd></div>)}
            </dl>
            {currentState.topIssues?.length > 0 && <div><h3 className="font-semibold">What we found in your statement</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-600">{currentState.topIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
            {feeBreakdown?.hiddenFees?.length > 0 && <div><h3 className="font-semibold">Extra fees on your statement</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-600">{feeBreakdown.hiddenFees.map((fee) => <li key={fee}>{fee}</li>)}</ul></div>}
          </div>
        </details>

        {!proposal.accepted && urgencyCtas?.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{urgencyCtas.map((cta) => <li key={cta}>{cta}</li>)}</ul>}
        <footer className="space-y-2 text-xs text-slate-600">
          {complianceDisclaimer && <p data-testid="text-compliance-disclaimer">{complianceDisclaimer}</p>}
          <p>© {new Date().getFullYear()} Liberty Bancard. All rights reserved.</p>
        </footer>
      </main>
      <ProposalNextStep token={token} accepted={proposal.accepted} plan={plan} choosing={plans.length > 1}
        onAccepted={() => queryClient.setQueryData<ProposalData>(["/api/public/proposal", token], (current) => current && { ...current, accepted: true, acceptedPlan: plan?.shortName ?? null })} />
    </div>
  );
}
