import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

export type Evidence = {
  at?: string; state: string; status: string | null; queue: string | null;
  remote: string | null; reporting: string | null; smtp: string | null;
};
export function reportLabel(state?: string) {
  switch (state) {
    case "relayed": return "Relayed · delivery unconfirmed";
    case "expanded": return "Expanded · delivery unconfirmed";
    case "delayed": return "Delivery delayed";
    case "failed": return "Bounced";
    case "delivered": return "Delivery reported · folder unknown";
    default: return "Delivery report · status unknown";
  }
}
export function DeliveryEvidence({events}:{events: Evidence[]}) {
  return <div className="max-h-48 space-y-2 overflow-auto rounded-lg border bg-muted/30 p-3 text-sm">
    {!events.length && <p>Delivery report unavailable</p>}
    {events.map((e,i)=><div key={i} className="break-words">
      <p className="font-semibold">{reportLabel(e.state)} {e.status && ' · '+e.status}</p>
      {e.at && <p>{new Date(e.at).toLocaleString()}</p>}
      {e.queue && <p>Queue ID <code>{e.queue}</code></p>}
      {e.reporting && <p>Reported by {e.reporting}</p>}
      {e.remote && <p>Next server {e.remote}</p>}
      {e.smtp && <p>SMTP {e.smtp}</p>}
    </div>)}
  </div>;
}
type Result = {messageId:string|null;trace:null|{checkedAt:string;limited:boolean;events:Evidence[]}};
export function DeliveryTrace({url}:{url:string}) {
  const endpoint=url+(url.includes("?")?"&":"?")+"trace=1";
  const check=useCrmQuery<Result>({queryKey:[endpoint],enabled:false,retry:false,gcTime:0,
    queryFn:async({signal})=>(await apiRequest("GET",endpoint,undefined,undefined,signal)).json()});
  const trace=check.data?.trace;
  return <div className="mt-2 space-y-2">
    <Button type="button" size="sm" variant="outline" disabled={check.isFetching} onClick={()=>void check.refetch()}>
      {check.isFetching?"Checking Inbox and Junk…":"Check delivery reports"}
    </Button>
    <div role="status" className="space-y-1 text-xs">
      {check.data?.messageId && <p className="break-all">Message-ID {check.data.messageId}</p>}
      {check.isError || trace===null ? <p>Trace unavailable. Check the mailbox connection and original Message-ID.</p> :
        trace && <><p>Inbox and Junk checked {new Date(trace.checkedAt).toLocaleString()}{trace.limited?" · partial results":""}</p>
          {trace.events.length ? <DeliveryEvidence events={trace.events}/> : <p>No matching report found. Delivery remains unconfirmed.</p>}</>}
    </div>
  </div>;
}
