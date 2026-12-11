import { useState } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, parseApiRequestError, queryClient } from "@/lib/queryClient";
import { taskSelectionHref } from "@/lib/crm-destination-state";

type ResumeResult = { outcome: "review_task"; taskId: number } | {
  outcome: "continued" | "already_continued";
  lifecycleState: string;
  assignmentStatus: string | null;
  assignedTo: string | null;
};

/**
 * Continue ONE retained sales review in context. The server re-checks identity, classification, archive state, the
 * decision revision this row was loaded with and the task state, and answers with the real blocked reason. The action
 * opens the existing staff task when a website inquiry's contact or deal is unclassified. Fully classified records
 * continue through the sales handoff.
 */
export function InboundResumeAction({ requestReceipt, reviewRevision, classifiableDealId }: {
  requestReceipt: string;
  reviewRevision: number | null;
  classifiableDealId: number | null;
}) {
  const [, navigate] = useLocation();
  const [message, setMessage] = useState<{ tone: "ok" | "blocked"; text: string } | null>(null);
  const [classificationRequired, setClassificationRequired] = useState(false);
  const [classificationReason, setClassificationReason] = useState("");
  const mutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/lead-ops/inbound-requests/${requestReceipt}/resume`, { reviewRevision })).json() as Promise<ResumeResult>,
    onSuccess: (result) => {
      setClassificationRequired(false);
      if (result.outcome === "review_task") {
        navigate(taskSelectionHref(result.taskId));
        return;
      }
      const owner = result.assignedTo ? `owner ${result.assignedTo}` : "no owner elected yet";
      setMessage({
        tone: "ok",
        text: result.outcome === "already_continued"
          ? "Already continued. No change made."
          : `Continued: ${result.lifecycleState}, assignment ${result.assignmentStatus ?? "pending"} (${owner}). External sends stay held.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/inbound-requests"] });
    },
    onError: (error: Error) => {
      const parsed = parseApiRequestError(error.message);
      setClassificationRequired(parsed.code === "DEAL_CLASSIFICATION_REVIEW_REQUIRED");
      setMessage({ tone: "blocked", text: parsed.reason || "Not continued. Reload the request and review its current state." });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/inbound-requests"] });
    },
  });
  const classify = useMutation({
    mutationFn: async ({ commandId, reason }: { commandId: string; reason: string }) =>
      apiRequest("POST", `/api/admin/deals/${classifiableDealId}/classify-production`, { commandId, reason }),
    onSuccess: () => {
      setClassificationRequired(false);
      setClassificationReason("");
      setMessage({ tone: "ok", text: "Deal classified as production. Continue review to run the owner assignment." });
      void queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/inbound-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
    },
    onError: (error: Error) => {
      setMessage({ tone: "blocked", text: parseApiRequestError(error.message).reason ?? "The deal could not be classified." });
    },
  });
  if (reviewRevision === null) return null;
  return (
    <div className="flex flex-col items-start gap-1" data-testid={`inbound-resume-${requestReceipt}`}>
      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={mutation.isPending || classify.isPending} onClick={() => { setMessage(null); mutation.mutate(); }}
        data-testid="button-inbound-resume">
        {mutation.isPending ? "Continuing…" : "Continue review"}
      </Button>
      {classificationRequired && classifiableDealId !== null && (
        <form className="flex max-w-64 flex-col items-start gap-1.5" onSubmit={event => {
          event.preventDefault();
          const reason = classificationReason.trim();
          if (reason && !classify.isPending) classify.mutate({ commandId: crypto.randomUUID(), reason });
        }}>
          <label className="text-xs" htmlFor={`classification-reason-${requestReceipt}`}>
            Verification evidence, such as a business registry or request reference
          </label>
          <Input
            id={`classification-reason-${requestReceipt}`}
            value={classificationReason}
            onChange={event => setClassificationReason(event.target.value)}
            maxLength={200}
            required
          />
          <Button type="submit" size="sm" variant="outline" disabled={!classificationReason.trim() || classify.isPending}>
            {classify.isPending ? "Classifying…" : "Classify deal as production"}
          </Button>
        </form>
      )}
      {message && (
        <p role="status" data-testid="text-inbound-resume-result"
          className={`max-w-[200px] break-words text-[11px] ${message.tone === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
