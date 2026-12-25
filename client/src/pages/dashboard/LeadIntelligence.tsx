import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { humanErrorMessage } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { knownCount } from "@/lib/outreach-labels";
import { formatBusinessDate, formatBusinessDateTime, NOT_RECORDED } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { ReadProblem } from "@/components/crm/ReadAge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Loader2, RefreshCw, Sparkles, CheckCircle2, XCircle, AlertTriangle, Shield, Route } from "lucide-react";

interface LeadIntelligenceData {
  contact: {
    id: number;
    name: string;
    company: string;
    vertical: string;
    monthlyVolume: string;
    currentProvider: string;
    painPoints: string[];
    contractStatus: string;
    lookingReason: string;
    referralSource: string;
  };
  scoring: {
    leadScore: number;
    revPotentialScore: number;
    switchabilityScore: number;
    uwConfidenceScore: number;
    engagementScore: number;
    scoreBreakdown: string;
    lastScoredAt: string;
    tier: string;
  };
  blueprint: {
    dealId: number;
    recommendedProgram: string;
    hardwarePackage: string;
    estMonthlyRevenue: string;
    underwritingPath: string;
    competitivePositioning: string;
    repBriefing: string;
    repOpener: string;
    likelyObjections: Array<{ objection: string; counter: string }>;
    blueprintGeneratedAt: string;
  } | null;
  docReadiness: {
    statementReceived: boolean;
    voidedCheckReceived: boolean;
    idReceived: boolean;
    appCompleted: boolean;
    score: number;
    max: number;
    percent: number;
    missing: string[];
  } | null;
  routing: {
    recommendations: Array<{ sequenceName: string; reason: string }>;
    complianceStatus: {
      allowed: boolean;
      reason: string;
      channelsAllowed: string[];
    };
    currentEnrollments: Array<{ sequenceName: string; status: string }>;
  };
  compliance: {
    doNotContact: boolean;
    consentSms: boolean;
    consentEmail: boolean;
    smsOptInAt: string | null;
    coolingUntil: string | null;
    contactAttempts: number;
    dncReason: string | null;
  };
  deal: {
    id: number;
    stage: string;
    pipeline: string;
  } | null;
}

function getTierColor(tier: string) {
  switch (tier?.toLowerCase()) {
    case "hot":
      return "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200";
    case "warm":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200";
    case "cold":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200";
    default:
      return "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200";
  }
}

const TIER_LABELS: Record<string, string> = { hot: "Hot", warm: "Warm", cold: "Cold", unqualified: "Not qualified" };
const CHANNEL_LABELS: Record<string, string> = { task: "Task", call_reminder: "Call reminder", email: "Email", sms: "Text message", call: "Call" };

function ScoreBar({ label, detail, score, max, testId }: { label: string; detail: string; score: number; max: number; testId: string }) {
  const pct = max > 0 ? Math.round((score / max) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm">{label} <span className="text-xs text-muted-foreground">{detail}</span></span>
        <span className="shrink-0 text-sm font-medium">{score} of {max}</span>
      </div>
      <Progress value={pct} className="h-2" aria-label={`${label}: ${score} of ${max}`} data-testid={testId} />
    </div>
  );
}

