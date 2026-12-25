import {RequestTrashAction} from "@/components/crm/RequestTrash";
import {useEffect,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {RecordsStaffPicker} from '@/components/crm/RecordsStaffPicker';
import {mayDiscard} from '@/lib/discard-changes';
import {humanErrorMessage} from '@/lib/api-error';
import {plainLabel} from '@/lib/plain-label';
import {formatBusinessDateTime,formatDurationMinutes} from '@shared/crm-format';
import type {IntakeKind} from './IntakeRecordActions';
type Row={version:number;next_action:string;owner_id:string;escalation_owner_id:string;response_due_at:string;waiting_reason:string|null;paused_at:string|null;responded_at:string|null;closed_at:string|null};
type Model={proposedTarget?:{label:string;approval:string;policy:string};accountability:Row|null;clock:{receivedAgeMinutes:number|null;responseOverdue:boolean;responseDueAt:string|null;taskDueAt:string|null;state:string};policy:string};
const localDate=(iso:string)=>{const d=new Date(iso);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export function IntakeAccountability({kind,id,label,sourceClass,onDeleted,onDirty}:{kind:IntakeKind;id:string;label:string;sourceClass?:string;onDeleted:()=>void;onDirty?:(dirty:boolean)=>void}){
 const path=`/api/records/intake/${kind}/${encodeURIComponent(id)}/accountability`,read=useCrmQuery<Model>({queryKey:[path]});
 const [version,setVersion]=useState(0);
 const [editing,setEditing]=useState(false),[nextAction,setNextAction]=useState(''),[owner,setOwner]=useState(''),[escalation,setEscalation]=useState(''),[due,setDue]=useState(''),[waiting,setWaiting]=useState(''),[paused,setPaused]=useState(false),[responded,setResponded]=useState(false),[closed,setClosed]=useState(false),[error,setError]=useState(''),[commandId,setCommandId]=useState(()=>crypto.randomUUID());
 const begin=()=>{const r=read.data?.accountability;setVersion(r?.version??0);setNextAction(r?.next_action??'');setOwner(r?.owner_id??'');setEscalation(r?.escalation_owner_id??'');setDue(r?.response_due_at?localDate(r.response_due_at):'');setWaiting(r?.waiting_reason??'');setPaused(!!r?.paused_at);setResponded(!!r?.responded_at);setClosed(!!r?.closed_at);setError('');setCommandId(crypto.randomUUID());setEditing(true);};
 const saved=read.data?.accountability;
 const dirty=editing&&JSON.stringify([nextAction,owner,escalation,due,waiting,paused,responded,closed])!==JSON.stringify([saved?.next_action??'',saved?.owner_id??'',saved?.escalation_owner_id??'',saved?.response_due_at?localDate(saved.response_due_at):'',saved?.waiting_reason??'',!!saved?.paused_at,!!saved?.responded_at,!!saved?.closed_at]);
 useEffect(()=>{onDirty?.(dirty);},[dirty]);
 const missing=[nextAction.trim().length<3&&'a next action',!owner&&'who is responsible',!escalation&&'who to go to if it is late',!due&&'a reply-by date',paused&&waiting.trim().length<3&&'why it is waiting'].filter((item):item is string=>!!item);
 const submit=()=>{if(missing.length){setError(`Add ${new Intl.ListFormat('en-US').format(missing)}.`);return;}setError('');save.mutate();};
 useEffect(()=>{if(!dirty)return;const before=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[dirty]);
 const save=useMutation({mutationFn:()=>apiRequest('POST','/api/records/intake/accountability',{sourceKind:kind,sourceId:id,expectedVersion:version,commandId,nextAction,ownerId:owner,escalationOwnerId:escalation,responseDueAt:new Date(due).toISOString(),waitingReason:waiting.trim()||null,paused,responded,closed}),onSuccess:()=>{setEditing(false);void queryClient.invalidateQueries({queryKey:[path]});void queryClient.invalidateQueries({queryKey:[`/api/intake-center/triage/${kind}`]});},onError:(e:Error)=>setError(humanErrorMessage(e,'The response plan was not saved. Try again.'))});
 return <section className="rounded-lg border p-4 space-y-3"><h3 className="font-semibold">Response plan</h3>
 {!editing&&(kind==="forms"&&["sales_request","support_request","fulfillment_request"].includes(sourceClass??"")?
 read.data?.accountability?.closed_at?<RequestTrashAction key={id+":"+read.data.accountability.version} id={id} label={label} version={read.data.accountability.version} onDone={onDeleted}/>:<p className="text-sm text-muted-foreground">To move this request to Trash, close it first. The original submission is always kept.</p>:
 <p className="text-sm text-muted-foreground">This submission cannot be deleted. Close the follow-up here when the work is done.</p>)}{read.isLoading?<p role="status" className="text-sm">Loading the response plan…</p>:read.isError?<p role="alert" className="text-sm">The response plan could not be loaded. <Button variant="outline" size="sm" onClick={()=>void read.refetch()}>Try again</Button></p>:<>
 <p className="text-sm">Received {read.data?.clock.receivedAgeMinutes==null?'(time not recorded)':`${formatDurationMinutes(read.data.clock.receivedAgeMinutes)} ago`} · {plainLabel(read.data?.clock.state)}{read.data?.clock.responseOverdue?' · Response overdue':''}</p>
 <p className="text-sm">Reply by: {read.data?.clock.responseDueAt?formatBusinessDateTime(read.data.clock.responseDueAt):'Not set'}</p>
 {read.data?.proposedTarget&&<p className="text-sm">Suggested reply time: {read.data.proposedTarget.label}. This is not approved yet, so no deadline is set for you.</p>}
 <p className="text-sm">Task due: {read.data?.clock.taskDueAt?formatBusinessDateTime(read.data.clock.taskDueAt):'Not set'}</p>
 <p className="text-sm">Next action: {read.data?.accountability?.next_action||'Not set. Choose who handles this and what they do next.'}</p>
 {!editing?<Button size="sm" variant="outline" onClick={begin}>{read.data?.accountability?'Change the response plan':'Set the response plan'}</Button>:<form noValidate onSubmit={e=>{e.preventDefault();submit();}} className="space-y-3">
 <Label htmlFor="intake-next-action">Next action</Label><Textarea id="intake-next-action" value={nextAction} minLength={3} maxLength={1000} required onChange={e=>setNextAction(e.target.value)}/>
 <RecordsStaffPicker label="Who is responsible" value={owner} onChange={setOwner} reviewersOnly/><RecordsStaffPicker label="Who to go to if it is late" value={escalation} onChange={setEscalation} reviewersOnly/>
 <Label htmlFor="intake-response-target">Reply by (your local time)</Label><Input id="intake-response-target" type="datetime-local" value={due} required onChange={e=>setDue(e.target.value)}/>
 <Label htmlFor="intake-waiting-reason">Why it is waiting{paused?'':' (only if paused)'}</Label><Textarea id="intake-waiting-reason" value={waiting} maxLength={1000} onChange={e=>setWaiting(e.target.value)} required={paused}/>
 {([['Pause while we wait',paused,setPaused],['We have replied',responded,setResponded],['Request closed',closed,setClosed]] as const).map(([label,value,change])=><label key={label} className="flex min-h-11 items-center gap-2 text-sm md:min-h-8"><input type="checkbox" checked={value} onChange={e=>change(e.target.checked)}/>{label}</label>)}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex gap-2"><Button type="button" variant="outline" disabled={save.isPending} onClick={()=>{if(mayDiscard(dirty))setEditing(false);}}>Cancel</Button><Button type="submit" disabled={save.isPending}>{save.isPending?'Saving…':'Save response plan'}</Button></div>
 </form>}</>}</section>;
}
