import { mayDiscard } from "@/lib/discard-changes";
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { formatBusinessDateTime } from "@shared/business-time";
import { formatMoney, plural } from "@shared/crm-format";
import { withWorkReturn } from "@shared/task-evidence";
import { useAuth } from "@/hooks/use-auth";
import { useCrmActorIdentity, useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { workReturnFromSearch } from "@/lib/crm-destination-state";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { documentIdFromSearch, websiteRequestHref } from "@/lib/statement-request-paths";
import { STATEMENT_STATUS_LABELS, statementSummaryFields } from "@/lib/statement-summary";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { ReviewCompanyLinks } from "@/components/crm/ReviewCompanyLinks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Review {
  id: number; documentId: number | null; contactId: number | null; dealId: number | null;
  status: string; analystName: string | null; aiSummary: unknown; analystNotes: string | null;
  savingsEstimateOverride: string | null; followUpDraft: string | null; version: number; createdAt: string;
  contactName?: string; companyName?: string; documentName?: string; monthlyVolume?: string | null; effectiveRate?: string | null;
}
type RequestLink = { linked: boolean; shortRef?: string; reason?: string };

// The server accepts one step at a time, in this order.
const STEPS = ["received", "in_review", "ai_analyzed", "reviewed", "complete"];
const STEP_ACTION: Record<string, string> = { in_review: "Start review", ai_analyzed: "Mark as analyzed", reviewed: "Mark as reviewed", complete: "Mark as complete" };
const link = "inline-flex min-h-11 items-center underline underline-offset-2";
const who = (r: Review) => r.companyName || r.contactName || "Merchant not recorded";
const rate = (value: string) => /%/.test(value) ? value : `${value}%`;
const fileName = (r: Review) => r.documentName || (r.documentId ? "File name not available" : "No file attached");

