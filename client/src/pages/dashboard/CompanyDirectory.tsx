import {useEffect,useState} from 'react';
import {Link,useLocation} from 'wouter';
import {Search,SlidersHorizontal} from 'lucide-react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {companyOrigin} from '@/lib/company-return';
import {apiRequest} from '@/lib/queryClient';
import {CompanyOwnerDrawer,type OwnedCompany} from '@/components/crm/CompanyOwnerDrawer';
import {CrmPage,CrmPageHeader,CrmDataState} from '@/components/crm/CrmPresentation';
import {MasterRetentionArchive} from '@/components/crm/MasterRetentionArchive';
import {RecordChangeDrawer,type MasterAction} from '@/components/crm/RecordChangeActions';
import {Line,RecordTable,type RecordColumn} from '@/components/crm/RecordTable';
import {RowMenu} from '@/components/crm/RowMenu';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {DropdownMenuItem,DropdownMenuSeparator} from '@/components/ui/dropdown-menu';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {Skeleton} from '@/components/ui/skeleton';
import {formatBusinessDate,formatPhone,plural} from '@shared/crm-format';
type Contact={id:number;name:string|null;phone:string|null;email:string|null};
type Item={id:number;legalName:string;dba:string|null;recordClass:string;localState?:'active'|'archived'|'trashed';editVersion:number;ownerId:string|null;workspaceSteward:string|null;mainContact?:Contact|null;contactCount:number;openOpportunities:number;lifecycleStage:string|null;lastCommunicationAt:string|null;nextAction:string|null};
type Page={items:Item[];total:number;testMatches?:number;scope?:{active:number;archived:number;trashed:number}|null;nextCursor:number|null;countScope:string};
const states={active:'Active',archived:'Archived',all:'Active and archived'} as const,owners={all:'All owners',mine:'Owned by me',none:'No owner'} as const;
const none=(text:string)=><span className="block truncate text-muted-foreground">{text}</span>;
const columns:RecordColumn<Item>[]=[
 {key:'company',label:'Company',name:'Company',width:'24%',cell:c=><><Link state={companyOrigin()} href={`/dashboard/companies/${c.id}`} title={c.legalName} className="block truncate font-medium hover:underline max-md:whitespace-normal max-md:break-words">{c.legalName}</Link>{(c.dba||c.localState==='archived'||c.recordClass!=='production')&&<Line muted>{[c.dba&&`DBA ${c.dba}`,c.localState==='archived'&&'Archived',c.recordClass==='unknown'?'Not classified yet':c.recordClass!=='production'&&'Test record'].filter(Boolean).join(', ')}</Line>}</>},
 {key:'owner',wideOnly:true,label:'Owner',name:'Owner',width:'14%',cell:c=><Line>{c.workspaceSteward??none('No owner')}</Line>},
 {key:'contact',label:'Main contact',name:'Main contact',width:'18%',cardHidden:c=>!c.mainContact,cell:c=>c.mainContact?<><Line>{c.mainContact.name??'Name not recorded'}</Line>{c.mainContact.phone&&<a className="block truncate text-xs text-muted-foreground hover:underline max-md:py-3 max-md:text-sm" href={`tel:${c.mainContact.phone}`}>{formatPhone(c.mainContact.phone)}</a>}</>:none('Not recorded')},
 {key:'stage',label:'Stage',name:'Stage',width:'14%',cardHidden:c=>!c.lifecycleStage,cell:c=>c.lifecycleStage?<Badge variant="outline" className="max-w-full"><span className="truncate" title={c.lifecycleStage}>{c.lifecycleStage}</span></Badge>:none('No deal')},
 {key:'next',label:'Next step',name:'Next step',width:'18%',cardHidden:c=>!c.nextAction,cell:c=>c.nextAction?<Line>{c.nextAction}</Line>:none('No open task')},
 {key:'touch',wideOnly:true,label:'Last contact',name:'Last contact',width:'12%',cardHidden:c=>!c.lastCommunicationAt,cell:c=><Line>{c.lastCommunicationAt?formatBusinessDate(c.lastCommunicationAt):none('None recorded')}</Line>},
];
/** Companies tab. Filters live in the address bar so Back returns to the same list. */
export default function CompanyDirectory(){
 const {user}=useAuth(),[,navigate]=useLocation(),canManage=user?.role==='admin'||user?.role==='manager';
 const initial=new URLSearchParams(window.location.search),read=<T extends object>(key:string,allowed:T,fallback:keyof T)=>{const value=initial.get(key)??'';return (Object.hasOwn(allowed,value)?value:fallback) as keyof T};
 const [state,setState]=useState(read('companyState',states,'active')),[owner,setOwner]=useState(read('companyOwner',owners,'all')),[includeTest,setIncludeTest]=useState(initial.get('companyTest')==='1');
 const [q,setQ]=useState(initial.get('companyQuery')??''),[settled,setSettled]=useState(q),[after,setAfter]=useState(Number(initial.get('companyAfter'))||0),[earlier,setEarlier]=useState<number[]>([]);
 const [owning,setOwning]=useState<OwnedCompany|null>(null),[changing,setChanging]=useState<{id:number;action:MasterAction}|null>(null);
 const restart=()=>{setAfter(0);setEarlier([])};
 useEffect(()=>{if(q===settled)return;const timer=setTimeout(()=>{setSettled(q);restart()},250);return()=>clearTimeout(timer)},[q,settled]);
 useEffect(()=>{const p=new URLSearchParams(window.location.search);for(const [key,value] of Object.entries({companyState:state==='active'?'':state,companyOwner:owner==='all'?'':owner,companyTest:includeTest?'1':'',companyQuery:settled,companyAfter:after?String(after):''}))value?p.set(key,value):p.delete(key);window.history.replaceState(window.history.state,'',`${window.location.pathname}?${p}${window.location.hash}`)},[settled,after,state,owner,includeTest]);
 const query=new URLSearchParams({q:settled,after:String(after),state,...(owner==='all'?{}:{owner}),...(includeTest?{includeTest:'true'}:{})}).toString();
 const page=useCrmQuery<Page>({queryKey:['/api/records/companies',query],queryFn:async({signal})=>(await apiRequest('GET',`/api/records/companies?${query}`,undefined,undefined,signal)).json()});
 const data=page.data,active=Number(state!=='active')+Number(includeTest),filtered=!!settled||owner!=='all'||active>0;
 const clear=()=>{setQ('');setSettled('');setOwner('all');setState('active');setIncludeTest(false);restart()};
 const menu=(c:Item)=><RowMenu label={`Actions for ${c.legalName}`} testId={`company-actions-${c.id}`}>
  <DropdownMenuItem onSelect={()=>navigate(`/dashboard/companies/${c.id}`,{state:companyOrigin()})}>Open</DropdownMenuItem>
  {canManage&&c.localState!=='archived'&&<DropdownMenuItem onSelect={()=>setOwning({id:c.id,legalName:c.legalName,ownerId:c.ownerId,ownerName:c.workspaceSteward,editVersion:c.editVersion})}>{c.ownerId?'Change owner':'Set owner'}</DropdownMenuItem>}
  {canManage&&<><DropdownMenuSeparator/><DropdownMenuItem onSelect={()=>setChanging({id:c.id,action:c.localState==='archived'?'activate':'archive'})}>{c.localState==='archived'?'Restore':'Archive'}</DropdownMenuItem><DropdownMenuItem className="text-destructive" onSelect={()=>setChanging({id:c.id,action:'trash'})}>Delete to Trash</DropdownMenuItem></>}
 </RowMenu>;
 return <CrmPage className="space-y-3">
  <CrmPageHeader title={data?`Companies (${data.total.toLocaleString('en-US')})`:'Companies'}/>
  <div className="flex flex-wrap items-center gap-2">
   <div className="relative min-w-0 flex-1 basis-full md:max-w-sm md:basis-56"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/><Input id="company-directory-search" aria-label="Search companies by name, DBA or number" className="min-h-11 pl-9" value={q} maxLength={100} onChange={e=>setQ(e.target.value)} placeholder="Search companies"/></div>
   {canManage&&<select aria-label="Owner" className="h-11 rounded-md border bg-background px-3 text-sm max-md:flex-1" value={owner} onChange={e=>{setOwner(e.target.value as typeof owner);restart()}}>{Object.entries(owners).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>}
   <Popover><PopoverTrigger asChild><Button variant="outline" className="min-h-11" data-testid="company-filters"><SlidersHorizontal className="h-4 w-4" aria-hidden="true"/>Filters{active>0&&` (${active})`}</Button></PopoverTrigger>
    <PopoverContent align="end" className="w-72 space-y-4"><div className="space-y-1.5"><Label htmlFor="company-retention-scope">Show</Label><select id="company-retention-scope" className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={state} onChange={e=>{setState(e.target.value as typeof state);restart()}}>{Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
     <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="!min-h-0 h-4 w-4" checked={includeTest} onChange={e=>{setIncludeTest(e.target.checked);restart()}}/>Include test companies</label></PopoverContent></Popover>
   {filtered&&<Button variant="ghost" className="min-h-11" onClick={clear}>Clear</Button>}
   {!!data?.testMatches&&!includeTest&&<p className="text-sm md:ml-auto text-muted-foreground" data-testid="hidden-test-companies">{plural(data.testMatches,'test company is','test companies are')} hidden. <button type="button" className="underline underline-offset-2 max-md:min-h-11" onClick={()=>{setIncludeTest(true);restart()}}>Show {data.testMatches===1?'it':'them'}</button></p>}
  </div>
  {page.isLoading?<div role="status" className="space-y-2"><span className="sr-only">Loading companies</span>{[1,2,3,4,5,6].map(n=><Skeleton key={n} className="h-14 w-full"/>)}</div>
   :page.isError||!data?<CrmDataState state="unavailable" message="Companies could not be loaded." onRetry={()=>void page.refetch()}/>
   :!data.items.length?<EmptyCompanies data={data} filtered={filtered} manage={canManage} onClear={clear} onArchived={()=>{clear();setState('archived')}}/>
   :<><RecordTable caption="Companies" columns={columns} rows={data.items} rowTestId={c=>`company-row-${c.id}`} testId="companies-list" onOpen={c=>navigate(`/dashboard/companies/${c.id}`,{state:companyOrigin()})} actions={menu}/>
    <nav aria-label="Company pages" className="flex items-center justify-between gap-2 text-sm"><span className="text-muted-foreground" role="status">{after===0||earlier.length?`${(earlier.length*25+1).toLocaleString('en-US')} to ${(earlier.length*25+data.items.length).toLocaleString('en-US')} of ${plural(data.total,'company','companies')}`:plural(data.total,'company','companies')}</span>
     <span className="flex gap-2"><Button variant="outline" className="min-h-11" disabled={after===0} onClick={()=>{setAfter(earlier.at(-1)??0);setEarlier(list=>list.slice(0,-1))}}>Previous</Button><Button variant="outline" className="min-h-11" disabled={!data.nextCursor} onClick={()=>{setEarlier(list=>after===0?[0]:[...list,after]);setAfter(data.nextCursor!)}}>Next</Button></span></nav></>}
  {canManage&&<MasterRetentionArchive/>}
  {owning&&<CompanyOwnerDrawer company={owning} open onOpenChange={open=>{if(!open)setOwning(null)}}/>}
  {changing&&<RecordChangeDrawer kind="company" ids={[changing.id]} masterAction={changing.action} open onOpenChange={open=>{if(!open)setChanging(null)}} onChanged={()=>{void page.refetch()}}/>}
 </CrmPage>;
}
/** Says why the list is empty: nothing matches, nothing assigned, or everything put away. */
function EmptyCompanies({data,filtered,manage,onClear,onArchived}:{data:Page;filtered:boolean;manage:boolean;onClear:()=>void;onArchived:()=>void}){
 const scope=data.scope,away=scope?[scope.archived&&`${plural(scope.archived,'company is','companies are')} archived`,scope.trashed&&`${scope.trashed.toLocaleString('en-US')} ${scope.trashed===1?'is':'are'} in Trash`].filter(Boolean).join(' and '):'';
 const nothing=!!scope&&!scope.active&&!scope.archived&&!scope.trashed;
 const [title,detail]=nothing&&!manage?['No companies are assigned to you','You see a company here once you own it, or once you own one of its contacts or deals. Ask a manager to assign one.']
  :filtered?['No companies match','Change or clear the search and filters.']
  :away?['No active companies',`${away}.`]:['No companies yet','A company is added from a contact page, or when a lead is converted.'];
 return <div role="status" className="space-y-3 rounded-lg border bg-card p-6 text-center" data-testid="companies-empty"><p className="font-medium">{title}</p><p className="text-sm text-muted-foreground">{detail}</p>
  <div className="flex flex-wrap justify-center gap-2">{filtered&&!(nothing&&!manage)&&<Button variant="outline" className="min-h-11" onClick={onClear}>Clear search and filters</Button>}
   {!filtered&&!!scope?.archived&&<Button variant="outline" className="min-h-11" onClick={onArchived}>Show archived</Button>}{!filtered&&!!scope?.trashed&&manage&&<Button variant="outline" className="min-h-11" asChild><Link href="/dashboard/trash">Open Trash</Link></Button>}</div></div>;
}
