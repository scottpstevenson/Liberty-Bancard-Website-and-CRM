import { formatBusinessDateTime } from "@shared/crm-format";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";

export type Evidence = { at?: string; state: string; status: string | null; queue: string | null; remote: string | null; reporting: string | null; smtp: string | null };

/** Short enough for a tag in the message list. "Delivered" never says which folder: no mail system tells us that. */
export function reportLabel(state?: string) {
  switch (state) {
    case "relayed": return "Passed on, not confirmed";
    case "expanded": return "Sent to a group, not confirmed";
    case "delayed": return "Delayed";
    case "failed": return "Bounced";
    case "delivered": return "Delivered";
    default: return "Delivery not known";
  }
}
const MEANING: Record<string, string> = {
  relayed: "Another mail system took it. We do not know if it arrived.", expanded: "It went to a group address. We do not know who got it.", delayed: "It has not arrived yet. The mail system keeps trying.",
  failed: "It did not arrive. Check the address.", delivered: "It arrived. We cannot tell if it went to the inbox or to junk.",
};
export function DeliveryEvidence({ events }: { events: Evidence[] }) {
  if (!events.length) return <p className="text-sm text-muted-foreground">No delivery report for this message.</p>;
  return <div className="space-y-2 rounded-lg border bg-card p-3 text-sm"><ul className="space-y-2">{events.map((e, i) => <li key={i} className="break-words"><p className="font-medium">{reportLabel(e.state)}</p><p>{MEANING[e.state] ?? "The report does not say what happened."}</p>{e.at && <p className="text-muted-foreground">{formatBusinessDateTime(e.at)}</p>}</li>)}</ul>
    {events.some(e => e.status || e.queue || e.reporting || e.remote || e.smtp) && <TechnicalSection>{events.map((e, i) => <ul key={i} className="break-all text-sm text-muted-foreground">{([["Status", e.status], ["Queue ID", e.queue], ["Reported by", e.reporting], ["Next server", e.remote], ["Mail server reply", e.smtp]] as const).map(([label, value]) => value && <li key={label}>{label}: {value}</li>)}</ul>)}</TechnicalSection>}</div>;
}

type Result = { messageId: string | null; trace: null | { checkedAt: string; limited: boolean; events: Evidence[] } };
export function DeliveryTrace({ url }: { url: string }) {
  const endpoint = url + (url.includes("?") ? "&" : "?") + "trace=1";
  const check = useCrmQuery<Result>({ queryKey: [endpoint], enabled: false, retry: false, gcTime: 0, queryFn: async ({ signal }) => (await apiRequest("GET", endpoint, undefined, undefined, signal)).json() });
  const trace = check.data?.trace;
  return <div className="mt-2 space-y-2">
    <Button type="button" variant="outline" className="min-h-11" disabled={check.isFetching} onClick={() => void check.refetch()}>{check.isFetching ? "Looking in Inbox and Junk…" : "Did it arrive?"}</Button>
    <div role="status" className="space-y-1 text-sm">{check.isError || trace === null ? <p>We could not look. The mailbox may not be connected.</p>
      : trace && <><p>We looked in Inbox and Junk for a delivery report on {formatBusinessDateTime(trace.checkedAt)}.{trace.limited && " There may be more that we did not see."}</p>{trace.events.length ? <DeliveryEvidence events={trace.events} /> : <p>There is no report, so we do not know if it arrived.</p>}</>}</div>
    {check.data?.messageId && <TechnicalSection><p className="break-all text-sm">Message ID: {check.data.messageId}</p></TechnicalSection>}
  </div>;
}
