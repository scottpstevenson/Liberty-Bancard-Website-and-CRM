import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { Empty, Heading, Rows } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { useCrmQuery } from "@/hooks/use-crm-query";

interface SuiteResult { name: string; passed: boolean; skipped: boolean; durationMs: number }
interface GateResult { ranAt: string; passed: boolean; passedCount: number; totalCount: number; skippedCount: number; suites: SuiteResult[] }

/** Read only: there is nothing for an owner to press here. */
export default function PreDeployGateResult() {
  return <div className="space-y-6"><CrmPageHeader title="Checks before an update" description="What your developer's checks said before the CRM was last updated." /><LastChecks /></div>;
}

function LastChecks() {
  const query = useCrmQuery<GateResult | null>({ queryKey: ["/api/admin/pre-deploy-result"], refetchInterval: 60_000 });
  if (query.isLoading) return <CrmDataState state="loading" message="Reading the last checks…" />;
  if (query.isError) return <CrmDataState state="unavailable" message="We could not read the last checks. Try again." onRetry={() => void query.refetch()} />;
  const data = query.data;
  if (!data) return <div className="space-y-3"><Empty testId="gate-empty">No checks have been recorded yet. Your developer runs them before an update, and the result shows here.</Empty>
    <TechnicalSection title="For your developer"><p className="break-words text-sm">Run <code>scripts/pre-deploy.ts</code> with <code>GHL_TEST_MODE=true</code> while the development server is on.</p></TechnicalSection></div>;
  const failed = data.suites.filter(s => !s.passed && !s.skipped);
  return <div className="space-y-6">
    <Heading title={data.passed ? "Ready to update" : "Not ready to update"}>{data.passedCount} of {plural(data.totalCount, "check")} passed{data.skippedCount > 0 && `, ${data.skippedCount} not run`}. Checked {formatBusinessDateTime(data.ranAt)}.</Heading>
    {!data.passed && <p className="text-sm">Ask your developer to fix {failed.length ? `the ${plural(failed.length, "failed check")}` : "this"} before the next update.</p>}
    <TechnicalSection title="Each check" hint={failed.length ? `${failed.length} failed` : undefined} testId="gate-checks"><Rows>{[...failed, ...data.suites.filter(s => !failed.includes(s))].map(s => <li key={s.name} className="flex flex-wrap justify-between gap-x-4 px-4 py-2.5"><span className="min-w-0 break-words">{s.name}</span><span className={failed.includes(s) ? "font-medium" : "text-muted-foreground"}>{s.skipped ? "Not run" : `${s.passed ? "Passed" : "Failed"}, ${(s.durationMs / 1000).toFixed(1)} seconds`}</span></li>)}</Rows></TechnicalSection>
  </div>;
}
