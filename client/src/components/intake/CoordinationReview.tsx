import { Link as DashboardLink } from "wouter";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { Button } from "@/components/ui/button";

type Example = { name:string; receipt:string; contact:number|null };
type Entry = Example & {
  received:string; domain:string|null; reviewed:boolean; reviewedAt:string|null;
  hosts:string[]; dnsChecked:string|null;
  matches:{label:string;count:number;examples:Example[]}[];
  facts:{reportedSource?:string;latestSource?:string;latestMedium?:string;latestCampaign?:string;storageMissing?:boolean;via:string;collection?:string;category?:string;os?:string;browser?:string;source?:string;medium?:string;
    campaign?:string;landing?:string;referrer?:string;googleClick?:boolean;metaClick?:boolean;microsoftClick?:boolean};
};
const key="/api/intake-center/coordination";
function RecordLink({row}:{row:Example}) {
  return row.contact ? <DashboardLink className="underline" href={`/dashboard/contacts/${row.contact}`}>{row.name}</DashboardLink> : <span>{row.name}</span>;
}
export function CoordinationReview(){
  const [open,setOpen]=useState(false);
  const [view,setView]=useState("pending");
  const [limit,setLimit]=useState(20);
  const read=useCrmQuery<Entry[]>({queryKey:[key],enabled:open,staleTime:0});
  const update=useMutation({
    mutationFn:(body:{receipt:string;reviewed:boolean})=>apiRequest("POST",key,body),
    onSuccess:()=>queryClient.invalidateQueries({queryKey:[key]})
  });
  const probe=useMutation({
    mutationFn:async()=>{
      // Synthetic attribution only. Never read or persist the staff member's visit.
      const sample={consent:true,source:"liberty_check",medium:"diagnostic",campaign:"review_queue"};
      const response=await apiRequest("GET",key+"/check",undefined,{"X-Liberty-Visit":encodeURIComponent(JSON.stringify(sample))});
      return response.json() as Promise<{via:string;proxyConfigured:boolean;device:string;sourceReceived:boolean}>;
    }
  });
  const rows=read.data?.filter(row=>view==="all" || (view==="reviewed"?row.reviewed:!row.reviewed && row.matches.length));
  return <details onToggle={e=>setOpen(e.currentTarget.open)} className="rounded-lg border bg-card px-4">
    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Coordinated application review</summary>
    <p className="my-3 text-sm text-muted-foreground">Last 90 days · Shared hosting and networks can be unrelated. Review only records a decision here. It never rejects a lead or sends a message.</p>
    <Button type="button" variant="outline" className="mr-2" disabled={probe.isPending} onClick={()=>probe.mutate()}>Check this browser</Button>
    {probe.isError && <p role="alert">Browser check failed.</p>}
    {probe.data && <p role="status" className="my-2 text-sm">This request only · IP {probe.data.via}{!probe.data.proxyConfigured && " (proxy path unset)"} · {probe.data.device} · Sample campaign {probe.data.sourceReceived?"received":"missing"} · No submission created</p>}
    <select aria-label="Review queue" className="min-h-11 rounded-md border bg-background px-3 text-base sm:min-h-9 sm:text-sm" value={view} onChange={e=>{setView(e.target.value);setLimit(20)}}>
      <option value="pending">Matches needing review</option><option value="reviewed">Reviewed</option><option value="all">All submission diagnostics</option>
    </select>
    {read.isError ? <p role="alert">Could not load diagnostics. <button className="underline" onClick={()=>read.refetch()}>Retry</button></p> :
      !rows ? <p>Loading…</p> : <p className="py-2 text-sm">{plural(rows.length, "record")}</p>}
    {update.isError && <p role="alert">Review could not be saved.</p>}
    {rows?.slice(0,limit).map(row=>{
      const f=row.facts;
      const source=[f.source,f.medium,f.campaign].filter(Boolean).join(" · ");
      const latest=[f.latestSource,f.latestMedium,f.latestCampaign].filter(Boolean).join(" · ");
      const signals=[f.googleClick&&"Google",f.metaClick&&"Meta",f.microsoftClick&&"Microsoft"].filter(Boolean).join(", ");
      return <article key={row.receipt} className="space-y-2 break-words border-t py-4 text-sm">
        <h3 className="font-semibold"><RecordLink row={row}/> · {formatBusinessDateTime(row.received)}</h3>
        <p title={row.receipt}>Ref {row.receipt.slice(0, 8).toUpperCase()} · {row.domain || "Domain unknown"} · {row.hosts.join(", ") || (row.dnsChecked?"No public address found":"Hosting unknown")}</p>
        {row.matches.map(m=><p key={m.label}><strong>{m.label} ({m.count})</strong> {m.examples.map(x=><span key={x.receipt}> · <RecordLink row={x}/></span>)}</p>)}
        <p>Attribution · {f.collection || "Collection status unavailable"}</p>
        <p>Visitor IP · {f.via} | Device · {[f.category,f.os,f.browser].filter(Boolean).join(" / ") || "Unknown"}</p>
        <p>First tagged campaign · {source||"Unknown"}</p>
        {latest && <p>Latest tagged campaign · {latest}</p>}
        {signals && <p>Click signals · {signals} (paid source unverified)</p>}
        {f.reportedSource && <p>Visitor reported · {f.reportedSource} (self-reported)</p>}
        <p>Referrer · {f.referrer||"Unknown"} | Landing · {f.landing||"Unknown"}</p>
        {row.reviewedAt && <p>Last reviewed {formatBusinessDateTime(row.reviewedAt)}</p>}
        {(row.matches.length>0 || row.reviewed) && <Button size="sm" variant="outline" disabled={update.isPending} onClick={()=>update.mutate({receipt:row.receipt,reviewed:!row.reviewed})}>{row.reviewed?"Reopen":"Mark reviewed"}</Button>}
      </article>;
    })}
    {rows && rows.length>limit && <Button variant="outline" onClick={()=>setLimit(limit+20)}>Show more</Button>}
    <div className="pb-4" />
  </details>;
}