function Fact({ label, value, testId }: { label: string; value: string | null | undefined; testId: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm font-medium" data-testid={testId}>{value || NOT_RECORDED}</dd></div>;
}

export default function LeadIntelligence() {
  const { toast } = useToast();
  const [selected, setSelected] = useState<ContactChoice | null>(null);
  const contactId = selected?.id ?? null;
  const pause = useOutboundPauseObservation();

  const intelQuery = useQuery<LeadIntelligenceData>({
    queryKey: ["/api/lead-intelligence/full", contactId],
    enabled: !!contactId,
  });
  const intel = intelQuery.data;
  const refresh = (id: number | null) => queryClient.invalidateQueries({ queryKey: ["/api/lead-intelligence/full", id] });

  const scoreMutation = useMutation({
    mutationFn: async (id: number) => (await apiRequest("POST", `/api/lead-intelligence/score/${id}`)).json(),
    onSuccess: (_result, id) => { void refresh(id); toast({ title: "Score updated" }); },
    onError: (error) => toast({ title: "The score was not updated", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const blueprintMutation = useMutation({
    mutationFn: async ({ dealId }: { dealId: number; contactId: number | null }) => (await apiRequest("POST", `/api/lead-intelligence/blueprint/${dealId}`)).json(),
    onSuccess: (_result, input) => { void refresh(input.contactId); toast({ title: "Sales plan written" }); },
    onError: () => toast({ title: "The sales plan was not written", description: "The AI writing service did not answer. Ask an administrator to check that it is connected, then try again.", variant: "destructive" }),
  });

  const routeMutation = useMutation({
    mutationFn: async (id: number): Promise<{ sequenceNames?: string[]; reason?: string; complianceBlocked?: boolean }> => (await apiRequest("POST", `/api/lead-intelligence/route/${id}`)).json(),
    onSuccess: (result, id) => {
      void refresh(id);
      // The server answers 200 when it declines, so say what really happened.
      const added = result.sequenceNames ?? [];
      if (added.length > 0) toast({ title: "Added to a sequence", description: added.join(", ") });
      else toast({ title: "Not added to a sequence", description: result.complianceBlocked ? "This contact cannot be emailed right now. Check their email status and permissions." : "No active sequence fits this contact, or they are already in it.", variant: "destructive" });
    },
    onError: (error) => toast({ title: "Not added to a sequence", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const scored = !!intel?.scoring.lastScoredAt;
  const plan = intel?.blueprint?.blueprintGeneratedAt ? intel.blueprint : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">How strong is this lead?</CardTitle>
          <CardDescription>Pick a contact to see their score, missing documents, a sales plan and what is allowed.</CardDescription>
        </CardHeader>
        <CardContent data-testid="contact-selector">
          <AuthorizedContactPicker value={selected} onSelect={setSelected} testId="intelligence-contact" />
        </CardContent>
      </Card>

      {contactId && intelQuery.isLoading && (
        <div className="space-y-3" role="status" aria-label="Loading this contact" data-testid="loading-intelligence">
          <Skeleton className="h-40 w-full" /><Skeleton className="h-32 w-full" />
        </div>
      )}
      {contactId && intelQuery.isError && !intel && (
        <ReadProblem error={intelQuery.error} subject="This contact's details" onRetry={() => void intelQuery.refetch()} retrying={intelQuery.isFetching} />
      )}

      {contactId && intel && (
        <>
          <Card data-testid="card-score-overview">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Lead score</CardTitle>
              <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" onClick={() => scoreMutation.mutate(contactId)} disabled={scoreMutation.isPending} data-testid="button-rescore">
                {scoreMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden /> : <RefreshCw className="w-4 h-4 mr-2" aria-hidden />}
                {scored ? "Update score" : "Score this contact"}
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {scored ? <>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-4xl font-semibold" data-testid="text-lead-score">{knownCount(intel.scoring.leadScore)}</span>
                  <span className="text-sm text-muted-foreground">out of 100</span>
                  <Badge className={getTierColor(intel.scoring.tier)} data-testid="badge-tier">{TIER_LABELS[intel.scoring.tier] ?? plainLabel(intel.scoring.tier)}</Badge>
                </div>
                {intel.scoring.scoreBreakdown && <p className="max-w-prose text-sm" data-testid="text-score-breakdown">{intel.scoring.scoreBreakdown}</p>}
                <div className="grid gap-3 lg:grid-cols-2 lg:gap-x-8">
                  <ScoreBar label="Possible revenue" detail="card volume and industry" score={intel.scoring.revPotentialScore} max={30} testId="progress-revenue-potential" />
                  <ScoreBar label="Likely to switch" detail="current provider and contract" score={intel.scoring.switchabilityScore} max={25} testId="progress-switchability" />
                  <ScoreBar label="Likely to be approved" detail="risk and time in business" score={intel.scoring.uwConfidenceScore} max={25} testId="progress-underwriting-confidence" />
                  <ScoreBar label="Interest shown" detail="replies and activity" score={intel.scoring.engagementScore} max={20} testId="progress-engagement-intent" />
                </div>
                <p className="text-xs text-muted-foreground" data-testid="text-last-scored">Scored {formatBusinessDateTime(intel.scoring.lastScoredAt)}</p>
              </> : <p className="text-sm text-muted-foreground" data-testid="text-lead-score">This contact has not been scored yet.</p>}
            </CardContent>
          </Card>

          <Card data-testid="card-deal-blueprint">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Sales plan</CardTitle>
              {intel.deal && (
                <Button size="sm" variant="outline" className="min-h-11 md:min-h-9" onClick={() => blueprintMutation.mutate({ dealId: intel.deal!.id, contactId })} disabled={blueprintMutation.isPending} data-testid="button-generate-blueprint">
                  {blueprintMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden /> : <Sparkles className="w-4 h-4 mr-2" aria-hidden />}
                  {blueprintMutation.isPending ? "Writing the plan…" : plan ? "Write a new plan" : "Write a plan with AI"}
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {plan ? (
                <div className="space-y-4">
                  <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <Fact label="Program to offer" value={plan.recommendedProgram} testId="text-recommended-program" />
                    <Fact label="Equipment" value={plan.hardwarePackage} testId="text-hardware-package" />
                    <Fact label="Estimated monthly revenue" value={plan.estMonthlyRevenue} testId="text-est-revenue" />
                    <Fact label="Approval route" value={plan.underwritingPath} testId="text-uw-path" />
                  </dl>
                  {plan.competitivePositioning && <div className="max-w-prose" data-testid="text-competitive-positioning"><p className="mb-1 text-xs text-muted-foreground">Why switch to Liberty</p><p className="text-sm">{plan.competitivePositioning}</p></div>}
                  {plan.repBriefing && <div className="max-w-prose" data-testid="text-rep-briefing"><p className="mb-1 text-xs text-muted-foreground">Before you call</p><p className="text-sm">{plan.repBriefing}</p></div>}
                  {plan.repOpener && <div className="max-w-prose"><p className="mb-1 text-xs text-muted-foreground">Opening line</p><p className="text-sm" data-testid="text-rep-opener">{plan.repOpener}</p></div>}
                  {plan.likelyObjections && plan.likelyObjections.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs text-muted-foreground">Likely objections, and an answer for each</p>
                      <ul className="divide-y rounded-md border">
                        {plan.likelyObjections.map((obj, i) => (
                          <li key={i} className="p-3" data-testid={`objection-${i}`}>
                            <p className="text-sm font-medium">{obj.objection}</p>
                            <p className="mt-1 max-w-prose text-sm text-muted-foreground">{obj.counter}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground" data-testid="text-blueprint-generated">Written by AI {formatBusinessDateTime(plan.blueprintGeneratedAt)}. Check it before you use it.</p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="text-no-blueprint">
                  {intel.deal ? "No plan yet. AI can write one from this contact's details and their deal." : "This contact has no open deal. Create a deal first, then a plan can be written for it."}
                </p>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card data-testid="card-doc-readiness">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                <CardTitle className="text-base">Documents</CardTitle>
                {intel.docReadiness && <span className="text-sm text-muted-foreground" data-testid="badge-doc-score">{intel.docReadiness.score} of {intel.docReadiness.max} received</span>}
              </CardHeader>
              <CardContent>
                {intel.docReadiness ? (
                  <ul className="space-y-2">
                    {[
                      { id: "processing-statement", label: "Processing statement", received: intel.docReadiness.statementReceived },
                      { id: "merchant-application", label: "Merchant application", received: intel.docReadiness.appCompleted },
                      { id: "voided-check", label: "Voided check", received: intel.docReadiness.voidedCheckReceived },
                      { id: "owner-id", label: "Owner ID", received: intel.docReadiness.idReceived },
                    ].map((doc) => (
                      <li key={doc.id} className="flex items-center gap-2 text-sm" data-testid={`doc-${doc.id}`}>
                        {doc.received ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden /> : <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
                        <span>{doc.label}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{doc.received ? "Received" : "Missing"}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted-foreground" data-testid="text-no-doc-readiness">Documents are tracked on a deal, and this contact has no open deal.</p>}
              </CardContent>
            </Card>

            <Card data-testid="card-smart-routing">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Outreach</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <p className="flex items-center gap-2 text-sm" data-testid="text-compliance-allowed">
                    {intel.routing.complianceStatus.allowed && !intel.compliance.doNotContact
                      ? <><Shield className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden /> You may contact this person</>
                      : <><AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden /> {intel.routing.complianceStatus.reason || "Do not contact this person"}</>}
                  </p>
                  {intel.routing.complianceStatus.channelsAllowed.length > 0 && (
                    <p className="text-sm text-muted-foreground">Allowed: {intel.routing.complianceStatus.channelsAllowed.map((ch, i) => <span key={ch} data-testid={`badge-channel-${ch}`}>{i > 0 && ", "}{(CHANNEL_LABELS[ch] ?? plainLabel(ch)).toLowerCase()}</span>)}</p>
                  )}
                  {intel.compliance.doNotContact && (
                    <p className="flex items-center gap-2 text-sm text-destructive" data-testid="text-dnc"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> Do not contact{intel.compliance.dncReason ? `: ${plainLabel(intel.compliance.dncReason)}` : ""}</p>
                  )}
                  {intel.compliance.coolingUntil && <p className="text-xs text-muted-foreground" data-testid="text-cooling">Wait until {formatBusinessDate(intel.compliance.coolingUntil)} before the next contact</p>}
                </div>

                {intel.routing.currentEnrollments.length > 0 && (
                  <div>
                    <p className="mb-1 text-xs text-muted-foreground">Already in</p>
                    <ul className="space-y-1">
                      {intel.routing.currentEnrollments.map((e, i) => (
                        <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid={`enrollment-${i}`}><span>{e.sequenceName}</span><Badge variant="secondary" className="text-xs">{plainLabel(e.status)}</Badge></li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <p className="mb-1 text-xs text-muted-foreground">Sequences that fit</p>
                  {intel.routing.recommendations.length > 0 ? (
                    <ul className="space-y-2">
                      {intel.routing.recommendations.map((r, i) => (
                        <li key={i} data-testid={`recommendation-${i}`}><p className="text-sm font-medium">{r.sequenceName}</p><p className="text-xs text-muted-foreground">{r.reason}</p></li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-muted-foreground">No active sequence fits this contact yet.</p>}
                </div>

                <div className="space-y-1">
                  <Button size="sm" variant="outline" className="min-h-11 md:min-h-9" onClick={() => routeMutation.mutate(contactId)} disabled={pause.blocked || routeMutation.isPending} aria-describedby="route-blocked" data-testid="button-route-sequence">
                    {routeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden /> : <Route className="w-4 h-4 mr-2" aria-hidden />}
                    Add to the best sequence
                  </Button>
                  {pause.blocked && <p id="route-blocked" className="text-xs text-muted-foreground" role="status" data-testid="text-route-blocked">Not available while outreach is paused. {pause.reason}</p>}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
