import { useMutation } from "@tanstack/react-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { CrmDataState } from "@/components/crm/CrmPresentation";

type Recovery = { readerState?: string; state: string; version: number; scanned: number; lastError?: string | null };

function describe(data?: Recovery) {
  if (data?.readerState === "revoked") return "Gmail access was revoked.";
  if (data?.readerState !== "active" && data?.readerState !== "needs_resync") return "The reply monitor is off.";
  switch (data.lastError) {
    case "MAILBOX_ACCOUNT_CHANGED":
    case "MAILBOX_PROFILE_MISMATCH": return "The connected Gmail account does not match this mailbox.";
    case "GMAIL_READ_ACCESS_REFUSED": return "The monitor could not access Gmail.";
    case "HISTORY_CURSOR_EXPIRED": return "Gmail stopped sharing recent changes. A new scan is needed.";
    case "METADATA_RECOVERY_IN_PROGRESS": return "The monitor is checking older messages.";
    case "METADATA_RECOVERY_CATCHUP_REQUIRED": return "The monitor is checking messages that arrived during the scan.";
    case "METADATA_PAGE_TOKEN_EXPIRED_SCAN_RESTARTED": return "Gmail expired the saved page. The next scan will start from the beginning.";
    default:
      if (data.lastError) return "The last check failed. Recovery is incomplete.";
      return data.readerState === "active" ? "The reply monitor is on." : "A new scan is needed.";
  }
}

export function NativeMailboxRecovery({ accountId }: { accountId: string }) {
  const query = useCrmQuery<Recovery>({
    queryKey: ["/api/communications/gmail-recovery", accountId],
    queryFn: async ({ signal }) => (await apiRequest("GET", "/api/communications/gmail-recovery?" + new URLSearchParams({ accountId }), undefined, undefined, signal)).json(),
    refetchInterval: ({ state }) => state.data?.readerState === "needs_resync" ||
      (state.data?.readerState === "active" && state.data.lastError) ? 30_000 : false,
  });
  const recover = useMutation({
    mutationFn: async () => {
      if (!query.data || query.isError) throw Error("Refresh mailbox recovery first");
      return (await apiRequest("POST", "/api/communications/gmail-recovery", { accountId, expectedVersion: query.data.version })).json();
    },
    onSettled: async () => {
      await Promise.all([query.refetch(), queryClient.invalidateQueries({ queryKey: ["/api/communications/health"] })]);
    },
  });
  if (query.isLoading) return <CrmDataState state="loading" />;
  if (query.isError) return <CrmDataState state="unavailable" onRetry={() => void query.refetch()} />;
  const scanning = query.data?.readerState === "needs_resync";
  return <section aria-label="Native mailbox recovery" className="space-y-2 rounded-md border p-3">
    <h4 className="font-semibold text-sm">Gmail reply monitor</h4>
    <p role="status" className="text-sm">{describe(query.data)} {scanning && query.data?.state === "scanning" && Boolean(query.data.scanned) &&
      <span>{query.data.scanned.toLocaleString()} messages checked so far.</span>}</p>
    <p className="text-xs text-muted-foreground">The monitor checks message details for replies and bounces, including Spam and Trash. It never sends or changes messages in Gmail.</p>
    {scanning && <Button variant="outline" className="min-h-11" disabled={recover.isPending} onClick={() => recover.mutate()}>
      {recover.isPending ? "Reading…" : "Read the next page"}
    </Button>}
    {recover.isError && <p role="alert" className="text-sm text-destructive">The manual check did not finish. The latest status is shown above.</p>}
  </section>;
}
