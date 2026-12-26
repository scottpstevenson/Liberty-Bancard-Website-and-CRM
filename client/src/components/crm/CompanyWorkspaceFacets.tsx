import {OperationsTaskContext} from "./OperationsTaskContext";
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Link,useLocation,useSearch} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {DataState} from '@/components/ui/data-state';
import {Button} from '@/components/ui/button';
import {Skeleton} from '@/components/ui/skeleton';
import {Tabs,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {formatBusinessDateTime,plural} from '@shared/crm-format';
import {CrmDetailDrawer} from './CrmPresentation';
import {companyChangeLabel} from '@/lib/company-changes';
import {linkedRecordFacts,linkedRecordName} from '@/lib/record-text';
import {useAuth} from '@/hooks/use-auth';
import {CompanyIdentityRelationships} from './CompanyIdentityRelationships';
const labels={overview:'Overview',activity:'Changes',contacts:'Contacts',opportunities:'Deals',marketing:'Outreach',documents:'Documents',accounts:'Merchant accounts',service:'Tickets'};
/** The server gives these lists to managers and administrators only, so nobody else is offered the tab. */
const managerLists=new Set<string>(['marketing','documents','accounts','service']);
const nouns:Record<Name,[string,string]>={activity:['change','changes'],contacts:['contact','contacts'],opportunities:['deal','deals'],marketing:['email or text series','email or text series'],documents:['document','documents'],accounts:['merchant account','merchant accounts'],service:['ticket','tickets']};
type Name=Exclude<keyof typeof labels,'overview'>;
type Row={id:number;title:string;subtitle?:string;kind:string;contactId:number|null;occurredAt?:string|null};
type Facet={items:Row[];total:number|null;restricted:boolean};
type Snapshot={pageSize?:number;facets:Partial<Record<Name,Facet>>};
const titleOf=(row:Row)=>row.kind==='activity'?companyChangeLabel(row.title):linkedRecordName(row.title);
export function CompanyWorkspaceFacets({companyId,children}:{companyId:number;children:(related:ReactNode)=>ReactNode}){
 const search=useSearch(),[path,navigate]=useLocation(),params=new URLSearchParams(search),requested=params.get('facet')||'overview';
 const facet=(Object.hasOwn(labels,requested)?requested:'overview') as keyof typeof labels,name=facet==='overview'?null:facet;
 const {user}=useAuth(),manages=user?.role==='admin'||user?.role==='manager';
 const offset=Math.max(0,Math.min(100000,Math.floor(Number(params.get('facetOffset')))||0));
 const [selected,setSelected]=useState<Row|null>(null),[relationships,setRelationships]=useState(false);
 const key=`/api/records/companies/${companyId}/facets`;
 // The first read holds page one of every list; later pages read only the open list.
 const query=useCrmQuery<Snapshot>({queryKey:[key],staleTime:0,retry:false});
 const later=useCrmQuery<Snapshot>({queryKey:[key,name,offset],enabled:!!name&&offset>0,staleTime:0,retry:false,queryFn:async({signal})=>(await apiRequest('GET',`${key}?facet=${name}&offset=${offset}`,undefined,undefined,signal)).json()});
 const shown=offset>0?later:query,current=name?shown.data?.facets[name]:null,size=shown.data?.pageSize??25,total=current?.total??0;
 const operationsTask=params.get("operationsTask");
 const move=(changes:Record<string,string|null>)=>{const p=new URLSearchParams(search);for(const [k,v] of Object.entries(changes))v?p.set(k,v):p.delete(k);navigate(path+'?'+p,{state:window.history.state});setSelected(null)};
 const href=(row:Row)=>row.kind==='contact'?`/dashboard/contacts/${row.id}`:row.kind==='deal'?`/dashboard/pipeline?id=${row.id}`:row.kind==='ticket'?`/dashboard/support-hub?tab=tickets&id=${row.id}`:row.kind==='account'?`/dashboard/boarding?view=mid-registry&midRecord=${row.id}`:null;
 const detail=(row:Row)=>row.occurredAt?formatBusinessDateTime(row.occurredAt):row.subtitle&&linkedRecordFacts(row.subtitle);
 // On a phone the open section can sit past the edge of the strip; bring it into view without moving the page.
 const strip=useRef<HTMLDivElement>(null);
 useEffect(()=>{const box=strip.current,tab=box?.querySelector<HTMLElement>('[data-state=active]');if(box&&tab)box.scrollLeft+=tab.getBoundingClientRect().left-box.getBoundingClientRect().left-(box.clientWidth-tab.offsetWidth)/2},[facet]);
 return <section className="min-w-0 space-y-4" data-testid="company-facets">
 <Tabs value={facet} onValueChange={value=>move({facet:value,facetOffset:null})}><div ref={strip} className="overflow-x-auto"><TabsList style={{maxWidth:"none",minWidth:"max-content"}} className="h-auto w-max min-w-full justify-start" aria-label="Company sections">{Object.entries(labels).filter(([value])=>manages||!managerLists.has(value)).map(([value,label])=><TabsTrigger className="min-h-11 shrink-0" key={value} value={value} data-testid={`company-facet-${value}`}>{label}</TabsTrigger>)}</TabsList></div></Tabs>
 {operationsTask&&/^[1-9]\d{0,9}$/.test(operationsTask)&&<OperationsTaskContext key={operationsTask} taskId={Number(operationsTask)} companyId={companyId}/>}
 {!name?children(<Button variant="outline" className="min-h-11 w-full" onClick={()=>setRelationships(true)} data-testid="company-relationship-drawer">Locations and related companies</Button>)
  :<DataState query={shown} source="Company records" scope="This company" isEmpty={()=>false} testId="company-facets">
   {later.isLoading&&offset>0?<div role="status" className="space-y-2"><span className="sr-only">Loading {labels[name].toLowerCase()}</span>{[1,2,3].map(n=><Skeleton key={n} className="h-14 w-full"/>)}</div>
   :current?.restricted?<p role="status" className="rounded-lg border p-4 text-sm">Only managers and administrators can open a company's {labels[name].toLowerCase()}. Ask your manager if you need something from it.</p>
   :!current?<p role="status" className="text-sm">This list could not be loaded.</p>
   :<div className="space-y-3"><p role="status" className={total?"text-sm text-muted-foreground":"sr-only"} data-testid="company-facet-count">{total>size?`${(offset+1).toLocaleString('en-US')} to ${(offset+current.items.length).toLocaleString('en-US')} of `:''}{plural(total,...nouns[name])}</p>
    {!current.items.length?<p role="status" className="rounded-lg border p-4 text-sm">{offset?'No more rows on this page.':name==='activity'?'No changes recorded yet.':`No ${nouns[name][1]} you can open are linked to this company.`}</p>
    :<ul className="divide-y rounded-lg border bg-card">{current.items.map(row=>{const to=href(row),body=<><span className="block max-w-full truncate font-medium" title={titleOf(row)}>{titleOf(row)}</span>{detail(row)&&<span className="block max-w-full truncate text-xs text-muted-foreground max-md:text-sm">{detail(row)}</span>}</>;
     // A row with its own page opens it; the rest show what is recorded.
     return <li key={row.id}>{to?<Link href={to} className="flex min-h-14 w-full min-w-0 flex-col justify-center px-3 py-1.5 text-sm hover:bg-muted" data-testid={`company-related-${row.kind}-${row.id}`}>{body}</Link>:<button type="button" className="flex min-h-14 w-full min-w-0 flex-col justify-center px-3 py-1.5 text-left text-sm hover:bg-muted" onClick={()=>setSelected(row)} data-testid={`company-related-${row.kind}-${row.id}`}>{body}</button>}</li>})}</ul>}
    {(total>size||offset>0)&&<nav aria-label={`${labels[name]} pages`} className="flex justify-end gap-2"><Button variant="outline" className="min-h-11" disabled={offset===0} onClick={()=>move({facetOffset:offset>size?String(offset-size):null})}>Previous</Button><Button variant="outline" className="min-h-11" disabled={offset+size>=total} onClick={()=>move({facetOffset:String(offset+size)})}>Next</Button></nav>}</div>}
  </DataState>}
 <CrmDetailDrawer open={!!selected} onOpenChange={open=>{if(!open)setSelected(null)}} title={selected?titleOf(selected):'Linked record'}>{selected&&<div className="space-y-4 text-sm"><p className="break-words">{detail(selected)}</p>{selected.contactId&&<Link className="inline-flex min-h-11 items-center underline" href={`/dashboard/contacts/${selected.contactId}`}>Open contact</Link>}</div>}</CrmDetailDrawer>
 <CrmDetailDrawer open={relationships} onOpenChange={setRelationships} title="Locations and related companies" description="Only links a person has checked are shown as confirmed."><CompanyIdentityRelationships companyId={companyId}/></CrmDetailDrawer>
 </section>;
}
