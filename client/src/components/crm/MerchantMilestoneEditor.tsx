import {useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
type Milestone={profileId:number;version:number;milestone:string|null;equipment:string|null;tracking:string|null;contactName:string|null;contactEmail:string|null};
export function MerchantMilestoneEditor({contactId}:{contactId:number}){
 const request=useOperationsRequest(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const path=`/api/operations/merchant-milestones?contactId=${contactId}`,q=useCrmQuery<Milestone>({queryKey:[path],enabled:open});
 useOperationsScopeReset(()=>{setOpen(false);setError("");setBusy(false)});
 async function save(form:HTMLFormElement){if(!q.data||busy)return;setBusy(true);setError("");const f=new FormData(form);try{
  await request("PUT",`/api/operations/merchant-milestones/${q.data.profileId}`,{expectedVersion:q.data.version,milestone:f.get("milestone"),equipment:f.get("equipment")||null,tracking:f.get("tracking")||null,contactName:f.get("contactName")||null,contactEmail:f.get("contactEmail")||null});
  await queryClient.invalidateQueries({queryKey:[path]});await queryClient.invalidateQueries({queryKey:["/api/merchant-portal/service-home"]});setOpen(false);
 }catch(e){setError(e instanceof Error?e.message:"Milestone could not be confirmed. Your fields are retained.")}finally{setBusy(false)}}
 return <><Button size="sm" variant="outline" onClick={()=>setOpen(true)}>Merchant milestone</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Merchant-visible milestone</DialogTitle><DialogDescription>This status appears on the merchant landing page. Saving sends no email.</DialogDescription></DialogHeader>{q.isError?<p role="alert">{q.error.message} <Button onClick={()=>q.refetch()}>Retry</Button></p>:!q.data?<p role="status">Loading milestone…</p>:<form key={q.data.version} className="space-y-3" onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>{([["milestone","Next milestone"],["equipment","Equipment"],["tracking","Tracking reference"],["contactName","Contact person"],["contactEmail","Contact email"]] as const).map(([name,label])=><label className="block text-sm" key={name}>{label}<Input name={name} required={name==="milestone"} type={name==="contactEmail"?"email":"text"} maxLength={name==="contactName"?180:300} defaultValue={q.data![name]??""}/></label>)}{error&&<p role="alert">{error}</p>}<div className="flex gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button><Button disabled={busy}>{busy?"Saving…":"Save merchant status"}</Button></div></form>}</DialogContent></Dialog></>;
}
