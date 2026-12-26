import {formatBusinessDateTime} from "@shared/business-time";
import { StatementReviewPanel } from "@/components/crm/StatementReviewPanel";
import { DealPicker } from "@/components/crm/DealPicker";
import { plainError } from "@/lib/report-error";
import { formatMoney } from "@shared/crm-format";
import { EMPTY_CALC_INPUTS, type CalcInputs } from "@shared/public-cost-calculator";
import { PageTitle } from "@/components/ui/page-header";
import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { selectValue, statementViews } from "@/lib/crm-destination-state";
import { StatementChecks } from "@/components/statements/StatementChecks";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMutation } from "@tanstack/react-query";
import {useCrmQuery as useQuery} from "@/hooks/use-crm-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Loader2,
  FileText,
  DollarSign,
  TrendingDown,
  TrendingUp,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Shield,
  Zap,
  Target,
  Clock,
  Star,
  Send,
  XCircle,
  Link2,
  Copy,
  Eye,
  Mail,
  ChevronDown,
} from "lucide-react";
import type { Deal, Contact } from "@shared/schema";
import { formatTimeAgo } from "@/lib/utils";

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
  libertyMarginBps: number;
  libertyMonthlyRevenue: number;
}

interface Proposal {
  pricingBasisVersion?: string;
  merchantName: string;
  generatedAt: string;
  dealId: number;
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
  urgencyCtas: string[];
  complianceDisclaimer: string;
  verticalInsights?: {
    industryAvgRate: string;
    industryAvgTicket: string;
    verticalBenchmark: string;
    opportunityScore: number;
  };
  feeBreakdown: {
    currentInterchange: string;
    currentMarkup: string;
    currentMonthlyFees: string;
    currentPciFees: string;
    hiddenFees: string[];
  };
}

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(val);
}

function formatCurrencyExact(val: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(val);
}

const planIcons: Record<string, typeof DollarSign> = {
  cashDiscount: Zap,
  interchangePlus: Target,
  tieredReduction: TrendingDown,
};

const planColors: Record<string, string> = {
  cashDiscount: "text-emerald-600 dark:text-emerald-400",
  interchangePlus: "text-blue-600 dark:text-blue-400",
  tieredReduction: "text-amber-600 dark:text-amber-400",
};

/** ": Interchange plus" when the customer picked a plan on their proposal. */
function acceptedPlanName(proposal: unknown): string {
  const { acceptedPlan, plans } = (proposal ?? {}) as { acceptedPlan?: string; plans?: Array<{ shortName: string; name: string }> };
  const name = plans?.find((plan) => plan.shortName === acceptedPlan)?.name;
  return name ? `: ${name}` : "";
}

