import { CrmDataState } from "./CrmPresentation";
import { useCrmQuery } from "@/hooks/use-crm-query";

const labels:Record<string,string>={
  pending:"Waiting to send",processing:"Sending, not confirmed yet",retryable:"Not sent yet. It will be tried again.",terminal_failed:"Not sent",
  reconcile_required:"We could not confirm whether it was sent. Do not send it again; ask an admin to check.",succeeded:"Handed to the processor. The card company's answer is not shown here.",
};
export function ChargebackCommandStatus({id}:{id:number}) {
  const query=useCrmQuery<{data:Array<{id:string;state:string}>}>({
    queryKey:[`/api/chargebacks/${id}/submission-commands`],
  });
  if (query.isError) return <CrmDataState state="unavailable" message="We could not check whether the evidence was sent. Do not send it again yet." onRetry={()=>void query.refetch()}/>;
  if (query.isLoading) return <CrmDataState state="loading" message="Checking whether it was sent…"/>;
  if (!Array.isArray(query.data?.data)) return <CrmDataState state="unavailable" message="We could not check whether the evidence was sent. Do not send it again yet." onRetry={()=>void query.refetch()}/>;
  return <div className="text-sm space-y-2" role="status">
    {query.data.data.length===0 ? <p className="text-muted-foreground">No evidence has been sent for this chargeback.</p> : query.data.data.map(command=><p key={command.id}>{labels[command.state]??"The status was not recognised. Ask an admin to check."}</p>)}
    <button type="button" className="min-h-11 rounded border px-3" onClick={()=>void query.refetch()}>Refresh status</button>
  </div>;
}
