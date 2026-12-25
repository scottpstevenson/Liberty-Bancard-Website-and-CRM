import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { DataDeleteRequest } from "@shared/schema";
import { formatBusinessDate, NOT_RECORDED, plural } from "@shared/crm-format";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { ReviewOwnershipPanel } from "@/components/dashboard/ReviewOwnershipPanel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const STATUS: Record<string, string> = { pending: "New", processing: "Being reviewed", completed: "Review finished, nothing deleted", denied: "Declined" };
/** The steps the server accepts from each state. */
const NEXT: Record<string, string[]> = { pending: ["processing", "denied"], processing: ["completed", "denied", "pending"], completed: ["processing"], denied: ["processing"] };
const STEP: Record<string, string> = { pending: "Put back to new", processing: "Start the review", completed: "Finish the review", denied: "Decline the request" };
type Review = { subject: ContactChoice | null; evidence: string; reason: string; status: string };

export default function DataRequests() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [open, setOpen] = useState<DataDeleteRequest | null>(null);
  const [review, setReview] = useState<Review>({ subject: null, evidence: "", reason: "", status: "" });
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState("");
  const { data: requests, isLoading, isError, refetch } = useCrmQuery<DataDeleteRequest[]>({ queryKey: ["/api/data-requests"] });

  const start = (request: DataDeleteRequest) => {
    setReview({ subject: request.subjectContactId ? { id: request.subjectContactId, name: "Contact chosen earlier" } : null, evidence: request.reviewEvidence ?? "", reason: request.retentionReason ?? "", status: NEXT[request.status ?? "pending"]?.[0] ?? "processing" });
    setDirty(false); setProblem(""); setOpen(request);
  };
  const change = (next: Partial<Review>) => { setDirty(true); setProblem(""); setReview((current) => ({ ...current, ...next })); };

  const save = useMutation({
    mutationFn: async (request: DataDeleteRequest) => {
      if (!user?.id) throw new Error("Sign in again, then try once more.");
      await apiRequest("PUT", `/api/data-requests/${request.id}`, {
        status: review.status, expectedVersion: request.version, expectedActorId: user.id, expectedAccountVersion: user.accountVersion,
        subjectContactId: review.subject!.id, reviewEvidence: review.evidence.trim(), retentionReason: review.reason.trim(),
      });
    },
    onSuccess: () => {
      setOpen(null);
      queryClient.invalidateQueries({ queryKey: ["/api/data-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inbound-review-queue"] });
      toast({ title: "Review saved", description: "Nothing was deleted." });
    },
    onError: (error: Error) => setProblem(requestProblem(error, "The review was not saved. Try again.")),
  });

  return (
    <CrmPage className="space-y-6" data-testid="page-data-requests">
      <CrmPageHeader title="Privacy requests" titleTestId="text-data-requests-heading" description="People who asked for a copy of their information, or for it to be deleted. This page records your review; it never deletes anything." />

      <section className="space-y-3" data-testid="card-data-requests-table">
        {isLoading ? <CrmDataState state="loading" message="Loading requests…" />
          : isError || !requests ? <CrmDataState state="unavailable" message="Privacy requests could not be read. Try again." onRetry={() => void refetch()} />
          : requests.length === 0 ? <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="text-no-requests">No requests yet. They arrive from the privacy form on the website.</p>
          : <>
            <p className="text-sm text-muted-foreground" data-testid="badge-data-requests-count">{plural(requests.filter((r) => ["pending", "processing"].includes(r.status ?? "pending")).length, "request needs", "requests need")} a decision. {plural(requests.length, "request")} in total.</p>
            <ul className="divide-y rounded-lg border bg-card" data-testid="table-data-requests">
              {requests.map((request) => <li key={request.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm" data-testid={`row-data-request-${request.id}`}>
                <div className="min-w-0 flex-1 basis-60">
                  <p className="break-words font-medium" data-testid={`text-request-name-${request.id}`}>{request.fullName}</p>
                  <p className="break-all text-muted-foreground" data-testid={`text-request-email-${request.id}`}>{request.email}</p>
                  <p><span data-testid={`text-request-type-${request.id}`}>{plainLabel(request.requestType)}</span>. <span data-testid={`badge-request-status-${request.id}`}>{STATUS[request.status ?? "pending"] ?? plainLabel(request.status)}</span>. <span className="text-muted-foreground" data-testid={`text-request-date-${request.id}`}>Received {formatBusinessDate(request.createdAt)}</span></p>
                </div>
                <Button variant="outline" className="min-h-11" aria-label={`Review the request from ${request.fullName}`} onClick={() => start(request)} data-testid={`button-review-request-${request.id}`}>Review</Button>
              </li>)}
            </ul>
          </>}
      </section>

      <ReviewOwnershipPanel />

      <RecordEditDrawer open={open !== null} onOpenChange={(next) => { if (!next) setOpen(null); }} title={`Request from ${open?.fullName ?? ""}`} description="Saving records your decision. It does not delete or send anything."
        dirty={dirty} saving={save.isPending} submitLabel="Save review" submitTestId="button-save-request-review"
        onSubmit={() => {
          if (!review.subject) return setProblem("Choose the contact this request is about.");
          if (!review.evidence.trim()) return setProblem("Write how you checked who asked.");
          if (!review.reason.trim()) return setProblem("Write what you are keeping, and why.");
          setProblem(""); if (open) save.mutate(open);
        }}>
        {open && <>
          <dl className="space-y-1 text-sm">
            <div><dt className="inline font-medium">Asked for: </dt><dd className="inline">{plainLabel(open.requestType)}</dd></div>
            <div><dt className="inline font-medium">Email: </dt><dd className="inline break-all">{open.email}</dd></div>
            <div><dt className="inline font-medium">Their message: </dt><dd className="inline whitespace-pre-wrap break-words">{open.description?.trim() || NOT_RECORDED}</dd></div>
            <div><dt className="inline font-medium">Now: </dt><dd className="inline">{STATUS[open.status ?? "pending"] ?? plainLabel(open.status)}</dd></div>
          </dl>
          <div className="space-y-1">
            <Label htmlFor="request-step">Decision</Label>
            <Select value={review.status} onValueChange={(status) => change({ status })}>
              <SelectTrigger id="request-step" className="min-h-11" data-testid={`select-request-action-${open.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>{(NEXT[open.status ?? "pending"] ?? ["processing"]).map((status) => <SelectItem key={status} value={status}>{STEP[status]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">Contact this is about</p>
            <AuthorizedContactPicker value={review.subject} onSelect={(subject) => change({ subject })} label="contacts by name, business or email" testId="request-contact" />
            <p className="text-xs text-muted-foreground">The contact's email must match the one on the request.</p>
          </div>
          <div className="space-y-1"><Label htmlFor="request-evidence">How you checked who asked</Label><Textarea id="request-evidence" rows={3} maxLength={4000} value={review.evidence} onChange={(event) => change({ evidence: event.target.value })} data-testid="input-request-evidence" /></div>
          <div className="space-y-1"><Label htmlFor="request-reason">What you are keeping, and why</Label><Textarea id="request-reason" rows={3} maxLength={4000} value={review.reason} onChange={(event) => change({ reason: event.target.value })} data-testid="input-request-reason" /></div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        </>}
      </RecordEditDrawer>
    </CrmPage>
  );
}