export default function StatementReview() {
  const { toast } = useToast();
  const { user } = useAuth();
  const canCheck = user?.role === "admin" || user?.role === "manager";
  const search = useSearch(), [, navigate] = useLocation();
  const allowed = canCheck ? statementViews : statementViews.filter((v) => v !== "checks");
  const view = selectValue(new URLSearchParams(search), "statementView", statementViews, "review", allowed);
  const tab = view.value;
  const setTab = (next: typeof tab) => {
    const params = new URLSearchParams(window.location.search);
    for (const key of ["underwritingView", "documentId"]) params.delete(key);
    params.set("statementView", next);
    navigate(`/dashboard/statement-review?${params}`);
  };
  const [selectedDealId, setSelectedDealId] = useState<string>("");
  const [quote, setQuote] = useState<CalcInputs>(EMPTY_CALC_INPUTS);
  const [writtenTermsReviewed, setWrittenTermsReviewed] = useState(false);
  const editQuote = (field: keyof CalcInputs, value: string) => {
    setQuote(current => ({ ...current, [field]: value }));
    setWrittenTermsReviewed(false);
  };

  // On a phone the form stays closed until it is asked for; on a wide screen it is always beside the list.
  const [formOpen, setFormOpen] = useState(false);
  const [askSend, setAskSend] = useState<{ deal: Deal; what: "proposal" | "link" } | null>(null);
  const show = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView?.({ block: "start" }));

  const [activeProposal, setActiveProposal] = useState<Proposal | null>(null);

  const { data: dealsRes, isLoading: dealsLoading } = useQuery<{ data: Deal[]; total: number }>({
    queryKey: ["/api/deals"],
  });
  const deals = dealsRes?.data ?? [];

  const { data: contactsRes } = useQuery<{ data: Contact[]; total: number }>({
    queryKey: ["/api/contacts"],
  });
  const contacts = contactsRes?.data ?? [];

  const dealsWithStatements = deals.filter(
    (d) => d.statementReceived || d.stage === "Statement Received" || d.effectiveRate
  );

  const sendProposalMutation = useMutation({
    mutationFn: async (dealId: number) => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/send-proposal`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: "Proposal emailed to the merchant" });
    },
    onError: (err: Error) => {
      toast({ title: "Proposal not sent", description: plainError(err), variant: "destructive" });
    },
  });

  const shareLinkMutation = useMutation({
    mutationFn: async (dealId: number) => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/generate-share-link`);
      return res.json();
    },
    onSuccess: async (data: { shareUrl: string }) => {
      try {
        await navigator.clipboard.writeText(data.shareUrl);
        toast({ title: "Link copied", description: "Send it to the merchant or paste it anywhere." });
      } catch {
        toast({ title: "Copy this link", description: data.shareUrl });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Link not created", description: plainError(err), variant: "destructive" });
    },
  });

  const emailShareLinkMutation = useMutation({
    mutationFn: async (dealId: number) => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/email-share-link`);
      return res.json();
    },
    onSuccess: (data: { email: string }) => {
      toast({ title: "Email sent", description: `Savings results link sent to ${data.email}.` });
    },
    onError: (err: Error) => {
      toast({ title: "Email not sent", description: plainError(err), variant: "destructive" });
    },
  });

  const handleSendProposal = (dealId: number) => {
    sendProposalMutation.mutate(dealId);
  };

  const generateMutation = useMutation({
    mutationFn: async (params: { dealId: number; quote: CalcInputs & { writtenTermsReviewed: boolean } }) => {
      const res = await apiRequest("POST", "/api/ai/generate-proposal", params);
      return res.json();
    },
    onSuccess: (data, sent) => {
      if (data?.error) {
        toast({ title: "Proposal not written", description: data.errorType === "credential" ? "The AI service is not set up. Ask an admin to check it." : data.errorType === "quota" ? "The AI service has reached its limit. Try again later." : "The AI service did not answer. Try again in a few minutes.", variant: "destructive" });
        return;
      }
      setActiveProposal({ ...data, dealId: sent.dealId });
      show("proposal-report");
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: "Proposal saved for review", description: `Written quote comparison for ${data.merchantName}` });
    },
    onError: (err: Error) => {
      toast({ title: "Proposal not saved", description: plainError(err), variant: "destructive" });
    },
  });

  const handleGenerate = () => {
    if (!selectedDealId) {
      toast({ title: "Choose a deal first", variant: "destructive" });
      return;
    }
    generateMutation.mutate({
      dealId: Number(selectedDealId),
      quote: { ...quote, writtenTermsReviewed },
    });
  };

  const handleViewExisting = (deal: Deal) => {
    if (deal.savingsProposal) {
      setActiveProposal({ ...(deal.savingsProposal as any), dealId: deal.id });
      show("proposal-report");
    } else {
      setSelectedDealId(String(deal.id));
      setFormOpen(true);
      show("new-proposal");
    }
  };

  /** The business leads; the person is only a fallback. */
  const businessName = (deal: Deal) => {
    const c = deal.contactId ? contacts.find((ct) => ct.id === deal.contactId) : undefined;
    return c?.companyName || (c ? `${c.firstName} ${c.lastName}`.trim() : "") || deal.name || "Merchant not recorded";
  };

  return (
    <div className="p-0 lg:p-6 space-y-5 max-w-7xl mx-auto" data-testid="page-statement-review">
      <div>
        <PageTitle className="text-2xl font-bold" data-testid="text-statement-review-title">Statement Analysis</PageTitle>
        <p className="mt-0.5 text-sm text-muted-foreground">Review what a merchant pays now, then write the proposal.</p>
      </div>
      {view.issues.length > 0 && <p role="status" className="rounded border p-3 text-sm">{view.issues[0].reason}</p>}
      <Tabs value={tab} onValueChange={(next) => setTab(next as typeof tab)}>
        <TabsList className="h-auto flex-wrap justify-start" data-testid="tabs-statement-analysis">
          <TabsTrigger value="review" className="min-h-11" data-testid="tab-statement-review">To review</TabsTrigger>
          {canCheck && <TabsTrigger value="checks" className="min-h-11" data-testid="tab-statement-checks">Checks</TabsTrigger>}
          <TabsTrigger value="proposals" className="min-h-11" data-testid="tab-statement-proposals">Proposals</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "review" && <StatementReviewPanel />}
      {tab === "checks" && canCheck && <StatementChecks />}
      {tab === "proposals" && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Savings proposals</h2>
        <Button variant="outline" className="min-h-11 lg:hidden" aria-expanded={formOpen} aria-controls="new-proposal" onClick={() => setFormOpen(open => !open)} data-testid="button-toggle-new-proposal">
          {formOpen ? "Close the form" : "New proposal"}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card id="new-proposal" className={`scroll-mt-32 ${formOpen ? "" : "max-lg:hidden"}`} data-testid="card-generate-proposal">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              New proposal
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <DealPicker value={selectedDealId ? Number(selectedDealId) : null} testId="select-deal" onChange={id => { setSelectedDealId(id ? String(id) : ""); setQuote(EMPTY_CALC_INPUTS); setWrittenTermsReviewed(false); }} />
            </div>

            <p className="text-sm text-muted-foreground">Copy these from the statement and the written quote. Enter 0 only when there is no charge.</p>
            <div className="space-y-2">
              <Label htmlFor="proposal-price-basis">Type of quote</Label>
              <Select value={quote.proposedBasis} onValueChange={value => editQuote("proposedBasis", value)}>
                <SelectTrigger id="proposal-price-basis"><SelectValue placeholder="Choose a type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_in">All-in pricing</SelectItem>
                  <SelectItem value="markup">Interchange-plus markup</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {([
              ["monthlyVolume", "Monthly card volume ($)", "input-proposal-volume"],
              ["currentRate", "Current effective rate (%)", "input-proposal-rate"],
              ["avgTicket", "Average sale ($), if there is a charge per sale", "input-proposal-ticket"],
              ["proposedRate", "Quoted rate or markup (%)", "input-proposal-quote-rate"],
              ["proposedPerTransaction", "Charge per sale ($)", "input-proposal-quote-per-txn"],
              ["proposedMonthlyFees", "Service and software charges ($ a month)", "input-proposal-quote-monthly"],
              ["proposedEquipmentMonthly", "Equipment charges ($ a month)", "input-proposal-quote-equipment"],
              ...(quote.proposedBasis === "markup"
                ? [["proposedPassThrough", "Card network costs ($ a month)", "input-proposal-quote-network"] as const]
                : []),
            ] as const).map(([field, label, testId]) => (
              <div key={field} className="space-y-2">
                <Label htmlFor={testId}>{label}</Label>
                <Input id={testId} value={quote[field]} onChange={event => editQuote(field, event.target.value)}
                  inputMode="decimal" maxLength={32} data-testid={testId} />
              </div>
            ))}
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5 shrink-0" checked={writtenTermsReviewed} onChange={event => setWrittenTermsReviewed(event.target.checked)} />
              I checked these numbers against the statement and the quote.
            </label>

            <Button
              className="w-full gap-2"
              onClick={handleGenerate}
              disabled={generateMutation.isPending || !selectedDealId || !writtenTermsReviewed}
              data-testid="button-generate-proposal"
            >
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Writing…
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Save proposal for review
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        <div className="lg:col-span-2">
          <Card data-testid="card-recent-reviews">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="w-4 h-4" />
                Deals with statements
              </CardTitle>
            </CardHeader>
            <CardContent>
              {dealsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : dealsWithStatements.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">No deals have a statement yet.</p>
              ) : (
                <div className="space-y-2">
                  {dealsWithStatements.slice(0, 10).map((deal) => (
                    <div
                      key={deal.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md border"
                      data-testid={`deal-row-${deal.id}`}
                    >
                      <div className="min-w-0 max-sm:w-full sm:flex-1">
                        <div className="font-medium text-sm truncate">
                          {businessName(deal)}
                        </div>
                        <div className="text-xs text-muted-foreground flex flex-wrap gap-2">
                          <span className="text-sm text-foreground">{deal.totalVolume ? `${formatMoney(deal.totalVolume)} a month` : "Volume not recorded"}, {deal.effectiveRate ? `rate ${/%/.test(deal.effectiveRate) ? deal.effectiveRate : `${deal.effectiveRate}%`}` : "rate not recorded"}</span>
                          <span>{deal.stage}</span>
                          {deal.shareToken && (deal.shareViewCount ?? 0) > 0 && (
                            <span
                              className="flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium"
                              data-testid={`text-view-count-${deal.id}`}
                              title={`Last viewed: ${formatTimeAgo(deal.shareLastViewedAt)}`}
                            >
                              <Eye className="w-3 h-3" />
                              Viewed {deal.shareViewCount} {deal.shareViewCount === 1 ? "time" : "times"}
                              {deal.shareLastViewedAt ? `, last seen ${formatTimeAgo(deal.shareLastViewedAt)}` : ""}
                            </span>
                          )}
                          {deal.shareToken && (deal.shareViewCount ?? 0) === 0 && (
                            <span className="flex items-center gap-1 text-muted-foreground" data-testid={`text-view-count-zero-${deal.id}`}>
                              <Eye className="w-3 h-3" />
                              Not opened yet
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {deal.savingsProposal ? (
                          <Badge
                            variant="secondary"
                            className={`text-xs ${deal.proposalStatus === "resent" ? "bg-orange-100 text-orange-700 border-orange-300" : ""}`}
                          >
                            <CheckCircle2 className="w-3 h-3 mr-1" />
                            {deal.proposalStatus === "resent" ? "Sent again, not opened" :
                             deal.proposalStatus === "sent" ? "Sent, not opened" :
                             deal.proposalStatus === "viewed" ? "Opened" :
                             deal.proposalStatus === "accepted" ? `Accepted${acceptedPlanName(deal.savingsProposal)}` :
                             "Ready to send"}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-xs">
                            No proposal
                          </Badge>
                        )}
                        {/* AI unavailable at generation time — proposal used the static template */}
                        {!!deal.savingsProposal && (deal.savingsProposal as Record<string, unknown>)._generationSource === "template" && (
                          <Badge variant="outline" className="text-xs border-amber-400 text-amber-600 dark:text-amber-400">
                            Standard template used
                          </Badge>
                        )}
                        {!!deal.savingsProposal && deal.proposalStatus !== "sent" && deal.proposalStatus !== "resent" && (
                          <Button
                            size="sm"
                            variant="default"
                            className="min-h-11"
                            onClick={() => setAskSend({ deal, what: "proposal" })}
                            disabled={sendProposalMutation.isPending}
                            data-testid={`button-send-deal-${deal.id}`}
                          >
                            {sendProposalMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3 mr-1" />}
                            Send
                          </Button>
                        )}
                        {!!deal.savingsProposal && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-11"
                                disabled={
                                  (shareLinkMutation.isPending && shareLinkMutation.variables === deal.id) ||
                                  (emailShareLinkMutation.isPending && emailShareLinkMutation.variables === deal.id)
                                }
                                data-testid={`button-share-deal-${deal.id}`}
                              >
                                {(shareLinkMutation.isPending && shareLinkMutation.variables === deal.id) ||
                                (emailShareLinkMutation.isPending && emailShareLinkMutation.variables === deal.id) ? (
                                  <Loader2 className="w-3 h-3 animate-spin mr-1" />
                                ) : (
                                  <Link2 className="w-3 h-3 mr-1" />
                                )}
                                Share
                                <ChevronDown className="w-3 h-3 ml-1" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => shareLinkMutation.mutate(deal.id)}
                                data-testid={`menu-copy-link-${deal.id}`}
                              >
                                <Copy className="w-3 h-3 mr-2" />
                                Copy link
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => setAskSend({ deal, what: "link" })}
                                data-testid={`menu-email-merchant-${deal.id}`}
                              >
                                <Mail className="w-3 h-3 mr-2" />
                                Email the link
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                        <Button
                          size="sm"
                          className="min-h-11"
                          aria-label={`${deal.savingsProposal ? "View" : "Write"} the proposal for ${businessName(deal)}`}
                          variant="outline"
                          onClick={() => handleViewExisting(deal)}
                          data-testid={`button-view-deal-${deal.id}`}
                        >
                          {deal.savingsProposal ? "View" : "Write proposal"}
                        </Button>
                      </div>
                    </div>
                  ))}
                  {dealsWithStatements.length > 10 && <p className="text-sm text-muted-foreground">Showing 10 of {dealsWithStatements.length}. Open the others from the Pipeline.</p>}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <AlertDialog open={!!askSend} onOpenChange={(open) => { if (!open) setAskSend(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{askSend?.what === "link" ? "Email the savings link?" : "Email this proposal?"}</AlertDialogTitle>
            <AlertDialogDescription>It goes to {askSend ? businessName(askSend.deal) : "the merchant"}. An email cannot be taken back once it is sent.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="button-confirm-send-proposal" onClick={() => { if (!askSend) return; if (askSend.what === "link") emailShareLinkMutation.mutate(askSend.deal.id); else handleSendProposal(askSend.deal.id); }}>
              {askSend?.what === "link" ? "Email the link" : "Email proposal"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {activeProposal && (
        <ProposalReport
          // The proposal on screen names its own deal. The deal picked in the form above can be a different merchant.
          key={activeProposal.dealId ?? "new"}
          proposal={activeProposal}
          dealId={activeProposal.dealId ?? (selectedDealId ? Number(selectedDealId) : undefined)}
          onProposalUpdated={(updated) => setActiveProposal((shown) => ({ ...updated, dealId: shown?.dealId ?? updated.dealId }))}
        />
      )}
      </>}
    </div>
  );
}

function ProposalReport({ proposal, dealId, onProposalUpdated }: { proposal: Proposal; dealId?: number; onProposalUpdated?: (p: Proposal) => void }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [editPlans, setEditPlans] = useState<PlanData[]>(proposal.plans);
  const [editRecommendedReason, setEditRecommendedReason] = useState(proposal.recommendedReason || "");

  const { currentState, plans, feeBreakdown, urgencyCtas, complianceDisclaimer } = proposal;
  const recommended = plans.find((p) => p.shortName === proposal.recommendedPlan) || plans[0];

  const editMutation = useMutation({
    mutationFn: async (data: { plans: PlanData[]; recommendedReason: string }) => {
      const res = await apiRequest("PUT", `/api/deals/${dealId}/edit-proposal`, data);
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      if (data.proposal && onProposalUpdated) {
        onProposalUpdated(data.proposal);
      }
      setEditing(false);
      toast({ title: "Proposal saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Proposal not saved", description: plainError(err), variant: "destructive" });
    },
  });

  const syncToGhlMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/sync-analysis-to-ghl`);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Sent to GHL" });
    },
    onError: (err: Error) => {
      toast({ title: "Not sent to GHL", description: plainError(err), variant: "destructive" });
    },
  });

  const handleEditPlanField = (planIndex: number, field: string, value: string | number) => {
    const updated = editPlans.map((plan, i) => {
      if (i !== planIndex) return plan;
      return { ...plan, [field]: value };
    });
    setEditPlans(updated);
  };

  const handleSaveEdits = () => {
    editMutation.mutate({ plans: editPlans, recommendedReason: editRecommendedReason });
  };

  return (
    <div id="proposal-report" className="space-y-6 scroll-mt-32" data-testid="proposal-report">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold" data-testid="text-proposal-merchant">
            Savings proposal: {proposal.merchantName}
          </h2>
          <p className="text-sm text-muted-foreground">
            Written {formatBusinessDateTime(proposal.generatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="gap-1">
            <Star className="w-3 h-3" />
            Recommended: {recommended?.name}
          </Badge>
          {dealId && !editing && proposal.pricingBasisVersion !== "written-quote-v1" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditPlans([...proposal.plans]);
                setEditRecommendedReason(proposal.recommendedReason || "");
                setEditing(true);
              }}
              data-testid="button-edit-proposal"
            >
              Edit
            </Button>
          )}
          {dealId && !editing && (
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => syncToGhlMutation.mutate()}
              disabled={syncToGhlMutation.isPending}
              data-testid="button-sync-ghl"
            >
              {syncToGhlMutation.isPending ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <TrendingUp className="w-3 h-3 text-blue-500" />
              )}
              Send to GHL
            </Button>
          )}
          {editing && (
            <>
              <Button
                size="sm"
                variant="default"
                onClick={handleSaveEdits}
                disabled={editMutation.isPending}
                data-testid="button-save-proposal-edits"
              >
                {editMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                Save changes
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} data-testid="button-cancel-edit">
                Cancel
              </Button>
            </>
          )}
        </div>
      </div>

      {proposal.verticalInsights && (
        <Card data-testid="card-vertical-insights" className="border-blue-100 bg-blue-50/30 dark:bg-blue-950/10">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-500" />
              Compared with the industry
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Industry comparison</p>
                <p className="text-sm font-medium">{proposal.verticalInsights.verticalBenchmark}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Industry average rate</p>
                <p className="text-sm font-medium">{proposal.verticalInsights.industryAvgRate}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Industry average ticket</p>
                <p className="text-sm font-medium">{proposal.verticalInsights.industryAvgTicket}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Opportunity score</p>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-blue-600 dark:text-blue-400">
                    {proposal.verticalInsights.opportunityScore} of 100
                  </p>
                  <div className="h-1.5 w-16 bg-blue-100 dark:bg-blue-900 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-blue-500" 
                      style={{ width: `${proposal.verticalInsights.opportunityScore}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {editing && (
        <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20" data-testid="card-edit-mode">
          <CardContent className="p-4">
            <p className="text-sm text-amber-700 dark:text-amber-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              Change the plan details, then save before you send.
            </p>
            <div className="mt-3 space-y-3">
              <div>
                <Label htmlFor="edit-reason">Why we recommend it</Label>
                <Input id="edit-reason"
                  value={editRecommendedReason}
                  onChange={(e) => setEditRecommendedReason(e.target.value)}
                  data-testid="input-edit-recommendation-reason"
                />
              </div>
              {editPlans.map((plan, idx) => (
                <div key={plan.shortName} className="border rounded-md p-3 space-y-2 bg-background">
                  <div className="font-medium text-sm">{plan.name}</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <Label htmlFor={`edit-rate-${idx}`}>Effective rate</Label>
                      <Input id={`edit-rate-${idx}`}
                        value={plan.effectiveRate}
                        onChange={(e) => handleEditPlanField(idx, "effectiveRate", e.target.value)}
                        data-testid={`input-edit-rate-${plan.shortName}`}
                      />
                    </div>
                    <div>
                      <Label htmlFor={`edit-month-${idx}`}>Monthly savings ($)</Label>
                      <Input id={`edit-month-${idx}`}
                        type="number"
                        value={plan.monthlySavings}
                        onChange={(e) => handleEditPlanField(idx, "monthlySavings", Number(e.target.value))}
                        data-testid={`input-edit-monthly-savings-${plan.shortName}`}
                      />
                    </div>
                    <div>
                      <Label htmlFor={`edit-year-${idx}`}>Yearly savings ($)</Label>
                      <Input id={`edit-year-${idx}`}
                        type="number"
                        value={plan.annualSavings}
                        onChange={(e) => handleEditPlanField(idx, "annualSavings", Number(e.target.value))}
                        data-testid={`input-edit-annual-savings-${plan.shortName}`}
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor={`edit-headline-${idx}`}>Headline</Label>
                    <Input id={`edit-headline-${idx}`}
                      value={plan.headline}
                      onChange={(e) => handleEditPlanField(idx, "headline", e.target.value)}
                      data-testid={`input-edit-headline-${plan.shortName}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card data-testid="card-current-state">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            What the merchant pays now
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <div>
              <div className="text-xs text-muted-foreground">Monthly volume</div>
              <div className="text-lg font-bold" data-testid="text-current-volume">
                {formatCurrency(currentState.monthlyVolume)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Effective rate</div>
              <div className="text-lg font-bold text-destructive" data-testid="text-current-rate">
                {currentState.effectiveRate}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Monthly fees</div>
              <div className="text-lg font-bold text-destructive" data-testid="text-current-monthly">
                {formatCurrencyExact(currentState.monthlyFees)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Yearly fees</div>
              <div className="text-lg font-bold text-destructive" data-testid="text-current-annual">
                {formatCurrency(currentState.annualFees)}
              </div>
            </div>
          </div>

          {currentState.topIssues && currentState.topIssues.length > 0 && (
            <div className="border-t pt-3">
              <div className="text-sm font-medium mb-2">Problems found</div>
              <ul className="space-y-1">
                {currentState.topIssues.map((issue, i) => (
                  <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                    <XCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                    {issue}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {feeBreakdown && feeBreakdown.hiddenFees && feeBreakdown.hiddenFees.length > 0 && (
            <div className="border-t pt-3 mt-3">
              <div className="text-sm font-medium mb-2">Hidden fees</div>
              <div className="flex flex-wrap gap-2">
                {feeBreakdown.hiddenFees.map((fee, i) => (
                  <Badge key={i} variant="outline" className="text-destructive border-destructive/30">
                    {fee}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plans.map((plan) => {
          const isRecommended = plan.shortName === proposal.recommendedPlan;
          const PlanIcon = planIcons[plan.shortName] || DollarSign;
          const colorClass = planColors[plan.shortName] || "text-foreground";

          return (
            <Card
              key={plan.shortName}
              className={isRecommended ? "ring-2 ring-primary" : ""}
              data-testid={`card-plan-${plan.shortName}`}
            >
              <CardHeader className="pb-3">
                {isRecommended && (
                  <Badge className="w-fit mb-2 gap-1">
                    <Star className="w-3 h-3" />
                    Recommended
                  </Badge>
                )}
                <CardTitle className="text-base flex items-center gap-2">
                  <PlanIcon className={`w-4 h-4 ${colorClass}`} />
                  {plan.name}
                </CardTitle>
                <p className="text-sm text-muted-foreground italic">
                  "{plan.headline}"
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="text-center p-4 rounded-md bg-muted/50">
                  <div className="text-xs text-muted-foreground mb-1">New rate</div>
                  <div className={`text-3xl font-bold ${colorClass}`} data-testid={`text-rate-${plan.shortName}`}>
                    {plan.effectiveRate}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="text-center p-2 rounded-md border">
                    <div className="text-xs text-muted-foreground">{plan.monthlySavings < 0 ? "Extra monthly cost" : "Monthly savings"}</div>
                    <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400" data-testid={`text-monthly-savings-${plan.shortName}`}>
                      {formatCurrency(Math.abs(plan.monthlySavings))}
                    </div>
                  </div>
                  <div className="text-center p-2 rounded-md border">
                    <div className="text-xs text-muted-foreground">{plan.annualSavings < 0 ? "Extra yearly cost" : "Yearly savings"}</div>
                    <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400" data-testid={`text-annual-savings-${plan.shortName}`}>
                      {formatCurrency(Math.abs(plan.annualSavings))}
                    </div>
                  </div>
                </div>

                <div className="text-center">
                  <Badge variant="secondary" className="text-sm gap-1">
                    <TrendingDown className="w-3 h-3" />
                    {plan.savingsPercent === 0 ? "Same fees" : `${Math.abs(plan.savingsPercent)}% ${plan.savingsPercent < 0 ? "higher" : "lower"} fees`}
                  </Badge>
                </div>

                <div className="text-sm text-muted-foreground">
                  {plan.howItWorks}
                </div>

                {plan.pros && plan.pros.length > 0 && (
                  <div>
                    <div className="text-xs font-medium mb-1.5">Advantages</div>
                    <ul className="space-y-1">
                      {plan.pros.map((pro, i) => (
                        <li key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
                          <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0 mt-0.5" />
                          {pro}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {plan.cons && plan.cons.length > 0 && (
                  <div>
                    <div className="text-xs font-medium mb-1.5">Keep in mind</div>
                    <ul className="space-y-1">
                      {plan.cons.map((con, i) => (
                        <li key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
                          <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0 mt-0.5" />
                          {con}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="border-t pt-3">
                  <div className="text-xs text-muted-foreground">Best for</div>
                  <div className="text-sm font-medium">{plan.bestFor}</div>
                </div>

              </CardContent>
            </Card>
          );
        })}
      </div>

      {proposal.recommendedReason && (
        <Card data-testid="card-recommendation">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-md bg-primary/10">
                <Target className="w-5 h-5 text-primary" />
              </div>
              <div>
                <div className="font-medium mb-1">Why {recommended?.name}</div>
                <p className="text-sm text-muted-foreground">{proposal.recommendedReason}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {urgencyCtas && urgencyCtas.length > 0 && (
        <Card data-testid="card-ctas">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="w-4 h-4" />
              Suggested next steps
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {urgencyCtas.map((cta, i) => (
              <div
                key={i}
                className="flex items-center gap-3 p-3 rounded-md border"
                data-testid={`cta-${i}`}
              >
                <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                <span className="text-sm font-medium">{cta}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex items-start gap-2 p-3 rounded-md bg-muted/30 border" data-testid="compliance-disclaimer">
        <Shield className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground">
          {complianceDisclaimer || "Eligibility, underwriting, card brand rules, and applicable laws apply. Savings estimates based on statement data provided. Actual results may vary."}
        </p>
      </div>

      <Card data-testid="card-liberty-margin">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="w-4 h-4" />
            What Liberty earns (staff only)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.map((plan) => (
              <div key={plan.shortName} className="p-3 rounded-md border text-center">
                <div className="text-xs text-muted-foreground mb-1">{plan.name}</div>
                <div className="text-lg font-bold">{formatCurrencyExact(plan.libertyMonthlyRevenue)} a month</div>
                <div className="text-xs text-muted-foreground">{(plan.libertyMarginBps / 100).toFixed(2)}% margin</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
