import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Badge } from "@/components/ui/badge";
import { formatBusinessDateTime, formatMoney, NOT_RECORDED } from "@shared/crm-format";

interface Check { id: number; decision: string; score: number; reasons: string[] | null; decided_at: string; override_action: string | null; override_note: string | null; total_volume: string | null; effective_rate: string | null }

export function checkResultLabel(decision: string, override?: string | null): string {
  if (override === "approve") return "Passed by a person";
  if (override === "reject") return "Returned to review";
  return decision === "approve" ? "Passed the rules" : decision === "hold" ? "On hold" : "Needs review";
}
/** Older checks carry a "REVIEW:" or "HOLD:" prefix. The badge already says that. */
export const reasonText = (reason: string) => reason.replace(/^[A-Z ]+:\s*/, "");

/** What the statement showed before the proposal. It informs the decision about the merchant and never makes it. */
export function StatementCheckSummary({ dealId }: { dealId: number }) {
  const { data, isLoading, isError, refetch } = useQuery<{ check: Check | null }>({ queryKey: [`/api/underwriting/deals/${dealId}/statement-check`] });
  const check = data?.check;
  return (
    <section className="space-y-2 rounded-lg border p-4" data-testid="section-statement-check">
      <h3 className="text-sm font-semibold">Statement check before the proposal</h3>
      {isError ? <CrmDataState state="unavailable" message="The statement check could not be loaded." onRetry={() => void refetch()} />
        : isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading…</p>
        : !check ? <p className="text-sm text-muted-foreground">No statement was checked for this merchant.</p>
        : <>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">{checkResultLabel(check.decision, check.override_action)}</Badge>
            <span>Monthly card sales {formatMoney(check.total_volume, { empty: "not recorded" })}, effective rate {check.effective_rate ? `${check.effective_rate}%` : "not recorded"}, score {check.score} of 100. Checked {formatBusinessDateTime(check.decided_at) || NOT_RECORDED}.</span>
          </p>
          {!!check.reasons?.length && <ul className="list-disc space-y-0.5 pl-5 text-sm">{check.reasons.map((reason, i) => <li key={i}>{reasonText(reason)}</li>)}</ul>}
          {check.override_note && <p className="text-sm text-muted-foreground">Reviewer’s reason: {check.override_note}</p>}
        </>}
    </section>
  );
}
