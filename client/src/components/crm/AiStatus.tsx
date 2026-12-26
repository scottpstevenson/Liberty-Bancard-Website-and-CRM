import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useToolCapability } from "@/hooks/use-tool-capabilities";

/** Whether AI can answer right now. "unknown" means the check itself failed, which is not the same as off. */
export function useAiStatus() {
  const query = useToolCapability("assistant");
  const state = query.data ? (query.data.assistant.blocked ? "off" as const : "on" as const) : query.isError ? "unknown" as const : "checking" as const;
  return { state, reason: query.reason, checking: query.isFetching, retry: () => void query.refetch() };
}

/** Shown above anything that needs AI. Says it is off, who can turn it on, and offers another check when the check failed. */
export function AiStatusNotice({ status, offText = "AI is off", testId }: { status: ReturnType<typeof useAiStatus>; offText?: string; testId?: string }) {
  const admin = useAuth().user?.role === "admin";
  if (status.state === "on" || status.state === "checking") return null;
  const off = status.state === "off";
  return <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm" data-testid={testId}>
    <div className="min-w-0 flex-1 basis-56"><p className="font-medium">{off ? offText : "AI could not be checked"}</p>
      <p className="text-muted-foreground">{off ? status.reason : "We do not know whether AI is on. Check again before you ask."}{off && !admin && " Ask an administrator to turn it on."}</p></div>
    {off ? admin && <Button asChild variant="outline" className="min-h-11"><Link href="/dashboard/automation" data-testid="link-turn-on-ai">Turn on AI</Link></Button>
      : <Button variant="outline" className="min-h-11" disabled={status.checking} onClick={status.retry} data-testid="button-retry-ai-status">{status.checking ? "Checking…" : "Check again"}</Button>}
  </div>;
}
