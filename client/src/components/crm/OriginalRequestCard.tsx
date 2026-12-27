import { MetaFeedback } from "@/components/intake/MetaFeedback";
import { Link } from "wouter";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBusinessDateTime } from "@shared/crm-format";

type OriginalRequest = { metaFeedback?:boolean; requestId: string; shortRef: string; source: string; receivedAt: string; submittedEmail: string | null; answers: Array<{ label: string; value: string }> };

function RequestAnswers({ request, canOpen }: { request: OriginalRequest; canOpen: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">{request.source} · {formatBusinessDateTime(request.receivedAt)}</p>
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {[...request.answers, ...(request.submittedEmail ? [{ label: "Email", value: request.submittedEmail }] : [])].map((answer) => (
          <div key={answer.label} className={`min-w-0 ${answer.label === "Original message" ? "sm:col-span-2" : ""}`}>
            <dt className="text-xs text-muted-foreground">{answer.label}</dt>
            <dd className="whitespace-pre-wrap break-words">{answer.value}</dd>
          </div>
        ))}
      </dl>
      {request.metaFeedback && <MetaFeedback key={request.requestId} id={request.requestId}/>}
      {canOpen && <Link className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 md:min-h-0" href={`/dashboard/intake?tab=forms&reviewKind=forms&reviewId=${request.requestId}`}>Open request {request.shortRef}</Link>}
    </div>
  );
}

/** What the person originally sent us. Renders nothing for a record that did not start with a website request. */
export function OriginalRequestCard({ contactId, companyId, dealId }: { contactId?: number; companyId?: number; dealId?: number }) {
  const target = contactId ? `contactId=${contactId}` : companyId ? `companyId=${companyId}` : dealId ? `dealId=${dealId}` : null;
  const path = `/api/crm/original-request?${target}`;
  const read = useCrmQuery<{ data: OriginalRequest[]; canOpen: boolean }>({ queryKey: [path], enabled: target !== null });
  if (!target || (read.data && !read.data.data.length)) return null;
  const [first, ...others] = read.data?.data ?? [];
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Original request" data-testid="card-original-request">
      <h3 className="text-sm font-semibold">Original request</h3>
      {read.isLoading ? <Skeleton className="h-20" /> : read.isError || !first ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm"><span>The original request could not be loaded.</span><Button size="sm" variant="outline" className="min-h-11 md:min-h-9" onClick={() => void read.refetch()}>Try again</Button></div>
      ) : (
        <>
          <RequestAnswers request={first} canOpen={read.data!.canOpen} />
          {others.length > 0 && (
            <details className="border-t pt-2 text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center md:min-h-8">{others.length === 1 ? "1 later request" : `${others.length} later requests`}</summary>
              <div className="mt-2 space-y-4 divide-y">{others.map((request) => <div key={request.requestId} className="pt-3 first:pt-0"><RequestAnswers request={request} canOpen={read.data!.canOpen} /></div>)}</div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
