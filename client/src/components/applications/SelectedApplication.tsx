import { Button } from "@/components/ui/button";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { ApplicationDetailView } from "./ApplicationDetail";
import type { useSelectedApplication } from "./use-selected-application";

/** The open application, or a plain reason why it cannot be shown. */
export function SelectedApplication({ selection, mode }: { selection: ReturnType<typeof useSelectedApplication>; mode: "application" | "underwriting" }) {
  const { query, close, update } = selection;
  if (query.data) return <ApplicationDetailView key={query.data.id} application={query.data} mode={mode} onClose={close} onUpdated={update} />;
  const missing = (query.error as Error | null)?.message === "missing";
  return (
    <div className="space-y-3">
      <Button variant="ghost" className="min-h-11" onClick={close} data-testid="button-back-to-list">Back to the list</Button>
      {query.isError
        ? <CrmDataState state={query.error.message === "denied" ? "denied" : "unavailable"} message={missing ? "This application no longer exists." : "This application could not be loaded."} onRetry={missing ? undefined : () => void query.refetch()} />
        : <CrmDataState state="loading" message="Loading the application…" />}
    </div>
  );
}
