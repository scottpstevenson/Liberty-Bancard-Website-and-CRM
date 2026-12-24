import {useAuth} from '@/hooks/use-auth';
import {RecordChangeActions} from '@/components/crm/RecordChangeActions';
import {MasterRetentionArchive} from '@/components/crm/MasterRetentionArchive';
import {companyOrigin} from "@/lib/company-return";
import {useState,useEffect} from 'react';
import {Link} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {CrmPage,CrmPageHeader,CrmDataState} from '@/components/crm/CrmPresentation';
import {Input} from '@/components/ui/input';
import {Button} from '@/components/ui/button';
import {Label} from '@/components/ui/label';
import {Badge} from '@/components/ui/badge';
type Item={id:number;legalName:string;dba:string|null;recordClass:string;workspaceSteward:string|null;contactCount:number;openOpportunities:number;lastDealUpdate:string|null;lifecycleStage:string|null;lastCommunicationAt:string|null;nextAction:string|null};
type Page={items:Item[];total:number;nextCursor:number|null;countScope:string};
/** Coordinator: mount at /dashboard/companies and the Records Companies tab. No new company master. */
export default function CompanyDirectory(){
 const {user}=useAuth();
 const canManage=user?.role==='admin'||user?.role==='manager';
 const initial=new URLSearchParams(window.location.search),[state,setState]=useState(['active','archived','all'].includes(initial.get('companyState')??'')?initial.get('companyState')!:'active'),[q,setQ]=useState(initial.get('companyQuery')??''),[settled,setSettled]=useState(q),[after,setAfter]=useState(Number(initial.get('companyAfter'))||0);
 useEffect(()=>{if(q===settled)return;const timer=setTimeout(()=>{setSettled(q);setAfter(0);},250);return()=>clearTimeout(timer);},[q,settled]);
 useEffect(()=>{const p=new URLSearchParams(window.location.search);p.set('companyState',state);settled?p.set('companyQuery',settled):p.delete('companyQuery');after?p.set('companyAfter',String(after)):p.delete('companyAfter');window.history.replaceState(window.history.state,'',`${window.location.pathname}?${p}${window.location.hash}`);},[settled,after,state]);
 const page=useCrmQuery<Page>({queryKey:['/api/records/companies',settled,after,state],queryFn:async({signal})=>(await apiRequest('GET',`/api/records/companies?${new URLSearchParams({q:settled,after:String(after),state})}`,undefined,undefined,signal)).json()});
 return <CrmPage className="space-y-5"><CrmPageHeader title="Companies" description="Business relationships, accountable work and reviewed inventory identities."/>
 <div className="max-w-lg space-y-2"><Label htmlFor="company-directory-search">Search legal name, DBA or company ID</Label><Input id="company-directory-search" value={q} maxLength={100} onChange={e=>setQ(e.target.value)} placeholder="Search every authorized company…"/><Label htmlFor="company-retention-scope">Company status</Label><select id="company-retention-scope" className="block rounded border p-2 bg-background" value={state} onChange={e=>{setState(e.target.value);setAfter(0)}}><option value="active">Active companies</option><option value="archived">Archived companies</option><option value="all">All retained companies</option></select></div>
 {page.isLoading?<p role="status">Loading companies…</p>:page.isError?<CrmDataState state="unavailable" message="Companies could not be loaded." onRetry={()=>void page.refetch()}/>:<>
 <p className="text-sm text-muted-foreground" role="status">{page.data?.total??0} matching companies · {page.data?.countScope}</p>
 <div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><caption className="sr-only">Authorized company relationships</caption><thead className="bg-muted/50 text-left"><tr>{['Company','Workspace steward','Classification','Lifecycle (latest opportunity)','Last touch (communications)','Open opportunities','Contacts','Last deal update','Next action'].map(h=><th key={h} scope="col" className="p-3 font-medium">{h}</th>)}</tr></thead><tbody>{page.data?.items.length?page.data.items.map(c=><tr className="border-t align-top" key={c.id}><td className="p-3 min-w-48"><Link state={companyOrigin()} href={`/dashboard/companies/${c.id}`} className="font-medium underline underline-offset-4">{c.legalName}</Link><p className="text-xs text-muted-foreground">Company #{c.id}{c.dba?` · DBA ${c.dba}`:''}</p>
 {canManage&&<div role="group" aria-label={`Actions for ${c.legalName}`} data-testid={`company-actions-${c.id}`}
   className="mt-2 flex flex-wrap gap-2 [&>button]:min-h-11">
   <RecordChangeActions kind="company" ids={[c.id]} onChanged={()=>{void page.refetch()}}/>
 </div>}
 </td><td className="p-3">{c.workspaceSteward||'Needs review'}</td><td className="p-3"><Badge variant="outline">{c.recordClass}</Badge></td><td className="p-3">{c.lifecycleStage||'No authorized opportunity'}</td><td className="p-3">{c.lastCommunicationAt?new Date(c.lastCommunicationAt).toLocaleDateString():'None recorded'}</td><td className="p-3">{c.openOpportunities}</td><td className="p-3">{c.contactCount}</td><td className="p-3">{c.lastDealUpdate?new Date(c.lastDealUpdate).toLocaleDateString():'None recorded'}</td><td className="p-3 min-w-48">{c.nextAction||'No open task recorded'}</td></tr>):<tr><td colSpan={9} className="p-6 text-muted-foreground">No companies match this query.</td></tr>}</tbody></table></div>
 <div className="flex gap-2"><Button variant="outline" disabled={after===0} onClick={()=>setAfter(0)}>First page</Button><Button variant="outline" disabled={!page.data?.nextCursor} onClick={()=>setAfter(page.data!.nextCursor!)}>Next page</Button></div></>}
 <MasterRetentionArchive/>
 </CrmPage>;
}
