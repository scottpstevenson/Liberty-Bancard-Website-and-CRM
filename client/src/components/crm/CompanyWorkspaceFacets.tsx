import {OperationsTaskContext} from "./OperationsTaskContext";
import {useState,type ReactNode} from 'react';
import {Link,useLocation,useSearch} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {DataState} from '@/components/ui/data-state';
import {Button} from '@/components/ui/button';
import {Tabs,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {CrmDetailDrawer} from './CrmPresentation';
import {CompanyIdentityRelationships} from './CompanyIdentityRelationships';
const labels={overview:'Overview',activity:'Activity',contacts:'Contacts',opportunities:'Opportunities',marketing:'Marketing',documents:'Documents',accounts:'Merchant accounts',service:'Service'};
type Row={id:number;title:string;subtitle:string;kind:string;contactId:number|null};
type Facet={items:Row[];total:number|null;restricted:boolean};
type Snapshot={steward:string;scope:string;asOf:string;facets:Record<Exclude<keyof typeof labels,'overview'>,Facet>};
export function CompanyWorkspaceFacets({companyId,children}:{companyId:number;children:ReactNode}){
 const search=useSearch(),[path,navigate]=useLocation(),requested=new URLSearchParams(search).get('facet')||'overview';
 const facet=Object.hasOwn(labels,requested)?requested as keyof typeof labels:'overview';
 const [selected,setSelected]=useState<Row|null>(null),[relationships,setRelationships]=useState(false);
 const query=useCrmQuery<Snapshot>({queryKey:[`/api/records/companies/${companyId}/facets`],staleTime:0,retry:false});
 const operationsTask=new URLSearchParams(search).get("operationsTask");
 const current=facet==='overview'?null:query.data?.facets[facet];
 const href=(row:Row)=>row.kind==='contact'?`/dashboard/contacts/${row.id}`:row.kind==='deal'?`/dashboard/pipeline?id=${row.id}`:row.kind==='ticket'?`/dashboard/support-hub?tab=tickets&id=${row.id}`:row.kind==='account'?`/dashboard/boarding?view=mid-registry&midRecord=${row.id}`:null;
 return <section className="min-w-0 space-y-4" data-testid="company-facets">
 <Tabs value={facet} onValueChange={value=>{const p=new URLSearchParams(search);p.set('facet',value);navigate(path+'?'+p,{state:window.history.state});setSelected(null)}}><div className="overflow-auto"><TabsList style={{maxWidth:"none",minWidth:"max-content"}} className="h-auto w-max min-w-full justify-start" aria-label="Company workspace facets">{Object.entries(labels).map(([key,label])=><TabsTrigger className="shrink-0" key={key} value={key} data-testid={`company-facet-${key}`}>{label}</TabsTrigger>)}</TabsList></div></Tabs>
 {operationsTask&&/^[1-9]\d{0,9}$/.test(operationsTask)&&<OperationsTaskContext key={operationsTask} taskId={Number(operationsTask)} companyId={companyId}/>}
 <DataState query={query} source="Company relationships" scope="Authorized company workspace" isEmpty={()=>false} testId="company-facets">
 <p className="text-sm" data-testid="company-workspace-steward">Workspace steward: {query.data?.steward}</p>
 <p className="text-xs text-muted-foreground">{query.data?.scope}</p>
 {facet==='overview'?<><Button variant="outline" onClick={()=>setRelationships(true)} data-testid="company-relationship-drawer">Relationships and unlinked records awaiting review</Button><div className="mt-4 space-y-4">{children}</div></>:current?.restricted?<p role="status">This facet requires management access. Hidden records are not counted.</p>:<><p role="status" data-testid="company-facet-count">{current?.total??'Unavailable'} authorized records</p>{!current?.items.length?<p role="status">No authorized records in this facet.</p>:<ul className="divide-y rounded-lg border">{current.items.map(row=><li key={row.id}><button className="flex min-h-12 w-full flex-col items-start gap-1 p-3 text-left hover:bg-muted" onClick={()=>setSelected(row)} data-testid={`company-related-${row.kind}-${row.id}`}><strong className="break-words">{row.title}</strong><span className="break-words text-sm text-muted-foreground">{row.subtitle}</span></button></li>)}</ul>}</>}
 </DataState>
 <CrmDetailDrawer open={!!selected} onOpenChange={open=>{if(!open)setSelected(null)}} title={selected?.title||'Related record'} description="Read-only company relationship context; opening a record rechecks its own access.">{selected&&<div className="space-y-4"><p className="break-words">{selected.subtitle}</p><p>Relationship: {selected.kind}</p>{href(selected)&&<Link className="inline-flex min-h-11 items-center underline" href={href(selected)!}>Open authorized record</Link>}{selected.contactId&&selected.kind!=='contact'&&<Link className="block min-h-11 underline" href={`/dashboard/contacts/${selected.contactId}`}>Open related contact</Link>}</div>}</CrmDetailDrawer>
 <CrmDetailDrawer open={relationships} onOpenChange={setRelationships} title="Company relationships" description="Explicit reviewed associations and records awaiting review."><CompanyIdentityRelationships companyId={companyId}/></CrmDetailDrawer>
 </section>;
}