export function StatementReviewPanel() {
  const { toast } = useToast();
  const { user } = useAuth();
  const actor = useCrmActorIdentity();
  const canOpenRequests = user?.role === "admin" || user?.role === "manager";
  const search = useSearch();
  // A link that names a file opens the review of exactly that file, never the nearest one.
  const requestedDocument = documentIdFromSearch(search), workReturn = workReturnFromSearch(search);
  const [selected, setSelected] = useState<Review | null>(null);
  const [notes, setNotes] = useState(""), [savings, setSavings] = useState(""), [draft, setDraft] = useState("");
  const [appliedDocument, setAppliedDocument] = useState<number | null>(null);

  function select(review: Review | null) {
    setSelected(review); setNotes(review?.analystNotes ?? ""); setSavings(review?.savingsEstimateOverride ?? ""); setDraft(review?.followUpDraft ?? "");
  }
  useEffect(() => select(null), [actor]);

  const typed = !!selected && (notes !== (selected.analystNotes ?? "") || savings !== (selected.savingsEstimateOverride ?? "") || draft !== (selected.followUpDraft ?? ""));

  const list = useCrmQuery<Review[]>({
    queryKey: ["/api/statement-reviews"],
    queryFn: async ({ signal }) => {
      const rows = await (await apiRequest("GET", "/api/statement-reviews", undefined, undefined, signal)).json();
      if (!Array.isArray(rows) || rows.some(row => !Number.isInteger(row?.id) || !Number.isInteger(row?.version))) throw new Error("Unreadable statement reviews");
      return rows;
    },
    refetchInterval: 60_000,
  });
  const reviews = list.data ?? [], ready = !list.isLoading && !list.isError;
  const requested = requestedDocument !== null ? reviews.find(r => r.documentId === requestedDocument) ?? null : null;
  useEffect(() => {
    if (requestedDocument === null || !ready || appliedDocument === requestedDocument) return;
    if (requested) select(requested);
    setAppliedDocument(requestedDocument);
  }, [requestedDocument, requested, ready, appliedDocument]);

  const requestQuery = (path: string) => async ({ signal }: { signal: AbortSignal }) => (await apiRequest("GET", path, undefined, undefined, signal)).json() as Promise<RequestLink>;
  const reviewRequest = useCrmQuery<RequestLink>({ queryKey: ["/api/statement-reviews", "request-link", selected?.id ?? null], enabled: canOpenRequests && !!selected, staleTime: 0, gcTime: 0, retry: false, queryFn: requestQuery(`/api/statement-reviews/${selected?.id}/request`) });
  const fileWithoutReview = requestedDocument !== null && ready && !requested;
  const fileRequest = useCrmQuery<RequestLink>({ queryKey: ["/api/statement-documents", "request-link", requestedDocument, actor], enabled: canOpenRequests && fileWithoutReview, staleTime: 0, gcTime: 0, retry: false, queryFn: requestQuery(`/api/statement-documents/${requestedDocument}/request`) });

  const current = ready && !!selected && reviews.some(r => r.id === selected.id && r.version === selected.version);
  const update = useMutation({
    mutationFn: async (changes: Record<string, unknown>) => {
      if (!selected || !current) throw new Error("This review has changed. Choose it from the list again.");
      return (await apiRequest("PATCH", `/api/statement-reviews/${selected.id}`, { ...changes, version: selected.version })).json() as Promise<Review>;
    },
    onSuccess: updated => {
      setSelected(before => before ? { ...before, ...updated } : updated);
      queryClient.setQueryData<Review[]>(["/api/statement-reviews"], rows => rows?.map(r => r.id === updated.id ? { ...r, ...updated } : r));
      void queryClient.invalidateQueries({ queryKey: ["/api/statement-reviews"] });
      toast({ title: "Review saved" });
    },
    onError: error => toast({ title: "Review not saved", description: plainError(error), variant: "destructive" }),
  });
  const writeDraft = useMutation({
    mutationFn: async () => {
      if (!selected || !current) throw new Error("This review has changed. Choose it from the list again.");
      return (await apiRequest("POST", `/api/statement-reviews/${selected.id}/follow-up-draft`)).json() as Promise<{ draft: string; review: Review }>;
    },
    onSuccess: ({ draft: text, review }) => {
      setDraft(text); setSelected(before => before ? { ...before, ...review } : review);
      void queryClient.invalidateQueries({ queryKey: ["/api/statement-reviews"] });
      toast({ title: "Draft written" });
    },
    onError: error => toast({ title: "Draft not written", description: plainError(error), variant: "destructive" }),
  });

  const step = selected ? STEPS.indexOf(selected.status) : -1, next = step >= 0 ? STEPS[step + 1] : undefined;
  const badSavings = savings.trim() !== "" && !/^\d+(\.\d{1,2})?$/.test(savings.trim());
  const busy = update.isPending || writeDraft.isPending || (!!selected && !current);

  const requestText = (query: { isLoading: boolean; isError: boolean; data?: RequestLink; refetch: () => unknown }, testId: string) =>
    query.isLoading ? <span className="text-muted-foreground">Looking for the website request…</span>
      : query.isError ? <span>The website request could not be looked up. <button type="button" className="min-h-11 underline" onClick={() => void query.refetch()}>Try again</button></span>
      : query.data?.linked && query.data.shortRef ? <Link href={withWorkReturn(websiteRequestHref(query.data.shortRef), workReturn)} className={link} data-testid={testId}>Open website request {query.data.shortRef}</Link>
      : <span className="text-muted-foreground" data-testid={`${testId}-none`}>{query.data?.reason === "ambiguous" ? "More than one website request uses this file." : "This file did not come from a website request."}</span>;

  return (
    <section className="space-y-4" aria-label="Statement reviews">
      {workReturn && <p className="text-sm" data-testid="statement-work-return"><Link href={workReturn} className={link}>Back to Work</Link></p>}
      {fileWithoutReview && <div role="status" className="rounded-lg border bg-card p-4 text-sm" data-testid="statement-document-not-found">
        <p>This file has no review yet.</p>
        {canOpenRequests ? <p>{requestText(fileRequest, "link-document-website-request")}</p> : <p data-testid="statement-document-request-role">Ask a manager to open the website request for this file.</p>}
      </div>}

      {list.isError ? <CrmDataState state={/^403:/.test(list.error?.message ?? "") ? "denied" : "unavailable"} message="Statement reviews could not be loaded." onRetry={() => void list.refetch()} />
        : list.isLoading ? <CrmDataState state="loading" message="Loading statement reviews…" />
        : reviews.length === 0 ? (
          <div className="rounded-lg border bg-card p-4 text-sm" data-testid="statement-reviews-empty">
            <p className="font-medium">No statement reviews yet</p>
            <p className="mt-1 text-muted-foreground">Statements sent through the website arrive as website requests. A review starts from there.</p>
            {canOpenRequests ? <Link href={websiteRequestHref(null)} className={link} data-testid="link-statements-website-requests">Open website requests</Link> : <p className="mt-2" data-testid="text-statements-website-requests-role">Ask a manager to check website requests.</p>}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
            <ul className="min-w-0 divide-y rounded-lg border bg-card lg:max-h-[36rem] lg:overflow-y-auto" aria-label={plural(reviews.length, "review")} data-testid="card-statement-reviews-list">
              {reviews.map(r => (
                <li key={r.id}><button type="button" data-testid={`review-row-${r.id}`} aria-pressed={selected?.id === r.id} onClick={() => { if (!mayDiscard(typed)) return; select(r); if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => document.getElementById("statement-review-detail")?.scrollIntoView?.({ block: "start" })); }} className={`w-full px-4 py-3 text-left text-sm hover:bg-muted/50 ${selected?.id === r.id ? "bg-muted" : ""}`}>
                  <span className="flex items-start justify-between gap-2"><span className="min-w-0 truncate font-medium" title={who(r)}>{who(r)}</span><Badge variant={r.status === "complete" ? "secondary" : "outline"} className="shrink-0">{STATEMENT_STATUS_LABELS[r.status] ?? "Unknown status"}</Badge></span>
                  <span className="block">{r.monthlyVolume ? `${formatMoney(r.monthlyVolume)} a month` : "Volume not recorded"}, {r.effectiveRate ? `rate ${rate(r.effectiveRate)}` : "rate not recorded"}</span>
                  <span className="block truncate text-xs text-muted-foreground" title={fileName(r)}>{fileName(r)}</span>
                  <span className="block text-xs text-muted-foreground">Review {r.id}, {formatBusinessDateTime(r.createdAt)}{r.analystName ? `, ${r.analystName}` : ""}</span>
                </button></li>))}
            </ul>

            {!selected ? <p className="hidden rounded-lg border bg-card p-4 text-sm text-muted-foreground lg:block">Choose a review to see its details.</p> : (
              <div id="statement-review-detail" className="min-w-0 scroll-mt-32 divide-y rounded-lg border bg-card">
                <div className="space-y-3 p-4" data-testid="card-review-pipeline">
                  <div>
                    <h3 className="text-lg font-semibold">{who(selected)}</h3>
                    <p className="break-words text-sm">{fileName(selected)}</p>
                    <p className="text-sm text-muted-foreground">Review {selected.id}{selected.contactName && selected.companyName ? `, ${selected.contactName}` : ""}{selected.analystName ? `, reviewed by ${selected.analystName}` : ""}</p>
                  </div>
                  {!current && <p role="status" className="text-sm">{list.isFetching ? "Refreshing this review…" : "This review changed since you opened it. Choose it from the list again before saving."}</p>}
                  {canOpenRequests && current && selected.dealId && selected.contactId && <ReviewCompanyLinks dealId={selected.dealId} contactId={selected.contactId} />}
                  {canOpenRequests && <p className="text-sm" data-testid="statement-request-link-state">{requestText(reviewRequest, "link-review-website-request")}</p>}
                  <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Review steps">{STEPS.map((key, i) => <li key={key} aria-current={i === step ? "step" : undefined} className={i === step ? "font-semibold" : i < step ? "" : "text-muted-foreground"}>{i + 1}. {STATEMENT_STATUS_LABELS[key]}{i < step ? " (done)" : ""}</li>)}</ol>
                  {next && <Button className="min-h-11" disabled={busy} onClick={() => update.mutate({ status: next })} data-testid="button-advance-status">{update.isPending ? "Saving…" : STEP_ACTION[next]}</Button>}
                </div>

                {!!selected.aiSummary && <div className="p-4" data-testid="card-ai-summary">
                  <h4 className="mb-2 font-semibold">What the statement shows</h4>
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">{statementSummaryFields(selected.aiSummary).map(([label, value]) => <div key={label} className={`min-w-0 break-words ${value.length > 60 ? "sm:col-span-2" : ""}`}><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd></div>)}</dl>
                  <p className="mt-2 text-xs text-muted-foreground">Read by AI from the file. Check the figures against the statement.</p>
                </div>}

                <div className="space-y-3 p-4" data-testid="card-analyst-notes">
                  <h4 className="font-semibold">Analyst notes</h4>
                  <div className="space-y-1"><Label htmlFor="review-notes">Notes</Label><Textarea id="review-notes" rows={3} className="text-base md:text-sm" value={notes} onChange={e => setNotes(e.target.value)} data-testid="textarea-analyst-notes" /></div>
                  <div className="max-w-xs space-y-1"><Label htmlFor="review-savings">Yearly savings, in US dollars</Label>
                    <Input id="review-savings" className="min-h-11 text-base md:text-sm" inputMode="decimal" placeholder="4200.00" value={savings} disabled={!selected.aiSummary || !selected.documentId} aria-describedby="review-savings-note" onChange={e => setSavings(e.target.value)} data-testid="input-savings-override" />
                    <p id="review-savings-note" className={`text-xs ${badSavings ? "text-destructive" : "text-muted-foreground"}`}>{badSavings ? "Use numbers only, such as 4200.00." : !selected.aiSummary || !selected.documentId ? "You can enter savings once the statement has been analyzed." : selected.savingsEstimateOverride ? `Saved: ${formatMoney(selected.savingsEstimateOverride)} a year.` : "Replaces the estimate read from the statement."}</p></div>
                  <Button variant="outline" className="min-h-11" disabled={busy || badSavings} onClick={() => update.mutate({ analystNotes: notes, ...(savings.trim() ? { savingsEstimateOverride: savings.trim() } : {}) })} data-testid="button-save-analyst-notes">{update.isPending ? "Saving…" : "Save notes"}</Button>
                </div>

                <div className="space-y-3 p-4" data-testid="card-follow-up-draft">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">Follow-up draft</h4><Button variant="outline" className="min-h-11" disabled={busy} onClick={() => writeDraft.mutate()} data-testid="button-generate-follow-up">{writeDraft.isPending ? "Writing…" : draft ? "Write again" : "Write a draft"}</Button></div>
                  {draft && <>
                    <Textarea rows={8} aria-label="Follow-up draft" className="text-base md:text-sm" value={draft} onChange={e => setDraft(e.target.value)} data-testid="textarea-follow-up-draft" />
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => update.mutate({ followUpDraft: draft })} data-testid="button-save-follow-up-draft">Save draft</Button>
                      <Button variant="outline" className="min-h-11" data-testid="button-copy-follow-up" onClick={async () => { try { await navigator.clipboard.writeText(draft); toast({ title: "Copied" }); } catch { toast({ title: "Not copied", description: "Select the text and copy it yourself.", variant: "destructive" }); } }}>Copy</Button>
                    </div></>}
                  <p className="text-xs text-muted-foreground">Nothing is sent from here.</p>
                </div>
              </div>)}
          </div>
        )}
    </section>
  );
}
