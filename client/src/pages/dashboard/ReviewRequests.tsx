import { Link } from "wouter";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, Star } from "lucide-react";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { REVIEW_PLATFORMS, type ReviewRequest } from "@shared/schema";
import { PageTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { DealPicker, useDealNames } from "@/components/crm/DealPicker";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { directorySelectClass } from "@/components/crm/DirectoryTableTools";
import { StaffTable } from "@/components/crm/StaffTable";
import { RecordPicker } from "@/components/communications/RecordPicker";
import { MailTag } from "@/components/communications/MailParts";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { cn } from "@/lib/utils";

type RequestRow = ReviewRequest & { contactName?: string | null };
const statuses: Record<string, { label: string; tone: "quiet" | "good" }> = {
  pending: { label: "Not asked yet", tone: "quiet" }, sent: { label: "Waiting for a reply", tone: "quiet" }, responded: { label: "Answered", tone: "good" },
};
const channels: Record<string, string> = { email: "Email", sms: "Text message" };
const emptyForm = { dealId: null as number | null, contactId: null as number | null, channel: "email", platform: "Google" };

function StarRating({ rating }: { rating: number }) {
  return <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map(star => <Star key={star} aria-hidden="true" className={cn("size-4", star <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground/40")} />)}
  </span>;
}

/** What the merchant said. The rating and words are optional: some only confirm that they left a review. */
function AnswerDialog({ request, saving, problem, onSave, onClose }: { request: RequestRow; saving: boolean; problem: string; onSave: (answer: { rating: number | null; reviewText: string | null }) => void; onClose: () => void }) {
  const [rating, setRating] = useState(request.rating ? String(request.rating) : ""), [text, setText] = useState(request.reviewText ?? "");
  const typed = rating !== (request.rating ? String(request.rating) : "") || text.trim() !== (request.reviewText ?? "");
  const [discarding, setDiscarding] = useState(false), leave = () => { if (typed) setDiscarding(true); else onClose(); };
  return <Dialog open onOpenChange={next => { if (!next && !saving) leave(); }}>
    <DialogContent aria-busy={saving} data-testid="dialog-record-answer">
      <DialogHeader><DialogTitle>Record the answer</DialogTitle><DialogDescription>Marks this request as answered. Nothing is sent or published.</DialogDescription></DialogHeader>
      <form id="record-answer-form" className="space-y-4" onSubmit={event => { event.preventDefault(); onSave({ rating: rating ? Number(rating) : null, reviewText: text.trim() || null }); }}>
        <div className="space-y-1.5"><Label htmlFor="answer-rating">Rating (optional)</Label>
          <select id="answer-rating" className={directorySelectClass + " block w-full"} value={rating} onChange={event => setRating(event.target.value)} data-testid="select-answer-rating">
            <option value="">Not recorded</option>{[5, 4, 3, 2, 1].map(star => <option key={star} value={star}>{plural(star, "star")}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor="answer-text">What they said (optional)</Label><Textarea id="answer-text" rows={4} maxLength={5000} className="text-base md:text-sm" value={text} onChange={event => setText(event.target.value)} data-testid="input-answer-text" /></div>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </form>
      <DialogFooter className="crm-dialog-footer gap-2"><Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={leave}>Cancel</Button>
        <Button type="submit" form="record-answer-form" className="min-h-11" disabled={saving} data-testid="button-save-answer">{saving ? "Saving…" : "Save answer"}</Button></DialogFooter>
      <ConfirmDialog open={discarding} title="Discard this answer?" description="What you typed will not be saved." confirmLabel="Discard" cancelLabel="Keep writing" destructive onConfirm={onClose} onClose={() => setDiscarding(false)} testId="dialog-discard-answer" />
    </DialogContent>
  </Dialog>;
}

/** Who was asked for a review and what they said. The CRM keeps the list; staff do the asking themselves. */
export default function ReviewRequests() {
  const [createOpen, setCreateOpen] = useState(false), [form, setForm] = useState(emptyForm);
  const [answering, setAnswering] = useState<RequestRow | null>(null);
  const deals = useDealNames(), { toast } = useToast();
  const requests = useCrmQuery<RequestRow[]>({
    queryKey: ["/api/review-requests"],
    queryFn: async ({ signal }) => {
      const rows = await (await apiRequest("GET", "/api/review-requests", undefined, undefined, signal)).json();
      if (!Array.isArray(rows)) throw new Error("Review requests could not be read.");
      return rows;
    },
  });
  const create = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/review-requests", form)).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/review-requests"] });
      setCreateOpen(false); setForm(emptyForm);
      toast({ title: "Request added", description: "Nothing was sent. Ask the merchant yourself, then mark it as asked." });
    },
  });
  const update = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Record<string, unknown>; done: string }) => (await apiRequest("PATCH", `/api/review-requests/${id}`, updates)).json(),
    onSuccess: (_row, { done }) => { void queryClient.invalidateQueries({ queryKey: ["/api/review-requests"] }); setAnswering(null); toast({ title: done }); },
    onError: error => { if (!answering) toast({ title: "The request was not changed", description: requestProblem(error, "Try again."), variant: "destructive" }); },
  });

  const rows = requests.data ?? [], count = (status: string) => rows.filter(row => (row.status ?? "pending") === status).length;
  const rated = rows.filter(row => row.rating != null), average = rated.length ? rated.reduce((sum, row) => sum + row.rating!, 0) / rated.length : null;
  const facts = [["Requests", rows.length, "text-total-sent"], ["Not asked yet", count("pending"), "text-pending-count"], ["Answered", count("responded"), "text-responses-received"]] as const;
  const newRequest = <Button className="min-h-11 shrink-0 gap-2" disabled={!requests.isSuccess} onClick={() => { create.reset(); setCreateOpen(true); }} data-testid="button-send-review-request"><Plus className="size-4" aria-hidden="true" />New request</Button>;

  return (
    <div className="space-y-4" data-testid="page-review-requests">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64"><PageTitle className="text-xl font-semibold" data-testid="text-page-title">Review requests</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">Track who was asked for a review and what they said. Nothing is sent from this page.</p></div>
        {newRequest}
      </div>

      {requests.isError ? <CrmDataState state={/^403\b/.test(requests.error.message) ? "denied" : "unavailable"} message="Review requests could not be loaded. This does not mean there are none." onRetry={() => void requests.refetch()} />
        : !requests.data ? <div role="status" aria-label="Loading review requests" className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        : !rows.length ? <div className="rounded-lg border p-8 text-center text-sm" data-testid="text-no-requests"><p className="font-medium">No review requests yet</p>
          <p className="mt-1 text-muted-foreground">Add one when you are about to ask a merchant for a review, then record the answer here.</p></div>
        : <>
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {facts.map(([label, value, testId]) => <div key={label} className="flex items-baseline gap-1.5"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums" data-testid={testId}>{value}</dd></div>)}
            <div className="flex items-baseline gap-1.5"><dt className="text-muted-foreground">Average rating</dt><dd className="font-semibold tabular-nums" data-testid="text-avg-rating">{average === null ? "No ratings yet" : `${average.toFixed(1)} of 5`}</dd></div>
          </dl>
          <div className="crm-dense-worklist rounded-lg border bg-card">
            <StaffTable singleAction aria-label="Review requests">
              <TableHeader><TableRow><TableHead>Merchant</TableHead><TableHead>Asked by</TableHead><TableHead>Status</TableHead><TableHead>Asked</TableHead><TableHead>Review</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
              <TableBody>{rows.map(row => {
                const status = statuses[row.status ?? "pending"] ?? { label: "Not recorded", tone: "quiet" as const };
                return <TableRow key={row.id} data-testid={`row-request-${row.id}`}>
                  <TableCell><div className="min-w-0"><p className="break-words font-medium" data-testid={`text-deal-id-${row.id}`}>{deals.data?.find(deal => deal.id === row.dealId)?.name ?? (deals.isPending ? "Loading…" : "Deal not recorded")}</p>
                    <p className="text-sm" data-testid={`text-contact-id-${row.id}`}>{row.contactId ? <Link className="inline-flex min-h-11 items-center underline underline-offset-4 md:min-h-6" href={`/dashboard/contacts/${row.contactId}`}>{row.contactName || "Open contact"}</Link> : <span className="text-muted-foreground">No contact recorded</span>}</p></div></TableCell>
                  <TableCell data-testid={`text-channel-${row.id}`}><span>{[channels[row.channel ?? ""] ?? "Not recorded", row.platform && `for ${row.platform}`].filter(Boolean).join(" ")}</span></TableCell>
                  <TableCell><span data-testid={`badge-status-${row.status ?? "pending"}`}><MailTag tone={status.tone}>{status.label}</MailTag></span></TableCell>
                  <TableCell data-testid={`text-sent-date-${row.id}`}><span className="whitespace-nowrap">{formatBusinessDate(row.sentAt, "Not yet")}</span></TableCell>
                  <TableCell><div className="min-w-0 max-w-[36ch] text-sm" data-testid={`text-review-${row.id}`}>{row.rating ? <span data-testid={`text-rating-${row.id}`}><StarRating rating={row.rating} /></span> : null}
                    {row.reviewText ? <details><summary className="line-clamp-2 min-h-6 cursor-pointer list-none break-words [details[open]>&]:hidden">{row.reviewText}</summary><p className="whitespace-pre-wrap break-words">{row.reviewText}</p></details> : !row.rating && <span className="text-muted-foreground">None recorded</span>}
                    {row.respondedAt && <p className="text-xs text-muted-foreground" data-testid={`text-response-date-${row.id}`}>Answered {formatBusinessDate(row.respondedAt)}</p>}</div></TableCell>
                  <TableCell>{(row.status ?? "pending") === "pending"
                    ? <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" disabled={update.isPending} data-testid={`button-mark-sent-${row.id}`} onClick={() => update.mutate({ id: row.id, updates: { status: "sent", sentAt: new Date() }, done: "Marked as asked" })}>Mark as asked</Button>
                    : <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" disabled={update.isPending} data-testid={`button-mark-responded-${row.id}`} onClick={() => { update.reset(); setAnswering(row); }}>{row.status === "responded" ? "Edit answer" : "Record answer"}</Button>}</TableCell>
                </TableRow>;
              })}</TableBody>
            </StaffTable>
          </div>
          {rated.length > 0 && <details className="text-sm" data-testid="card-rating-summary"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium">Ratings by star</summary>
            <ul className="space-y-1">{[5, 4, 3, 2, 1].map(star => <li key={star} data-testid={`text-rating-count-${star}`}>{plural(star, "star")}: {rated.filter(row => row.rating === star).length}</li>)}</ul></details>}
        </>}

      <Dialog open={createOpen} onOpenChange={next => { if (!create.isPending) setCreateOpen(next); }}>
        <DialogContent aria-busy={create.isPending} data-testid="dialog-send-request">
          <DialogHeader><DialogTitle>New review request</DialogTitle><DialogDescription>Adds the request to this list. Nothing is sent to the merchant.</DialogDescription></DialogHeader>
          <form id="new-review-request" className="space-y-4" onSubmit={event => { event.preventDefault(); if (form.dealId && form.contactId) create.mutate(); }}>
            <DealPicker testId="input-deal-id" value={form.dealId} onChange={dealId => setForm(now => ({ ...now, dealId }))} />
            <RecordPicker kind="contact" label="Contact" placeholder="Choose a contact" testId="input-contact-id" value={form.contactId ?? undefined} onSelect={choice => setForm(now => ({ ...now, contactId: choice?.id ?? null }))} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="review-channel">How you will ask</Label><select id="review-channel" className={directorySelectClass + " block w-full"} value={form.channel} onChange={event => setForm(now => ({ ...now, channel: event.target.value }))} data-testid="select-channel">{Object.entries(channels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="review-platform">Review site</Label><select id="review-platform" className={directorySelectClass + " block w-full"} value={form.platform} onChange={event => setForm(now => ({ ...now, platform: event.target.value }))} data-testid="select-platform">{REVIEW_PLATFORMS.map(name => <option key={name}>{name}</option>)}</select></div>
            </div>
            {create.isError && <p role="alert" className="text-sm text-destructive">{requestProblem(create.error, "The request was not added. Try again.")}</p>}
          </form>
          <DialogFooter className="crm-dialog-footer gap-2">
            {(!form.dealId || !form.contactId) && <p className="mr-auto self-center text-sm text-muted-foreground">Choose a deal and a contact.</p>}
            <Button type="button" variant="outline" className="min-h-11" disabled={create.isPending} onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" form="new-review-request" className="min-h-11" disabled={!form.dealId || !form.contactId || create.isPending} data-testid="button-submit-request">{create.isPending ? "Adding…" : "Add request"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {answering && <AnswerDialog request={answering} saving={update.isPending} problem={update.isError ? requestProblem(update.error, "The answer was not saved. Try again.") : ""} onClose={() => setAnswering(null)}
        onSave={answer => update.mutate({ id: answering.id, updates: { status: "responded", ...(answering.respondedAt ? {} : { respondedAt: new Date() }), ...answer }, done: "Answer saved" })} />}
    </div>
  );
}
