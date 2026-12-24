import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Copy, ExternalLink, Mail, MoreHorizontal, RefreshCw } from "lucide-react";
import { formatAge, formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { dealNextStep, dealOwnerSummary, dealVolume } from "@shared/deal-summary";
import type { Agent, Deal } from "@shared/schema";
import BoardingPanel from "@/components/BoardingPanel";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useStaffNames } from "@/hooks/use-staff-names";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest, getCsrfToken } from "@/lib/queryClient";
import { DealAgentAssignment } from "./DealAgentAssignment";
import { Chip, EmptyPanel, FactItem, Facts, sectionButton, words, type Tone } from "./shared";

/** Copies a link for the rep to send. Where the browser blocks copying, the link itself is shown so it is not lost. */
async function copyLink(url: string, toast: ReturnType<typeof useToast>["toast"], title: string) {
  try { await navigator.clipboard.writeText(url); toast({ title, description: "Paste it into an email or text to the merchant." }); }
  catch { toast({ title: "Copy this link", description: url }); }
}
const stageTone = (stage: string | null | undefined): Tone => stage === "Closed Won" ? "good" : stage === "Closed Lost" ? "bad" : "plain";
const subheading = "text-sm font-semibold";

interface CoBrandedProposal {
  id: number;
  merchantName: string;
  token: string;
  status: string;
  viewCount: number;
  deliveredAt: string | null;
  acceptedAt: string | null;
  viewerUrl: string;
}

interface DealWithPartner extends Deal {
  partnerOrgId: number | null;
}

interface DealsTabProps {
  deals: DealWithPartner[];
  contactId: number;
  /** Why this contact cannot be emailed, or null when they can. */
  emailStop?: string | null;
  isManagerOrAdmin: boolean;
  agentsList: Agent[] | undefined;
  setLocation: (path: string) => void;
  /** Deal requested by the entering link (e.g. the MID Registry). Honoured only if it is one of this contact's visible deals. */
  requestedDealId?: number | null;
}

interface AnalysisProposal {
  id: number;
  status: string;
  effectiveRate: string | null;
  savingsEstimate: string | null;
  notes: string | null;
  updatedAt: string | null;
}

interface AnalysisData {
  analysisStatus: string;
  proposal: AnalysisProposal | null;
  hasStatementDoc?: boolean;
}

