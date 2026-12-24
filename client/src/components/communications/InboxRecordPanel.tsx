import {useState,type ReactNode} from 'react';
import {Link} from 'wouter';
import {useMutation,useQueryClient} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useAuth} from '@/hooks/use-auth';
import {useToast} from '@/hooks/use-toast';
import {apiRequest} from '@/lib/queryClient';
import {getApiErrorMessage} from '@/lib/ghlTruth';
import {formatBusinessDate,formatPhone,NOT_RECORDED} from '@shared/crm-format';
import {Button} from '@/components/ui/button';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {RecordPicker,type RecordChoice} from './RecordPicker';
interface InboxRecord {contact:{id:number;name:string|null;title:string|null;email:string|null;phone:string|null;stage:string|null;doNotContact:boolean};company:{id:number|null;name:string}|null;
 owner:{name:string}|null;deal:{id:number;name:string|null;stage:string|null;owner:string|null}|null;nextStep:{kind:'task'|'deal';id:number;title:string;dueAt:string|null}|null;}
const link='font-medium text-primary underline-offset-4 hover:underline';
const Row=({label,children}:{label:string;children:ReactNode})=><div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 break-words text-sm">{children}</dd></div>;
/** Contact, company, deal, owner and next step for the open message. */
export function InboxRecordPanel({contactId}:{contactId:number}){
 const query=useCrmQuery<InboxRecord>({queryKey:['/api/inbox/contacts',contactId,'record'],staleTime:30_000,
  queryFn:async({signal})=>(await apiRequest('GET',`/api/inbox/contacts/${contactId}/record`,undefined,undefined,signal)).json()});
 if(query.isPending)return <CrmDataState state="loading" message="Loading record…"/>;
 if(query.isError)return <CrmDataState state="unavailable" message="The linked record could not be loaded." onRetry={()=>void query.refetch()}/>;
 const {contact,company,owner,deal,nextStep}=query.data,late=nextStep?.dueAt&&Date.parse(nextStep.dueAt)<Date.now();
 return <section aria-label="Linked record" data-testid="inbox-record-panel"><h2 className="mb-3 text-sm font-semibold">Linked record</h2>
  <dl className="space-y-3">
   <Row label="Contact"><Link className={link} href={`/dashboard/contacts/${contact.id}`} data-testid="thread-contact-link">{contact.name??'Name not recorded'}</Link>
    {contact.title&&<span className="block text-muted-foreground">{contact.title}</span>}<span className="block text-muted-foreground">{contact.email??'Email not recorded'}</span><span className="block text-muted-foreground">{formatPhone(contact.phone,'Phone not recorded')}</span>
    {contact.doNotContact&&<span className="mt-1 block font-medium text-destructive">Do not contact</span>}</Row>
   <Row label="Company">{company?company.id?<Link className={link} href={`/dashboard/companies/${company.id}`}>{company.name}</Link>:company.name:NOT_RECORDED}</Row>
   <Row label="Deal">{deal?<><Link className={link} href={`/dashboard/pipeline?id=${deal.id}`}>{deal.name??'Unnamed deal'}</Link><span className="block text-muted-foreground">{deal.stage??'Stage not recorded'}</span></>:'No deal'}</Row>
   <Row label="Account owner">{deal?.owner??owner?.name??'Not assigned'}</Row>
   <Row label="Next step">{nextStep?<>{nextStep.kind==='task'?<Link className={link} href={`/dashboard/tasks-appointments?tab=tasks&taskId=${nextStep.id}`}>{nextStep.title}</Link>:nextStep.title}<span className={late?'block font-medium text-destructive':'block text-muted-foreground'}>{nextStep.dueAt?`${late?'Was due':'Due'} ${formatBusinessDate(nextStep.dueAt)}`:'No due date'}</span></>:'No next step'}</Row>
  </dl></section>;
}
/** An unknown sender stays unlinked until an administrator or manager chooses the contact. */
export function UnknownSenderPanel({sourceKey,version,sender,address}:{sourceKey:string;version:number|null;sender:string|null;address:string|null}){
 const {user}=useAuth(),{toast}=useToast(),cache=useQueryClient();
 const [choice,setChoice]=useState<RecordChoice|null>(null);
 const allowed=user?.role==='admin'||user?.role==='manager';
 const save=useMutation({
  mutationFn:async()=>(await (await apiRequest('POST',`/api/inbox/items/${encodeURIComponent(sourceKey)}/link-contact`,{contactId:choice!.id,expectedVersion:version})).json()) as {linked:number;optOuts:number},
  onSuccess:result=>{
   toast({title:result.linked>1?`${result.linked} messages linked`:'Message linked',description:result.optOuts?'This sender asked to stop. The contact is now opted out.':undefined});
   void cache.invalidateQueries({queryKey:['/api/inbox/items']});void cache.invalidateQueries({queryKey:['communication-queue']});
  }});
 return <section aria-label="Unknown sender" className="space-y-3" data-testid="unknown-sender-panel"><h2 className="text-sm font-semibold">Unknown sender</h2>
  <p className="break-words text-sm">{sender??'Name not recorded'}{address&&address!==sender&&<span className="block text-muted-foreground">{/^\+?\d{10,15}$/.test(address)?formatPhone(address):address}</span>}</p>
  <p className="text-sm text-muted-foreground">No contact matches this sender. Link the message so it appears with the right record.</p>
  {!allowed?<p className="text-sm">An administrator or manager can link it.</p>:version===null?<p className="text-sm">Reload the message to link it.</p>:<>
   <RecordPicker kind="contact" label="Contact" placeholder="Choose a contact" testId="link-sender-contact" value={choice?.id} onSelect={setChoice} disabled={save.isPending}/>
   <Button className="min-h-11 w-full" disabled={!choice||save.isPending} onClick={()=>save.mutate()} data-testid="button-link-sender">{save.isPending?'Linking…':'Link to contact'}</Button>
   <p className="text-xs text-muted-foreground">Other unlinked messages from the same sender are linked too. No message is sent.</p>
   {save.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(save.error,'The message was not linked. Reload it and try again.')}</p>}</>}
 </section>;
}
