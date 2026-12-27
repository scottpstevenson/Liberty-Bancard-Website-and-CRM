import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { milestones, type Milestone } from "@shared/meta-feedback";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

const blockedMessages = {
  review_disabled: "Meta outcome reporting is off. Nothing will be sent.",
  approval_required: "The contact and deal need approval before you can report an outcome. Approving the lead does not send a conversion.",
  ineligible: "This submission is not eligible for reporting. Check the original lead, linked records and contact preferences.",
  no_stages: "No outcomes are enabled for this Meta account.",
};
type Snapshot = {
  stages: Milestone[];
  rows: {stage:Milestone; state:string}[];
  blocked?: keyof typeof blockedMessages;
  deliveryPaused?: boolean;
  automation?: {enabled:boolean;sharing:boolean;canRevoke:boolean;qualified:boolean};
};
const pending = (row: Snapshot["rows"][number]) => row.state === "pending" || row.state === "retry";
export function MetaFeedback({id}:{id:string}) {
  const path = "/api/admin/meta-feedback/"+encodeURIComponent(id);
  const query = useCrmQuery<Snapshot>({
    queryKey:[path], retry:false, staleTime:0,
    refetchInterval: query => query.state.data?.rows.some(pending) || query.state.data?.automation?.sharing ? 15_000 : false,
  });
  const [stage,setStage]=useState<Milestone|"">("");
  const [time,setTime]=useState("");
  const [verified,setVerified]=useState(false);
  const update=useMutation({
    mutationFn:(body:object)=>apiRequest("POST",path,body),
    onSuccess:()=>{setStage("");setTime("");setVerified(false);void query.refetch();},
  });
  if(query.isError) return <p role="alert">Meta reporting unavailable. <button type="button" onClick={()=>void query.refetch()}>Retry</button></p>;
  if(!query.data) return null;
  const {rows,stages,blocked,deliveryPaused,automation}=query.data;
  if(!rows.length && !stages.length && !blocked) return null;
  const options=stages.filter(s=>!rows.some(r=>r.stage===s));
  return <section className="space-y-3 text-sm" aria-label="Meta reporting">
    <h3 className="font-semibold">Meta reporting</h3>
    {blocked && <p className="text-muted-foreground" role="status">{blockedMessages[blocked]}</p>}
    {deliveryPaused && (options.length > 0 || rows.some(pending)) &&
      <p role="status">Automatic delivery is paused. Queued outcomes can be sent when delivery resumes, within seven days of the outcome.</p>}
    {automation && (automation.canRevoke || automation.qualified || stages.length>0) && <div className="space-y-2 rounded-md border p-3">
      <p className="font-medium">Automatic reporting {automation.enabled && automation.sharing && !blocked ? (deliveryPaused ? "paused" : "on") : "off"}</p>
      {automation.enabled && !!stages.length && <p>Report future “We spoke” calls, verified replies and sales qualification once per outcome. Only the Meta lead ID, milestone and time are shared.</p>}
      <div className="flex flex-wrap gap-2">
        {automation.canRevoke ? <Button type="button" variant="outline" disabled={update.isPending}
          onClick={()=>update.mutate({action:"revoke"})}>Stop automatic reporting</Button> :
          automation.enabled && !!stages.length && <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal"
            disabled={update.isPending} onClick={()=>update.mutate({action:"grant"})}>I verified permission · Enable reporting</Button>}
        {automation.qualified ? <Button type="button" variant="outline" disabled={update.isPending}
          onClick={()=>update.mutate({action:"unqualify"})}>Qualified · Undo</Button> :
          automation.enabled && !!stages.length && <Button type="button" disabled={update.isPending}
            onClick={()=>update.mutate({action:"qualify"})}>Mark qualified</Button>}
      </div>
      {automation.qualified && <p role="status">Deal marked qualified. Undo cannot recall a sent report.</p>}
      {!automation.sharing && !!stages.length && <p>Qualification stays in Liberty while automatic reporting is off.</p>}
    </div>}
    {rows.map(r=><div className="flex items-center justify-between gap-2 flex-wrap" key={r.stage}>
      <span>{milestones[r.stage]} · {r.state}
        {["cancelled","blocked","failed"].includes(r.state) && " · No further reports for this outcome"}
      </span>
      {pending(r)&&<Button type="button" variant="outline" disabled={update.isPending} onClick={()=>update.mutate({stage:r.stage,cancel:true})}>Cancel report</Button>}
    </div>)}
    {options.length>0 && <details open={!automation?.sharing} className="space-y-2">
      <summary className="cursor-pointer font-medium">Report an outcome manually</summary>
      <label className="block">Verified outcome
        <select className="block w-full rounded-md border bg-background p-2" value={stage} onChange={e=>{setStage(e.target.value as Milestone);setVerified(false);setTime("");}}>
          <option value="">Choose an outcome</option>
          {options.map(s=><option key={s} value={s}>{milestones[s]}</option>)}
        </select>
      </label>
      {stage && options.includes(stage) && <>
        <label className="block">When it happened (local time, past seven days)
          <input type="datetime-local" className="block w-full min-w-0 rounded-md border bg-background p-2" value={time} onChange={e=>{setTime(e.target.value);setVerified(false);}}/>
        </label>
        <label className="block"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I verified this outcome and permission to share the Meta lead ID, outcome and time with Meta.</label>
        <Button type="button" disabled={!verified||!time||update.isPending||!Number.isFinite(Date.parse(time))||Date.parse(time)>Date.now()||Date.now()-Date.parse(time)>=7*86400000} onClick={()=>update.mutate({stage,occurred:new Date(time).toISOString(),verified,cancel:false})}>Queue for Meta</Button>
      </>}
    </details>}
    {update.isError&&<p role="alert">Update failed. Refresh and check permission, lead status and the seven-day reporting window.</p>}
  </section>;
}
