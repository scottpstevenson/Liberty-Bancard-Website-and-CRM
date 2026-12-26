import {useQuery,useMutation} from "@tanstack/react-query";
import {formatBusinessDate} from "@shared/crm-format";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {Skeleton} from "@/components/ui/skeleton";
import {ReadProblem} from "@/components/crm/ReadAge";

const base="/api/admin/crm-directory";
const fmt=(n:number)=>n.toLocaleString("en-US");
export const coverageLabels:Record<string,string>={missing:"No email",unvalidated:"Unvalidated",stale:"Validation expired",current:"Recently validated",unusable:"Unusable format or address",other:"Other validation result"};
export const domainLabels:Record<string,string>={ok:"Mail server listed",a_only:"Address record only",dead_domain:"No mail route",dns_indeterminate:"DNS inconclusive"};
type Coverage=Record<"missing"|"unvalidated"|"stale"|"current"|"unusable"|"other"|"total",number>&{
  screening?:{total:number;domains:number;checkedAt:string;ok:number;a_only:number;dead_domain:number;dns_indeterminate:number}
};
/** How many contacts have a usable email, and the one-off import of an approved domain screening. */
export function EmailCoveragePanel(){
  const url=base+"/email-coverage";
  const query=useQuery<Coverage>({queryKey:[url],staleTime:60000,retry:false,refetchOnWindowFocus:false,
    queryFn:async()=> (await apiRequest("GET",url)).json()});
  const save=useMutation({mutationFn:async(file:File)=>{
    if(file.size>70000) throw Error("Unexpected file");
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary="";
    for(const byte of bytes) binary+=String.fromCharCode(byte);
    await apiRequest("POST",url,{archive:btoa(binary)});
  },onSuccess:()=>{void queryClient.invalidateQueries({queryKey:[base+"/merchants"]});return query.refetch();}});
  const d=query.data;
  if(!d) return query.isError?<ReadProblem error={query.error} subject="Email coverage" onRetry={()=>void query.refetch()} retrying={query.isFetching}/>:<Skeleton className="h-20 w-full"/>;
  const audit=d.screening;
  return <section aria-label="Email coverage" className="space-y-3 text-sm">
    <h3 className="font-semibold">{fmt(d.total)} contacts are ready by phone alone</h3>
    <p className="text-muted-foreground">All regions and industries, independent of list filters. Being ready by phone does not mean you may email them.</p>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{(["unvalidated","missing","stale","unusable","other","current"] as const).map(k=>
      <div key={k}><dt className="text-muted-foreground">{coverageLabels[k]}</dt><dd className="text-lg font-semibold tabular-nums">{fmt(d[k])}</dd></div>)}</dl>
    {audit?<div className="space-y-2 border-t pt-3">
      <h3 className="font-medium">Email domains checked {formatBusinessDate(audit.checkedAt)}: {fmt(audit.total)} contacts across {fmt(audit.domains)} domains</h3>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">{(["ok","a_only","dead_domain","dns_indeterminate"] as const).map(k=>
        <div key={k}><dt className="text-muted-foreground">{domainLabels[k]}</dt><dd className="font-semibold tabular-nums">{fmt(audit[k])}</dd></div>)}</dl>
      <p className="text-muted-foreground">These counts reflect the screened group on that date. A mail server does not confirm individual mailboxes.</p>
    </div>:<div><label>Import approved domain screening <input type="file" accept=".gz" disabled={save.isPending} onChange={e=>{const file=e.target.files?.[0];if(file)save.mutate(file);e.target.value="";}}/></label>
      {save.isError&&<p role="alert">Could not confirm the import. Check the file and contact selection.</p>}</div>}
  </section>;
}