function StatementAnalysisSection({ dealId, analysisStatus }: { dealId: number; analysisStatus: string | null }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reanalyzeCooledDown, setReanalyzeCooledDown] = React.useState(false);

  const { data, isError, refetch } = useQuery<AnalysisData>({
    queryKey: ["/api/deals", dealId, "analysis"],
    queryFn: async () => {
      const res = await fetch(`/api/deals/${dealId}/analysis`);
      if (!res.ok) throw new Error("Deal analysis unavailable");
      return res.json();
    },
    enabled: !!dealId,
    refetchInterval: analysisStatus === "pending" || analysisStatus === "processing" ? 8000 : false,
  });

  const hasStatementDoc = data?.hasStatementDoc ?? false;

  const reanalyzeMutation = useMutation({
    mutationFn: async () => {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/deals/${dealId}/reanalyze-statement`, {
        method: "POST",
        credentials: "include",
        headers: { ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? "The statement was not sent for another check.");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Checking the statement again", description: "New results appear here when they are ready." });
      setReanalyzeCooledDown(true);
      // Refresh analysis status after queuing
      queryClient.invalidateQueries({ queryKey: ["/api/deals", dealId, "analysis"] });
      // Re-enable button after 5 minutes
      setTimeout(() => setReanalyzeCooledDown(false), 5 * 60 * 1000);
    },
    onError: (err: Error) => {
      toast({ title: "Statement not checked again", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const proposal = data?.proposal;
  const currentStatus = data?.analysisStatus ?? analysisStatus ?? "none";

  if (isError) return <div role="alert" className="flex flex-wrap items-center gap-3 border-t pt-4 text-sm"><p>The statement review for this deal could not be loaded.</p><Button size="sm" variant="outline" className={sectionButton} onClick={() => void refetch()}>Try again</Button></div>;
  if (currentStatus === "none" && !proposal && !hasStatementDoc) return null;

  const working = currentStatus === "pending" || currentStatus === "processing";
  const failed = currentStatus === "failed" || proposal?.status === "failed";
  const analyzed = proposal?.status === "analyzed";
  const [status, tone]: [string, Tone] = working ? ["Being read", "warn"] : failed ? ["Could not be read", "bad"] : analyzed ? ["Ready", "good"] : ["Not started", "plain"];

  let extraction: { processorName?: string; monthlyVolume?: number; totalFees?: number; topCostDrivers?: string[] } | null = null;
  let plainReason: string | null = null;
  if (proposal?.notes) {
    try { extraction = JSON.parse(proposal.notes)?.extraction ?? null; } catch { plainReason = proposal.notes.slice(0, 200); }
  }
  const drivers = Array.isArray(extraction?.topCostDrivers) ? extraction.topCostDrivers : [];

  return (
    <div className="space-y-3 border-t pt-4" data-testid={`section-statement-analysis-${dealId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2"><h4 className={subheading}>Statement review</h4><Chip tone={tone} testId={`badge-analysis-status-${dealId}`}>{status}</Chip></div>
        {hasStatementDoc && <Button size="sm" variant="outline" className={sectionButton} disabled={working || reanalyzeMutation.isPending || reanalyzeCooledDown} onClick={() => reanalyzeMutation.mutate()} data-testid={`button-reanalyze-statement-${dealId}`}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />{reanalyzeMutation.isPending ? "Starting…" : "Read it again"}</Button>}
      </div>
      {working && <p className="text-sm text-muted-foreground">The statement is being read. The numbers appear here when it is done.</p>}
      {analyzed && proposal && <>
        <Facts>
          {proposal.effectiveRate && <FactItem label="Rate they pay now" testId={`text-effective-rate-${dealId}`}>{proposal.effectiveRate}</FactItem>}
          {proposal.savingsEstimate && <FactItem label="Possible savings" testId={`text-savings-estimate-${dealId}`}>{proposal.savingsEstimate}</FactItem>}
          {extraction?.processorName && extraction.processorName !== "Unknown" && <FactItem label="Current provider">{extraction.processorName}</FactItem>}
          {!!extraction?.monthlyVolume && extraction.monthlyVolume > 0 && <FactItem label="Volume on the statement">{formatMoney(extraction.monthlyVolume)}</FactItem>}
          {!!extraction?.totalFees && extraction.totalFees > 0 && <FactItem label="Fees on the statement">{formatMoney(extraction.totalFees)}</FactItem>}
        </Facts>
        {drivers.length > 0 && <div className="text-sm"><p className="text-muted-foreground">Biggest costs</p><ul className="list-disc space-y-1 pl-5">{drivers.map((driver, index) => <li key={index}>{driver}</li>)}</ul></div>}
        <p className="text-sm text-muted-foreground">These are estimates for you. Check them against the statement before you share them.</p>
      </>}
      {failed && <p className="text-sm text-muted-foreground">The statement could not be read automatically. Open the file and work out the numbers yourself.{plainReason ? ` What went wrong: ${plainReason}` : ""}</p>}
    </div>
  );
}

function CoBrandedProposalsSection({ dealId, emailStop }: { dealId: number; emailStop: string | null }) {
  const { toast } = useToast();
  const [sending, setSending] = React.useState<CoBrandedProposal | null>(null);
  const { data: proposals, isLoading, isError, refetch } = useQuery<CoBrandedProposal[]>({
    queryKey: ["/api/deals", dealId, "co-branded-proposals"],
    queryFn: async () => {
      const res = await fetch(`/api/deals/${dealId}/co-branded-proposals`);
      if (!res.ok) throw new Error("Co-branded proposals unavailable");
      return res.json();
    }
  });
  const send = useMutation({
    mutationFn: async (id: number) => { await apiRequest("POST", `/api/co-branded-proposals/${id}/send`, {}); },
    onSuccess: () => { toast({ title: "Proposal emailed" }); void refetch(); },
    onError: (error: Error) => toast({ title: "Proposal not emailed", description: humanErrorMessage(error), variant: "destructive" }),
  });

  if (isError) return <div role="alert" className="flex flex-wrap items-center gap-3 border-t pt-4 text-sm"><p>Partner proposals for this deal could not be loaded.</p><Button size="sm" variant="outline" className={sectionButton} onClick={() => void refetch()}>Try again</Button></div>;
  if (isLoading) return <p role="status" className="border-t pt-4 text-sm text-muted-foreground">Loading partner proposals…</p>;
  if (!proposals?.length) return null;

  return (
    <div className="space-y-1 border-t pt-4">
      <h4 className={subheading}>Partner proposals</h4>
      {emailStop && <p className="text-sm text-muted-foreground">These cannot be emailed. {emailStop}.</p>}
      <ul className="divide-y text-sm">
        {proposals.map(p => {
          const [label, tone]: [string, Tone] = p.acceptedAt ? ["Accepted", "good"] : p.viewCount > 0 ? [`Viewed ${plural(p.viewCount, "time")}`, "plain"] : p.deliveredAt ? ["Sent, not opened", "plain"] : ["Not sent", "plain"];
          return <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="break-words font-medium">{p.merchantName}</span><Chip tone={tone}>{label}</Chip></div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className={sectionButton} disabled={send.isPending || !!emailStop} title={emailStop ?? undefined} onClick={() => setSending(p)} data-testid={`button-send-ghl-deal-proposal-${p.id}`}><Mail className="h-4 w-4" aria-hidden="true" />Email</Button>
              <Button size="sm" variant="outline" className={sectionButton} onClick={() => void copyLink(p.viewerUrl, toast, "Proposal link copied")}><Copy className="h-4 w-4" aria-hidden="true" />Copy link</Button>
              <Button asChild size="sm" variant="outline" className={sectionButton}><a href={p.viewerUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden="true" />Open</a></Button>
            </div>
          </li>;
        })}
      </ul>
      <AlertDialog open={!!sending} onOpenChange={open => { if (!open) setSending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Email this proposal?</AlertDialogTitle><AlertDialogDescription>The proposal for {sending?.merchantName} goes to the email address saved on it.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className="min-h-11 lg:min-h-9">Cancel</AlertDialogCancel><AlertDialogAction className="min-h-11 lg:min-h-9" onClick={() => { if (sending) send.mutate(sending.id); }}>Email proposal</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function DealsTab({ deals, contactId, emailStop = null, isManagerOrAdmin, agentsList, requestedDealId = null }: DealsTabProps) {
  const queryClient = useQueryClient();
  // A requested deal that is not one of this contact's authorized, loaded deals is ignored (never fetched or revealed).
  const selectedDealId = requestedDealId != null && deals.some((d) => d.id === requestedDealId) ? requestedDealId : null;
  const selectedRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (selectedDealId == null) return;
    selectedRef.current?.scrollIntoView({ block: "center" });
  }, [selectedDealId]);
  const { toast } = useToast();
  const nameOf = useStaffNames();
  const [emailing, setEmailing] = React.useState<DealWithPartner | null>(null);

  const shareLinkMutation = useMutation({
    mutationFn: async (dealId: number) => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/generate-share-link`);
      return res.json();
    },
    onSuccess: (data: { shareUrl: string }) => copyLink(data.shareUrl, toast, "Savings link copied"),
    onError: (err: Error) => {
      toast({ title: "Link not created", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const emailShareLinkMutation = useMutation({
    mutationFn: async (dealId: number) => {
      const res = await apiRequest("POST", `/api/deals/${dealId}/email-share-link`);
      return res.json();
    },
    onSuccess: (data: { email: string }) => {
      toast({ title: "Savings link emailed", description: `Sent to ${data.email}.` });
    },
    onError: (err: Error) => {
      toast({ title: "Savings link not emailed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const appLinkMutation = useMutation({
    mutationFn: async ({ dealId }: { dealId: number }) => {
      const res = await apiRequest("POST", "/api/merchant-applications/prefill-token", {
        contactId,
        dealId,
      });
      return res.json() as Promise<{ token: string; url: string }>;
    },
    onSuccess: (data: { token: string; url: string }) => copyLink(data.url, toast, "Application link copied"),
    onError: (err: Error) => {
      toast({ title: "Link not created", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  if (deals.length === 0) return <EmptyPanel title="No deals yet">To start one, choose Create deal under More actions at the top of the page.</EmptyPanel>;

  return (
    <div className="space-y-4">
      {requestedDealId != null && selectedDealId == null && (
        <p role="status" className="text-sm" data-testid="text-requested-deal-unavailable">
          The deal you opened is not on this contact, or you do not have access to it.
        </p>
      )}
      {deals.map(deal => {
        const next = dealNextStep(deal), volume = dealVolume(deal), closed = next.state === "closed", archived = !!deal.archivedAt;
        // An application link belongs to an open sales deal: onboarding deals and closed deals already have theirs.
        const canApply = deal.pipeline !== "onboarding" && !closed;
        const sharing = (shareLinkMutation.isPending && shareLinkMutation.variables === deal.id) || (emailShareLinkMutation.isPending && emailShareLinkMutation.variables === deal.id);
        const named = nameOf(deal.owner);
        return (
          <section
            key={deal.id}
            id={`deal-${deal.id}`}
            ref={deal.id === selectedDealId ? selectedRef : undefined}
            className={`space-y-4 rounded-lg border bg-card p-4${deal.id === selectedDealId ? " scroll-mt-24 ring-2 ring-primary" : ""}`}
            aria-current={deal.id === selectedDealId ? "true" : undefined}
            aria-label={deal.name || `${words(deal.pipeline) ?? "Sales"} deal`}
            data-selected={deal.id === selectedDealId ? "true" : undefined}
            data-testid={`card-deal-${deal.id}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="min-w-0 flex-1 basis-60 space-y-1">
                <h3 className="text-base font-semibold"><Link href={`/dashboard/pipeline?id=${deal.id}`} className="break-words underline-offset-4 hover:underline">{deal.name || `${words(deal.pipeline) ?? "Sales"} deal`}</Link></h3>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Chip tone={stageTone(deal.stage)} testId={`badge-deal-stage-${deal.id}`}>{deal.stage ?? "No stage"}</Chip>
                  <span data-testid={`text-deal-pipeline-${deal.id}`}>{words(deal.pipeline) ?? "Sales"}</span>
                  <span data-testid={`text-deal-date-${deal.id}`}>Added {formatBusinessDate(deal.createdAt)}</span>
                  {archived && <Chip>Archived</Chip>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline" className={sectionButton}><Link href={`/dashboard/pipeline?id=${deal.id}`} data-testid={`link-open-deal-${deal.id}`}>Open deal</Link></Button>
                {(canApply || !!deal.savingsProposal) && <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="sm" variant="outline" className={sectionButton} disabled={sharing || appLinkMutation.isPending} data-testid={`button-share-deal-contact-${deal.id}`}><MoreHorizontal className="h-4 w-4" aria-hidden="true" />Share</Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {canApply && <DropdownMenuItem className="min-h-11" onSelect={() => appLinkMutation.mutate({ dealId: deal.id })} data-testid={`menu-app-link-deal-${deal.id}`}><Copy className="h-4 w-4" aria-hidden="true" />Copy application link</DropdownMenuItem>}
                    {!!deal.savingsProposal && <>
                      <DropdownMenuItem className="min-h-11" onSelect={() => shareLinkMutation.mutate(deal.id)} data-testid={`menu-copy-link-contact-${deal.id}`}><Copy className="h-4 w-4" aria-hidden="true" />Copy savings link</DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" disabled={!!emailStop} onSelect={() => { window.setTimeout(() => setEmailing(deal), 0); }} data-testid={`menu-email-merchant-contact-${deal.id}`}><Mail className="h-4 w-4" aria-hidden="true" />{emailStop ? `Cannot email: ${emailStop.toLowerCase()}` : "Email savings link"}</DropdownMenuItem>
                    </>}
                  </DropdownMenuContent>
                </DropdownMenu>}
              </div>
            </div>

            <Facts>
              {!closed && <FactItem label="Next step" testId={`text-deal-next-${deal.id}`}>{next.step}{next.due && <span title={next.dueAt ?? undefined} className={`block font-normal ${next.state === "overdue" ? "text-destructive" : "text-muted-foreground"}`}>{next.due}</span>}</FactItem>}
              <FactItem label={volume.label}>{volume.text}</FactItem>
              <FactItem label="Owner">{/^(Former owner|Name unavailable|Loading…)$/.test(named) ? dealOwnerSummary(deal).name : named}</FactItem>
              {deal.offerPath && deal.offerPath !== "Not Sure" && <FactItem label="Offer" testId={`text-deal-offer-${deal.id}`}>{deal.offerPath}</FactItem>}
              {deal.mid && <FactItem label="Merchant ID (MID)" testId={`badge-deal-mid-${deal.id}`}>{deal.mid}</FactItem>}
              {deal.shareToken && <FactItem label="Savings link" testId={`text-share-views-${deal.id}`}>{(deal.shareViewCount ?? 0) > 0 ? `Viewed ${plural(deal.shareViewCount ?? 0, "time")}${deal.shareLastViewedAt ? `, last ${formatAge(deal.shareLastViewedAt).toLowerCase()} ago` : ""}` : "Not opened yet"}</FactItem>}
            </Facts>

            {isManagerOrAdmin && agentsList && <DealAgentAssignment dealId={deal.id} agents={agentsList} />}
            <BoardingPanel
              dealId={deal.id}
              dealStage={deal.stage || ""}
              dealPipeline={deal.pipeline || ""}
              onStatusChange={() => queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] })}
            />
            {deal.partnerOrgId && <CoBrandedProposalsSection emailStop={emailStop} dealId={deal.id} />}
            <StatementAnalysisSection dealId={deal.id} analysisStatus={(deal as any).analysisStatus ?? null} />
          </section>
        );
      })}
      <AlertDialog open={!!emailing} onOpenChange={open => { if (!open) setEmailing(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Email the savings link?</AlertDialogTitle><AlertDialogDescription>The merchant gets an email with a link to their savings results.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className="min-h-11 lg:min-h-9">Cancel</AlertDialogCancel><AlertDialogAction className="min-h-11 lg:min-h-9" onClick={() => { if (emailing) emailShareLinkMutation.mutate(emailing.id); }}>Email link</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
