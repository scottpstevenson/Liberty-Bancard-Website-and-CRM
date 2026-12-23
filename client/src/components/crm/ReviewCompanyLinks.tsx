import {safeWorkReturn} from "@shared/task-evidence";
import { Link,useSearch } from "wouter";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { Button } from "@/components/ui/button";

/** A statement belongs to its recorded opportunity. Never infer a company
 * from display names, email matches or the first account on a contact. */
export function ReviewCompanyLinks({dealId,contactId}:{dealId:number;contactId:number}) {
  const search=useSearch(),workReturn=safeWorkReturn(new URLSearchParams(search).get("workReturn"));
  const taskId=workReturn?new URL(workReturn,"https://local.invalid").searchParams.get("taskId"):null;
  const taskContext=taskId&&/^[1-9]\d{0,9}$/.test(taskId)?"&operationsTask="+taskId:"";
  const company = useCrmQuery<{id:number;name:string}|null>({
    queryKey:["/api/deals",dealId,"statement-company",contactId],
    staleTime:0, gcTime:0, retry:false,
    queryFn:async({signal})=>{
      const read=async(url:string)=>{
        const response=await fetch(url,{signal,credentials:"include",cache:"no-store"});
        if(!response.ok)throw new Error("Linked record unavailable");
        return response.json();
      };
      const deal=await read("/api/deals/"+dealId);
      if(deal.id!==dealId || deal.contactId!==contactId || deal.archivedAt || !Number.isSafeInteger(deal.companyId) || deal.companyId<1)return null;
      const row=await read("/api/companies/"+deal.companyId);
      if(row.id!==deal.companyId || row.localState!=="active")return null;
      return {id:row.id,name:row.legalName||row.dba||"Company #"+row.id};
    },
  });
  if(company.isError)return <div role="alert" className="text-sm">Company link unavailable. <Button variant="outline" onClick={()=>void company.refetch()}>Retry</Button></div>;
  if(company.isFetching)return <p role="status" className="text-sm">Checking company link…</p>;
  if(!company.data)return <p className="text-sm">No verified active company on this opportunity.</p>;
  const base="/dashboard/companies/"+company.data.id;
  return <nav aria-label="Statement company" className="flex flex-wrap items-center gap-x-4 text-sm text-primary underline underline-offset-4 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
    <Link href={base} data-testid="statement-company">{company.data.name}</Link>
    <Link href={base+"?facet=accounts"+taskContext} data-testid="statement-company-accounts">Merchant accounts</Link>
    <Link href={base+"?facet=service"+taskContext} data-testid="statement-company-service">Service cases</Link>
  </nav>;
}
