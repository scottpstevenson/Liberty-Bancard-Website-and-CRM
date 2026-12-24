import {Link} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {Button} from '@/components/ui/button';
import {Panel,sectionButton} from '@/pages/dashboard/contact-detail-tabs/shared';
/** Shown only for a company that is a partner or is becoming one; for everyone else there is nothing to say. */
export function CompanyPartnerReferrals({companyId}:{companyId:number}){
 const read=useCrmQuery<{items:{id:number;name:string|null;stage:string;type:string}[];hasMore:boolean}>({queryKey:[`/api/records/companies/${companyId}/partner-referrals`]});
 if(read.isLoading||(!read.isError&&!read.data?.items.length))return null;
 return <Panel title="Partner work" testId="company-partner-referrals">
  {read.isError?<div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm"><p>Partner work could not be loaded.</p><Button size="sm" variant="outline" className={sectionButton} onClick={()=>void read.refetch()}>Try again</Button></div>
  :<><ul className="divide-y text-sm">{read.data!.items.map(item=><li key={item.id}><Link className="block py-2.5 underline-offset-4 hover:underline" href={item.type==='partner_recruitment'?`/dashboard/partner-recruitment?opportunityId=${item.id}`:`/dashboard/pipeline?id=${item.id}`}><span className="block break-words font-medium">{item.name||'Unnamed deal'}</span><span className="text-muted-foreground">{item.type==='partner_recruitment'?'Joining as a partner':'Business they referred'}, {item.stage}</span></Link></li>)}</ul>{read.data!.hasMore&&<p className="border-t pt-2 text-sm text-muted-foreground">Only the 25 most recent are shown.</p>}</>}
 </Panel>;
}
