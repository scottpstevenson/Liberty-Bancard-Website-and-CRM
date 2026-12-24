import {useSearch} from "wouter";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {apiRequest} from "@/lib/queryClient";
import {CrmDataState} from "./CrmPresentation";

/** Exact persisted selection, independent of a directory/registry's loaded page. */
export function SearchRecordSelection({type,businessId}:{type:"location"|"mid";businessId?:number}){
 const params=new URLSearchParams(useSearch()),key=type==="location"?"locationId":"midRecord",values=params.getAll(key);
 const valid=values.length===1&&/^[1-9]\d*$/.test(values[0])&&Number(values[0])<=2147483647;
 const url=`/api/search/records/${type}/${valid?values[0]:"invalid"}`+(businessId?`?businessId=${businessId}`:"");
 const query=useCrmQuery<{id:number;type:string;title:string;subtitle:string}>({queryKey:[url],enabled:valid,
  queryFn:async({signal})=>(await apiRequest("GET",url,undefined,undefined,signal)).json(),staleTime:0,retry:false});
 if(!values.length)return null;
 if(!valid)return <CrmDataState state="unavailable" message="This search selection is invalid. No other record was substituted."/>;
 if(query.isError)return <CrmDataState state="unavailable" message="This search record is unavailable or your access changed." onRetry={()=>void query.refetch()}/>;
 if(query.isLoading||query.isFetching||!query.data)return <CrmDataState state="loading" message="Checking the selected search record…"/>;
 return <section className="mb-4 rounded-lg border bg-card p-4" aria-label={`Selected ${type}`} data-testid={`selected-search-${type}`} tabIndex={0}>
  <p className="text-xs font-medium text-muted-foreground">Selected from search · {type==="mid"?"MID registry":"Business location"}</p>
  <h2 className="mt-1 break-words text-lg font-semibold">{query.data.title}</h2>
  <p className="mt-1 break-words text-sm text-muted-foreground">{query.data.subtitle}</p>
 </section>;
}
