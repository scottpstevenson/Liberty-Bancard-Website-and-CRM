import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { milestones, type Milestone } from "@shared/meta-feedback";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

type Snapshot = { stages: Milestone[]; rows: {stage:Milestone; state:string}[] };
export function MetaFeedback({id}:{id:string}) {
  const path = "/api/admin/meta-feedback/"+encodeURIComponent(id);
  const query = useCrmQuery<Snapshot>({queryKey:[path],retry:false,staleTime:0});
  const [stage,setStage]=useState<Milestone|"">("");
  const [time,setTime]=useState("");
  const [verified,setVerified]=useState(false);
  const update=useMutation({
    mutationFn:(body:object)=>apiRequest("POST",path,body),
    onSuccess:()=>{setStage("");setTime("");setVerified(false);void query.refetch();},
  });
  if(query.isError) return <p role="alert">Meta reporting unavailable. <button type="button" onClick={()=>void query.refetch()}>Retry</button></p>;
  if(!query.data) return null;
  const {rows,stages}=query.data;
  if(!rows.length && !stages.length) return null;
  const options=stages.filter(s=>!rows.some(r=>r.stage===s));
  return <section className="space-y-3 text-sm" aria-label="Meta reporting">
    <h3 className="font-semibold">Meta reporting</h3>
    {rows.map(r=><div className="flex items-center justify-between gap-2 flex-wrap" key={r.stage}>
      <span>{milestones[r.stage]} · {r.state}</span>
      {["pending","retry"].includes(r.state)&&<Button type="button" variant="outline" disabled={update.isPending} onClick={()=>update.mutate({stage:r.stage,cancel:true})}>Cancel report</Button>}
    </div>)}
    {options.length>0 && <>
      <label className="block">Verified outcome
        <select className="block w-full rounded-md border bg-background p-2" value={stage} onChange={e=>{setStage(e.target.value as Milestone);setVerified(false);setTime("");}}>
          <option value="">Choose an outcome</option>
          {options.map(s=><option key={s} value={s}>{milestones[s]}</option>)}
        </select>
      </label>
      {stage && <>
        <label className="block">When it happened (local time, past seven days)
          <input type="datetime-local" className="block w-full min-w-0 rounded-md border bg-background p-2" value={time} onChange={e=>{setTime(e.target.value);setVerified(false);}}/>
        </label>
        <label className="block"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I verified this outcome and permission to share the Meta lead ID, outcome and time with Meta.</label>
        <Button type="button" disabled={!verified||!time||update.isPending||!Number.isFinite(Date.parse(time))||Date.parse(time)>Date.now()||Date.now()-Date.parse(time)>=7*86400000} onClick={()=>update.mutate({stage,occurred:new Date(time).toISOString(),verified,cancel:false})}>Queue for Meta</Button>
      </>}
    </>}
    {update.isError&&<p role="alert">Update failed. Refresh and check permission, lead status and the seven-day reporting window.</p>}
  </section>;
}
