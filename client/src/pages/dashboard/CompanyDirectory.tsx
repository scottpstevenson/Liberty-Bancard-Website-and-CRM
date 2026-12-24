import type {ReachFacts} from '@shared/contact-reach';
import {PhoneLink} from '@/components/crm/ReachLinks';
import {useState} from 'react';
import {Link,useLocation} from 'wouter';
import {Search} from 'lucide-react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {companyOrigin} from '@/lib/company-return';
import {apiRequest} from '@/lib/queryClient';
import {filterLabel} from '@/components/crm/ContactListFilters';
import {ContactSearchInput} from '@/components/crm/ContactSearchInput';
import {FilterButton,FilterChips,FilterDrawer,FilterSelect,LastContactSelect,NextStepSelect,SortSelect,listSelect,ownerLabel,sortValue,useListParams,useOwnerOptions,type SortChoice} from '@/components/crm/ListControls';
import {CompanyOwnerDrawer,type OwnedCompany} from '@/components/crm/CompanyOwnerDrawer';
import {CrmPage,CrmPageHeader,CrmDataState} from '@/components/crm/CrmPresentation';
import {MasterRetentionArchive} from '@/components/crm/MasterRetentionArchive';
import {RecordChangeDrawer,type MasterAction} from '@/components/crm/RecordChangeActions';
import {Line,RecordTable,type RecordColumn} from '@/components/crm/RecordTable';
import {RowMenu} from '@/components/crm/RowMenu';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {DropdownMenuItem,DropdownMenuSeparator} from '@/components/ui/dropdown-menu';
import {Label} from '@/components/ui/label';
import {Skeleton} from '@/components/ui/skeleton';
import {formatBusinessDate,plural} from '@shared/crm-format';
import {companySortFields,isLastContactChoice,isNextStepChoice,readColumnSort} from '@shared/crm-list-filters';
import {ONBOARDING_STAGES,SALES_STAGES} from '@shared/schema';
type Contact={id:number;name:string|null;phone:string|null;email:string|null}&ReachFacts;
type Item={id:number;legalName:string;dba:string|null;recordClass:string;localState?:'active'|'archived'|'trashed';editVersion:number;ownerId:string|null;workspaceSteward:string|null;mainContact?:Contact|null;contactCount:number;openOpportunities:number;lifecycleStage:string|null;lastCommunicationAt:string|null;nextAction:string|null;nextActionDue?:string|null};
type Page={items:Item[];total:number;testMatches?:number;scope?:{active:number;archived:number;trashed:number}|null;hasMore?:boolean;countScope:string};
const states={active:'Active',archived:'Archived',all:'Active and archived'} as const,stages=[...SALES_STAGES,...ONBOARDING_STAGES];
const none=(text:string)=><span className="block truncate text-muted-foreground">{text}</span>;
const columns:RecordColumn<Item>[]=[
 {key:'company',sortKey:'name',label:'Company',name:'Company',width:'24%',cell:c=><><Link state={companyOrigin()} href={`/dashboard/companies/${c.id}`} title={c.legalName} className="block truncate font-medium hover:underline max-md:flex max-md:min-h-11 max-md:items-center max-md:whitespace-normal max-md:break-words">{c.legalName}</Link>{(c.dba||c.localState==='archived'||c.recordClass!=='production')&&<Line muted>{[c.dba&&`DBA ${c.dba}`,c.localState==='archived'&&'Archived',c.recordClass==='unknown'?'Not classified yet':c.recordClass!=='production'&&'Test record'].filter(Boolean).join(', ')}</Line>}</>},
 {key:'owner',sortKey:'owner',wideOnly:true,label:'Owner',name:'Owner',width:'14%',cell:c=><Line>{c.workspaceSteward??none('No owner')}</Line>},
 {key:'contact',sortKey:'contact',label:'Main contact',name:'Main contact',width:'18%',cardHidden:c=>!c.mainContact,cell:c=>c.mainContact?<><Line>{c.mainContact.name??'Name not recorded'}</Line>{c.mainContact.phone&&<PhoneLink phone={c.mainContact.phone} person={c.mainContact} className="text-xs text-muted-foreground max-md:text-sm"/>}</>:none('Not recorded')},
 {key:'stage',sortKey:'stage',label:'Stage',name:'Stage',width:'14%',cardHidden:c=>!c.lifecycleStage,cell:c=>c.lifecycleStage?<Badge variant="outline" className="max-w-full"><span className="truncate" title={c.lifecycleStage}>{c.lifecycleStage}</span></Badge>:none('No deal')},
 {key:'next',sortKey:'nextStep',label:'Next step',name:'Next step',width:'18%',cardHidden:c=>!c.nextAction,cell:c=>c.nextAction?<><Line>{c.nextAction}</Line>{c.nextActionDue&&<Line muted className={Date.parse(c.nextActionDue)<Date.now()?'text-destructive':undefined}>{`Due ${formatBusinessDate(c.nextActionDue)}`}</Line>}</>:none('No open task')},
 {key:'touch',sortKey:'lastContact',wideOnly:true,label:'Last contact',name:'Last contact',width:'12%',cardHidden:c=>!c.lastCommunicationAt,cell:c=><Line>{c.lastCommunicationAt?formatBusinessDate(c.lastCommunicationAt):none('None recorded')}</Line>},
];
const sorts:SortChoice[]=[['name.asc','Name, A to Z'],['name.desc','Name, Z to A'],['nextStep.asc','Next step due first'],['lastContact.desc','Contacted most recently'],['lastContact.asc','Longest since contact'],['owner.asc','Owner, A to Z'],['stage.asc','Stage, earliest first'],['stage.desc','Stage, latest first']];
/** Address key for each filter. Older links used the first three. */
const keys={owner:'companyOwner',state:'companyState',test:'companyTest',stage:'companyStage',nextStep:'companyNext',lastContact:'companyContact'} as const;
const pageSize=25;
/** Companies tab. Search, filters, order and page live in the address bar so Back returns to the same list. */
export default function CompanyDirectory(){
 const {user}=useAuth(),[,navigate]=useLocation(),canManage=user?.role==='admin'||user?.role==='manager',list=useListParams('companyPage');
 const [filtersOpen,setFiltersOpen]=useState(false),[owning,setOwning]=useState<OwnedCompany|null>(null),[changing,setChanging]=useState<{id:number;action:MasterAction}|null>(null);
 const owners=useOwnerOptions(canManage),ownerChoices=[['mine','Me'] as const,...owners];
 const state=list.get(keys.state)==='archived'||list.get(keys.state)==='all'?list.get(keys.state) as 'archived'|'all':'active',includeTest=list.get(keys.test)==='1';
 const owner=canManage?list.get(keys.owner):'',stage=stages.some(name=>name===list.get(keys.stage))||list.get(keys.stage)==='none'?list.get(keys.stage):'';
 const nextStep=isNextStepChoice(list.get(keys.nextStep))?list.get(keys.nextStep):'',lastContact=isLastContactChoice(list.get(keys.lastContact))?list.get(keys.lastContact):'';
 const q=list.get('companyQuery').slice(0,100),sort=readColumnSort(list.get('companySort'),companySortFields)??{field:'name',direction:'asc' as const},offset=(list.page-1)*pageSize;
 const query=new URLSearchParams({q,state,sort:sortValue(sort),offset:String(offset),...Object.fromEntries(Object.entries({owner,stage,nextStep,lastContact,includeTest:includeTest?'true':''}).filter(([,value])=>value))}).toString();
 const page=useCrmQuery<Page>({queryKey:['/api/records/companies',query],queryFn:async({signal})=>(await apiRequest('GET',`/api/records/companies?${query}`,undefined,undefined,signal)).json()});
 const data=page.data,set=(key:string,value:string)=>list.update({[key]:value});
 const chips:[string,string][]=([[keys.owner,owner==='mine'?'Owner: me':owner&&ownerLabel(owner,owners)],[keys.stage,stage&&(stage==='none'?'No deal':`Stage: ${stage}`)],[keys.nextStep,nextStep&&filterLabel('nextStep',nextStep)],[keys.lastContact,lastContact&&filterLabel('lastContact',lastContact)],[keys.state,state==='active'?'':states[state]],[keys.test,includeTest&&'Test companies included']] as [string,string|false|null][]).filter((chip):chip is [string,string]=>!!chip[1]);
 const filtered=!!q||chips.length>0,clear=()=>list.update(Object.fromEntries([...Object.values(keys),'companyQuery'].map(key=>[key,''])));
 const setIncludeTest=(on:boolean)=>set(keys.test,on?'1':'');
 const menu=(c:Item)=><RowMenu label={`Actions for ${c.legalName}`} testId={`company-actions-${c.id}`}>
  <DropdownMenuItem onSelect={()=>navigate(`/dashboard/companies/${c.id}`,{state:companyOrigin()})}>Open</DropdownMenuItem>
  {canManage&&c.localState!=='archived'&&<DropdownMenuItem onSelect={()=>setOwning({id:c.id,legalName:c.legalName,ownerId:c.ownerId,ownerName:c.workspaceSteward,editVersion:c.editVersion})}>{c.ownerId?'Change owner':'Set owner'}</DropdownMenuItem>}
  {canManage&&<><DropdownMenuSeparator/><DropdownMenuItem onSelect={()=>setChanging({id:c.id,action:c.localState==='archived'?'activate':'archive'})}>{c.localState==='archived'?'Restore':'Archive'}</DropdownMenuItem><DropdownMenuItem className="text-destructive" onSelect={()=>setChanging({id:c.id,action:'trash'})}>Delete to Trash</DropdownMenuItem></>}
 </RowMenu>;
 return <CrmPage className="space-y-3">
  <CrmPageHeader title={data?`Companies (${data.total.toLocaleString('en-US')})`:'Companies'}/>
  <div className="flex flex-wrap items-center gap-2">
   <div className="relative min-w-0 flex-1 md:max-w-sm md:basis-56"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/><ContactSearchInput id="company-directory-search" testId="input-search-companies" label="Search companies" param="companyQuery" pageParam="companyPage" searchTerm={q} peoplePath={list.location} search={list.search}/></div>
   {canManage&&<select aria-label="Owner" className="h-11 max-w-48 rounded-md border bg-background px-3 text-sm max-md:hidden" value={owner} onChange={e=>set(keys.owner,e.target.value)}><option value="">All owners</option>{ownerChoices.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>}
   <FilterButton count={chips.length} open={filtersOpen} onClick={()=>setFiltersOpen(true)} testId="company-filters"/>
   {!!data?.testMatches&&!includeTest&&<p className="text-sm md:ml-auto text-muted-foreground" data-testid="hidden-test-companies">{plural(data.testMatches,'test company is','test companies are')} hidden. <button type="button" className="underline underline-offset-2 max-md:min-h-11" onClick={()=>setIncludeTest(true)}>Show {data.testMatches===1?'it':'them'}</button></p>}
  </div>
  <FilterChips items={chips} onRemove={key=>set(key,'')} onClear={clear} testId="company-selected-filters"/>
  {page.isLoading?<div role="status" className="space-y-2"><span className="sr-only">Loading companies</span>{[1,2,3,4,5,6].map(n=><Skeleton key={n} className="h-14 w-full"/>)}</div>
   :page.isError||!data?<CrmDataState state="unavailable" message="Companies could not be loaded." onRetry={()=>void page.refetch()}/>
   :!data.items.length?<EmptyCompanies data={data} filtered={filtered} past={offset>0&&data.total>0} onFirst={()=>list.setPage(1)} manage={canManage} onClear={clear} onArchived={()=>list.update({[keys.state]:'archived'})}/>
   :<><RecordTable caption="Companies" columns={columns} rows={data.items} rowTestId={c=>`company-row-${c.id}`} testId="companies-list" sort={sort} onSort={next=>set('companySort',sortValue(next))} onOpen={c=>navigate(`/dashboard/companies/${c.id}`,{state:companyOrigin()})} actions={menu}/>
    <nav aria-label="Company pages" className="flex items-center justify-between gap-2 text-sm"><span className="text-muted-foreground" role="status">{(offset+1).toLocaleString('en-US')} to {(offset+data.items.length).toLocaleString('en-US')} of {plural(data.total,'company','companies')}</span>
     <span className="flex gap-2"><Button variant="outline" className="min-h-11" disabled={list.page===1} onClick={()=>list.setPage(list.page-1)}>Previous</Button><Button variant="outline" className="min-h-11" disabled={!data.hasMore} onClick={()=>list.setPage(list.page+1)}>Next</Button></span></nav></>}
  <FilterDrawer open={filtersOpen} onOpenChange={setFiltersOpen} result={data&&plural(data.total,'company','companies')} onClear={clear} testId="company-filters-panel">
   <SortSelect value={sortValue(sort)} onChange={value=>set('companySort',value)} choices={sorts}/>
   <div className="grid gap-4 sm:grid-cols-2">
    {canManage&&<FilterSelect id="company-filter-owner" label="Owner" all="Anyone" options={ownerChoices} value={owner} onChange={value=>set(keys.owner,value)}/>}
    <FilterSelect id="company-filter-stage" label="Stage" all="All stages" options={[['none','No deal'],...stages.map(name=>[name,name] as const)]} value={stage} onChange={value=>set(keys.stage,value)}/>
    <NextStepSelect value={nextStep} onChange={value=>set(keys.nextStep,value)}/>
    <LastContactSelect value={lastContact} onChange={value=>set(keys.lastContact,value)}/>
    <div className="space-y-1.5"><Label htmlFor="company-retention-scope">Show</Label><select id="company-retention-scope" className={listSelect} value={state} onChange={e=>set(keys.state,e.target.value==='active'?'':e.target.value)}>{Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
   </div>
   <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="!min-h-0 h-4 w-4" checked={includeTest} onChange={e=>setIncludeTest(e.target.checked)}/>Include test companies</label>
  </FilterDrawer>
  {canManage&&<MasterRetentionArchive/>}
  {owning&&<CompanyOwnerDrawer company={owning} open onOpenChange={open=>{if(!open)setOwning(null)}}/>}
  {changing&&<RecordChangeDrawer kind="company" ids={[changing.id]} masterAction={changing.action} open onOpenChange={open=>{if(!open)setChanging(null)}} onChanged={()=>{void page.refetch()}}/>}
 </CrmPage>;
}
/** Says why the list is empty: nothing matches, nothing assigned, or everything put away. */
function EmptyCompanies({data,filtered,past,onFirst,manage,onClear,onArchived}:{data:Page;filtered:boolean;past:boolean;onFirst:()=>void;manage:boolean;onClear:()=>void;onArchived:()=>void}){
 const scope=data.scope,away=scope?[scope.archived&&`${plural(scope.archived,'company is','companies are')} archived`,scope.trashed&&`${scope.trashed.toLocaleString('en-US')} ${scope.trashed===1?'is':'are'} in Trash`].filter(Boolean).join(' and '):'';
 const nothing=!!scope&&!scope.active&&!scope.archived&&!scope.trashed;
 if(past)return <div role="status" className="space-y-3 rounded-lg border bg-card p-6 text-center" data-testid="companies-empty"><p className="font-medium">Nothing on this page</p><p className="text-sm text-muted-foreground">The list is shorter than it was.</p><Button variant="outline" className="min-h-11" onClick={onFirst}>Go to the first page</Button></div>;
 const [title,detail]=nothing&&!manage?['No companies are assigned to you','You see a company here once you own it, or once you own one of its contacts or deals. Ask a manager to assign one.']
  :filtered?['No companies match','Change or clear the search and filters.']
  :away?['No active companies',`${away}.`]:['No companies yet','A company is added from a contact page, or when a lead is converted.'];
 return <div role="status" className="space-y-3 rounded-lg border bg-card p-6 text-center" data-testid="companies-empty"><p className="font-medium">{title}</p><p className="text-sm text-muted-foreground">{detail}</p>
  <div className="flex flex-wrap justify-center gap-2">{filtered&&!(nothing&&!manage)&&<Button variant="outline" className="min-h-11" onClick={onClear}>Clear search and filters</Button>}
   {!filtered&&!!scope?.archived&&<Button variant="outline" className="min-h-11" onClick={onArchived}>Show archived</Button>}{!filtered&&!!scope?.trashed&&manage&&<Button variant="outline" className="min-h-11" asChild><Link href="/dashboard/trash">Open Trash</Link></Button>}</div></div>;
}
