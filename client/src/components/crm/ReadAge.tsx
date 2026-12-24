import { useEffect, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { formatAge, formatBusinessDateTime } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { describeReadError } from "@/lib/api-error";
import { cn } from "@/lib/utils";

/** How old the numbers on screen are, and whether newer ones are on the way. */
export function ReadAge({ asOf, refreshing = false, failed = false, onRefresh, className, testId = "read-age" }: {
  asOf: string | number | Date | null | undefined;
  refreshing?: boolean;
  /** The last refresh failed; what is shown is the last good read. */
  failed?: boolean;
  onRefresh?: () => void;
  className?: string;
  testId?: string;
}) {
  const [, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(timer); }, []);
  const date = asOf ? new Date(asOf) : null;
  const age = date ? formatAge(date) : null;
  const updated = age === "Less than a minute" ? "Updated just now" : `Updated ${age} ago`;
  const text = !date ? (failed ? "Not loaded yet" : "Loading the first results")
    : failed ? `Could not refresh. Showing the last results, from ${age === "Less than a minute" ? "a moment" : age} ago`
    : refreshing ? `${updated}, refreshing` : updated;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground", className)} data-testid={testId} data-read-state={failed ? "stale" : refreshing ? "refreshing" : "current"}>
      <span role="status" title={date ? formatBusinessDateTime(date) : undefined}>{text}</span>
      {onRefresh && (
        <Button type="button" variant="ghost" size="sm" className="min-h-11 px-2 text-xs md:min-h-8" onClick={onRefresh} disabled={refreshing} data-testid={`${testId}-refresh`}>
          <RefreshCw className={cn("mr-1 h-3.5 w-3.5", refreshing && "motion-safe:animate-spin")} aria-hidden="true" />Refresh
        </Button>
      )}
    </div>
  );
}

/** Nothing to show, and why. Retry appears only when trying again could help. */
export function ReadProblem({ error, subject, onRetry, retrying = false, children, testId = "read-problem" }: {
  error: unknown;
  /** Capitalised, e.g. "The campaign". */
  subject?: string;
  onRetry?: () => void;
  retrying?: boolean;
  children?: ReactNode;
  testId?: string;
}) {
  const problem = describeReadError(error, subject);
  return (
    <div role="alert" className="rounded-lg border p-4 text-sm" data-testid={testId} data-problem={problem.kind}>
      <p className="font-medium">{problem.title}</p>
      <p className="mt-1 text-muted-foreground">{problem.message}</p>
      {children}
      {problem.canRetry && onRetry && (
        <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={onRetry} disabled={retrying} data-testid={`${testId}-retry`}>
          {retrying ? "Trying again" : "Try again"}
        </Button>
      )}
    </div>
  );
}

interface PageRead { data: unknown; error: unknown; isError: boolean; isFetching: boolean; dataUpdatedAt: number; refetch: () => unknown }

/** One line for a page's main reads: their age, or what failed. A read that failed with nothing earlier to show gets its own message. */
export function PageReads({ reads, className, testId }: { reads: Array<[subject: string, read: PageRead]>; className?: string; testId: string }) {
  const missing = reads.filter(([, read]) => read.isError && read.data === undefined);
  const shown = reads.filter(([, read]) => read.data !== undefined).map(([, read]) => read);
  const refreshing = reads.some(([, read]) => read.isFetching);
  const refresh = () => { for (const [, read] of reads) void read.refetch(); };
  return (
    <div className={cn("space-y-3", className)}>
      {shown.length > 0 && <ReadAge asOf={Math.min(...shown.map((read) => read.dataUpdatedAt))} refreshing={refreshing} failed={shown.some((read) => read.isError)} onRefresh={refresh} testId={`${testId}-age`} />}
      {missing.map(([subject, read]) => <ReadProblem key={subject} error={read.error} subject={subject} onRetry={() => void read.refetch()} retrying={read.isFetching} testId={`${testId}-problem`} />)}
    </div>
  );
}
