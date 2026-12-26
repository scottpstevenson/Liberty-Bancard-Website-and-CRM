import { humanErrorMessage } from "@/lib/api-error";
import {formatBusinessDateTime} from '@shared/business-time';
import {plainLabel} from '@/lib/plain-label';
import {useRef,useState} from 'react';
import {Link} from 'wouter';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOwnerNames} from '@/hooks/use-owner-names';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {useTicketCreateCommand} from '@/hooks/use-rfi-command';
import {useWorkCommands,invalidateWorkFacts} from '@/hooks/use-work-commands';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {ServiceTicketActions} from './ServiceTicketActions';
import {ConditionsPanel} from '@/components/underwriting/ConditionsPanel';
type Context={state:string;reason:string|null;asOf:string;task:{id:number;title:string;authorityFence:number;assignedTo:string|null;canonicalAssignee:string|null;dueDate:string|null};company:{id:number;name:string}|null;deal:{id:number;name:string;stage:string}|null;contact:{id:number;owner:string|null}|null;decision:{id:number;decision:string;score:number;reasons:string[]|null;revision:string;overrideAction:string|null}|null;accounts:Array<{id:number;status:string;processorName:string}>;ticket:{id:number;contactId:number;subject:string;authorityFence:number;actionVersion:number;nextAction:string|null;slaDeadline:string|null;assignedTo:string|null;canonicalAssignee:string|null}|null};
/** `linkedOnly`: on a task page, say nothing when the task has no recorded handoff. Pages opened for a handoff still explain why it is missing. */
export function OperationsTaskContext({taskId,companyId,underwriting=false,linkedOnly=false}:{taskId:number;companyId?:number;underwriting?:boolean;linkedOnly?:boolean}){
 const {user}=useAuth(),staff=['admin','manager'].includes(user?.role??''),names=useOwnerNames();
 const who=(owner:string|null|undefined)=>owner?names(owner):'Unassigned';
 const key=`/api/operations/tasks/${taskId}/context`+(companyId?'?companyId='+companyId:'');
 const q=useCrmQuery<Context>({queryKey:[key],enabled:staff,staleTime:0});
 const creation=useTicketCreateCommand('operations-task-'+taskId),work=useWorkCommands('task');
 const [created,setCreated]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[conditions,setConditions]=useState(false),generation=useRef(0);
 useOperationsScopeReset(()=>{generation.current++;setCreated(null);setBusy(false);setError('');setConditions(false)});
 if(!staff||linkedOnly&&!q.isError&&q.data?.state!=='linked')return null;
 async function link(ticket:{id:number}){setCreated(ticket.id);await apiRequest('PUT',`/api/tasks/${taskId}`,work.edit(q.data!.task,{ticketId:ticket.id}));await invalidateWorkFacts();await q.refetch();await queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith('/api/records/companies/')});}
 async function submit(form:HTMLFormElement){const token=++generation.current;setBusy(true);setError('');const f=new FormData(form);try{
  const ticket=created?{id:created}:await creation.execute({contactId:q.data!.contact!.id,assignedTo:q.data!.contact!.owner,subject:f.get('subject'),description:f.get('description'),category:'Other',priority:'Normal'});
  if(token===generation.current)await link(ticket);
 }catch(e){if(token===generation.current)setError(created?'The service case was created, but it is not linked to this task yet. Refresh, then link it.':humanErrorMessage(e,'We could not confirm the case was created. Your text is still here. Use Try again below.'))}finally{if(token===generation.current)setBusy(false)}}
 return <section className="rounded-lg border p-4 space-y-3" data-testid="operations-task-context" aria-label="Operations handoff">
 <h3 className="font-semibold">Operations handoff</h3>
 {q.isError?<p role="alert">The operations handoff could not be loaded. <Button variant="outline" onClick={()=>void q.refetch()}>Try again</Button></p>:!q.data?<p role="status">Loading the operations handoff…</p>:q.data.state!=='linked'?<p role="status">{q.data.reason}</p>:<>
 <p data-testid="operations-owner-deadline">Task owner: {who(q.data.task.canonicalAssignee||q.data.task.assignedTo)} · Due: {q.data.task.dueDate?formatBusinessDateTime(q.data.task.dueDate):'Not recorded'}</p>
 <nav className="flex flex-wrap gap-3"><Link className="underline" data-testid="operations-company" href={`/dashboard/companies/${q.data.company!.id}?facet=accounts&operationsTask=${taskId}`}>Company: {q.data.company!.name}</Link><Link className="underline" data-testid="operations-underwriting" href={`/dashboard/underwriting?operationsTask=${taskId}&operationsCompany=${q.data.company!.id}`}>Underwriting for this deal</Link></nav>
 {underwriting&&<><h4 className="font-semibold" data-testid="operations-underwriting-record">Underwriting for {q.data.deal!.name?.trim()||q.data.company!.name}</h4><p>Current stage: {q.data.deal!.stage}</p>{q.data.decision?<><p data-testid="operations-decision">Statement check: {plainLabel(q.data.decision.decision)} · Score {q.data.decision.score}{q.data.decision.overrideAction?' · Changed by staff to '+plainLabel(q.data.decision.overrideAction).toLowerCase():''}</p><ul>{q.data.decision.reasons?.map((r,i)=><li key={i}>{r}</li>)}</ul><Button variant="outline" onClick={()=>setConditions(!conditions)} data-testid="operations-conditions">{conditions?'Hide':'Review'} recorded conditions</Button>{conditions&&<ConditionsPanel dealId={q.data.deal!.id}/>}</>:<p>No statement was checked for this deal. Having an account does not mean the merchant was approved.</p>}
 <h4 className="font-semibold">Merchant account</h4>{q.data.accounts.length?<ul>{q.data.accounts.map(a=><li key={a.id}><Link className="underline" data-testid={'operations-account-'+a.id} href={`/dashboard/boarding?view=mid-registry&midRecord=${a.id}`}>{a.processorName} · {plainLabel(a.status)}</Link></li>)}</ul>:<p>No account is recorded for this deal.</p>}
 <h4 className="font-semibold">Service case</h4>{q.data.ticket?<><p data-testid="operations-linked-case">{q.data.ticket.subject} · Owner {who(q.data.ticket.canonicalAssignee||q.data.ticket.assignedTo)} · Reply by {q.data.ticket.slaDeadline?formatBusinessDateTime(q.data.ticket.slaDeadline):'Not recorded'}</p><p data-testid="operations-service-next">Next action: {q.data.ticket.nextAction||'Not set'}</p><Link className="underline" data-testid="operations-open-service" href={`/dashboard/support-hub?tab=tickets&id=${q.data.ticket.id}`}>Open the service case</Link><ServiceTicketActions ticket={q.data.ticket}/></>:<form className="space-y-2" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}><p>The case goes to the contact's owner: {who(q.data.contact!.owner)}.</p><label className="block text-sm">Subject<Input name="subject" required maxLength={500} defaultValue={'Operations follow-up: '+q.data.task.title} data-testid="operations-case-subject"/></label><label className="block text-sm">Details<Input name="description" required maxLength={20000} defaultValue={'Continue the handoff from this task: '+q.data.task.title} data-testid="operations-case-description"/></label><Button disabled={busy} data-testid="operations-create-service">{busy?'Saving…':created?'Link the case to this task':'Create a service case'}</Button>{creation.uncertain.length>0&&<Button type="button" variant="outline" disabled={busy} data-testid="operations-retry-service" onClick={async()=>{setBusy(true);setError('');try{await link(await creation.retry('create'))}catch(e){setError(humanErrorMessage(e,'We still could not confirm the case. Try again in a moment.'))}finally{setBusy(false)}}}>Try again</Button>}{created&&<p>The case was created. You do not need to create another.</p>}</form>}
 </>}
 <p className="text-xs text-muted-foreground">Updated {formatBusinessDateTime(q.data.asOf)}</p><Button variant="outline" onClick={()=>void q.refetch()} data-testid="operations-refresh">Refresh</Button></>}
 {error&&<p role="alert" data-testid="operations-service-error">{error}</p>}</section>;
}
