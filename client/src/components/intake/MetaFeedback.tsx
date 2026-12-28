import { useMutation } from "@tanstack/react-query";
import { Check, CircleDashed, LockKeyhole, Radio, X } from "lucide-react";
import { milestones, type Milestone } from "@shared/meta-feedback";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

const choices = [
  {action:"working", label:"Still Working", Icon:CircleDashed},
  {action:"qualify", label:"Qualified", Icon:Check},
  {action:"disqualify", label:"Disqualified", Icon:X},
] as const;
const blockedMessages = {
  review_disabled: "Meta reporting is off.",
  approval_required: "The contact and deal need approval before you can classify this lead.",
  ineligible: "Check the linked records and contact preferences. Reporting is on hold.",
  no_stages: "No outcomes are enabled for this Meta account.",
};
type Snapshot = {
  stages: Milestone[];
  rows: {stage:Milestone; state:string}[];
  blocked?: keyof typeof blockedMessages;
  deliveryPaused?: boolean;
  automation?: {
    enabled:boolean; sharing:boolean; canRevoke:boolean; stopped:boolean; canClassify:boolean;
    quality:typeof choices[number]["action"]; volume:string|null; permissionAt?:string;
  };
};
const pending = (row: Snapshot["rows"][number]) => row.state === "pending" || row.state === "retry";

export function MetaFeedback({id}:{id:string}) {
  const path = "/api/admin/meta-feedback/"+encodeURIComponent(id);
  const query = useCrmQuery<Snapshot>({
    queryKey:[path], retry:false, staleTime:0,
    refetchInterval: q => q.state.data?.rows.some(pending) || q.state.data?.automation?.sharing ? 15_000 : q.state.data?.automation?.canRevoke ? 60_000 : false,
  });
  const update=useMutation({
    mutationFn:(body:object)=>apiRequest("POST",path,body),
    onSuccess:async()=>{await query.refetch();},
  });
  if(query.isError) return <p role="alert">Lead quality unavailable. <button type="button" onClick={()=>void query.refetch()}>Retry</button></p>;
  if(!query.data) return null;
  const {rows,stages,blocked,deliveryPaused,automation:a}=query.data;
  if(!rows.length && !stages.length && !blocked) return null;
  const sharing=a?.sharing && a.enabled && !blocked && !deliveryPaused && a.quality!=="disqualify";
  const StatusIcon=sharing ? Radio : LockKeyhole;
  return <section className="min-w-0 overflow-hidden rounded-xl border bg-card text-sm text-card-foreground" aria-label="Lead quality">
    {a?.canClassify && <div className="@container/quality space-y-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold tracking-tight">Lead quality</h3>
        {a.volume && <p className="text-xs text-muted-foreground">Monthly card volume · <span className="font-medium text-foreground">{a.volume}</span></p>}
      </div>
      <div role="group" aria-label="Sales assessment" className="grid grid-cols-1 gap-1 rounded-lg bg-muted p-1 @min-[19rem]/quality:grid-cols-3">
        {choices.map(({action,label,Icon})=>{
          const selected=action===a.quality;
          return <Button key={action} type="button" variant={selected?"default":"ghost"}
            className="h-auto min-h-11 min-w-0 gap-1.5 whitespace-normal px-1 py-2 text-[13px] leading-tight @min-[19rem]/quality:flex-col @min-[24rem]/quality:flex-row"
            aria-pressed={selected} disabled={update.isPending}
            onClick={()=>{if(!selected)update.mutate({action});}}>
            <Icon aria-hidden className="size-4 shrink-0"/>{label}
          </Button>;
        })}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground" role="status">
        {update.isPending ? "Saving…" : a.quality==="qualify" ? "Qualified for sales follow-up." :
          a.quality==="disqualify" ? "Disqualified. Further reporting is on hold." :
          "Choose Qualified when a real business is interested in processing."}
        {rows.some(r=>r.state==="sent") && " Changing quality cannot recall a sent report."}
      </p>
    </div>}
    <div className="space-y-2 border-t bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 font-medium text-foreground"><StatusIcon className="size-4" aria-hidden/>
          {sharing ? "Meta reporting on" : a?.sharing ? "Meta reporting paused" : "Private to Liberty"}
        </h4>

      </div>
      {blocked ? <p role="status">{blockedMessages[blocked]}</p> : !a?.sharing ?
        <p>{a?.stopped ? "Reporting blocked." : "No active reporting permission."} Lead quality stays in Liberty.</p> :
        <p>Form opt-in recorded{a.permissionAt ? " "+new Date(a.permissionAt).toLocaleDateString("en-US") : ""}. {sharing ?
          "Only verified conversations and qualifications are reported. Card volume stays private." :
          "No updates will be sent while paused."}</p>}
      {a?.canRevoke && <details>
        <summary className="cursor-pointer py-2 font-medium text-foreground">Privacy controls</summary>
        <p className="mb-2">If this person opts out, permanently block further reports for this request. Their quote is unaffected.</p>
        <Button type="button" variant="outline" className="min-h-11 text-xs" disabled={update.isPending}
          onClick={()=>update.mutate({action:"revoke"})}>{a.sharing ? "Stop reporting" : "Block future reporting"}</Button>
      </details>}
      {rows.map(r=><div className="flex flex-wrap items-center justify-between gap-2" key={r.stage}>
        <span>{milestones[r.stage]} · {r.state==="sent" ? "Received by Meta" : r.state}</span>
        {pending(r)&&<Button type="button" variant="outline" className="min-h-11 text-xs" disabled={update.isPending}
          onClick={()=>update.mutate({stage:r.stage,cancel:true})}>Cancel report</Button>}
      </div>)}
      {update.isError&&<p role="alert" className="text-destructive">Couldn’t save this change. <button type="button" className="underline" onClick={()=>void query.refetch()}>Refresh lead</button></p>}
    </div>
  </section>;
}
