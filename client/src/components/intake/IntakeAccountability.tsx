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
import {formatBusinessDateTime,formatDurationMinutes} from '@shared/crm-format';
import type {IntakeKind} from './IntakeRecordActions';
type Row={version:number;next_action:string;owner_id:string;escalation_owner_id:string;response_due_at:string;waiting_reason:string|null;paused_at:string|null;responded_at:string|null;closed_at:string|null};
type Model={proposedTarget?:{label:string;approval:string;policy:string};accountability:Row|null;clock:{receivedAgeMinutes:number|null;responseOverdue:boolean;responseDueAt:string|null;taskDueAt:string|null;state:string};policy:string};
const localDate=(iso:string)=>{const d=new Date(iso);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export function IntakeAccountability({kind,id,label,sourceClass,onDeleted}:{kind:IntakeKind;id:string;label:string;sourceClass?:string;onDeleted:()=>void}){
 const path=`/api/records/intake/${kind}/${encodeURIComponent(id)}/accountability`,read=useCrmQuery<Model>({queryKey:[path]});
 const [version,setVersion]=useState(0);
 const [editing,setEditing]=useState(false),[nextAction,setNextAction]=useState(''),[owner,setOwner]=useState(''),[escalation,setEscalation]=useState(''),[due,setDue]=useState(''),[waiting,setWaiting]=useState(''),[paused,setPaused]=useState(false),[responded,setResponded]=useState(false),[closed,setClosed]=useState(false),[error,setError]=useState(''),[commandId,setCommandId]=useState(()=>crypto.randomUUID());
 const begin=()=>{const r=read.data?.accountability;setVersion(r?.version??0);setNextAction(r?.next_action??'');setOwner(r?.owner_id??'');setEscalation(r?.escalation_owner_id??'');setDue(r?.response_due_at?localDate(r.response_due_at):'');setWaiting(r?.waiting_reason??'');setPaused(!!r?.paused_at);setResponded(!!r?.responded_at);setClosed(!!r?.closed_at);setError('');setCommandId(crypto.randomUUID());setEditing(true);};
 useEffect(()=>{if(!editing)return;const before=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[editing]);
 const save=useMutation({mutationFn:()=>apiRequest('POST','/api/records/intake/accountability',{sourceKind:kind,sourceId:id,expectedVersion:version,commandId,nextAction,ownerId:owner,escalationOwnerId:escalation,responseDueAt:new Date(due).toISOString(),waitingReason:waiting.trim()||null,paused,responded,closed}),onSuccess:()=>{setEditing(false);void queryClient.invalidateQueries({queryKey:[path]});void queryClient.invalidateQueries({queryKey:[`/api/intake-center/triage/${kind}`]});},onError:(e:Error)=>setError(e.message)});
 return <section className="rounded-lg border p-4 space-y-3"><h3 className="font-semibold">Response and accountability</h3>
 {!editing&&(kind==="forms"&&["sales_request","support_request","fulfillment_request"].includes(sourceClass??"")?
 read.data?.accountability?.closed_at?<RequestTrashAction key={id+":"+read.data.accountability.version} id={id} label={label} version={read.data.accountability.version} onDone={onDeleted}/>:<p className="text-sm text-muted-foreground">Close the request before moving it to Trash. The original submission is retained.</p>:
 <p className="text-sm text-muted-foreground">This submission is retained for review. Close the follow-up here to keep its history.</p>)}{read.isLoading?<p role="status" className="text-sm">Loading service target…</p>:read.isError?<p role="alert" className="text-sm">Service target unavailable. <Button variant="ghost" onClick={()=>void read.refetch()}>Retry</Button></p>:<>
 <p className="text-sm">Received {read.data?.clock.receivedAgeMinutes==null?'at an unrecorded time':`${formatDurationMinutes(read.data.clock.receivedAgeMinutes)} ago`} · {read.data?.clock.state.replaceAll('_',' ')}{read.data?.clock.responseOverdue?' · Response overdue':''}</p>
 <p className="text-sm">Response target: {read.data?.clock.responseDueAt?formatBusinessDateTime(read.data.clock.responseDueAt):'Not agreed / recorded'}</p>
 {read.data?.proposedTarget&&<p className="text-sm">Proposed service target: {read.data.proposedTarget.label} · Pending Matt approval. No deadline is applied automatically.</p>}
 <p className="text-sm">Task due {read.data?.clock.taskDueAt?formatBusinessDateTime(read.data.clock.taskDueAt):'not set'}</p>
 <p className="text-sm">Next action: {read.data?.accountability?.next_action||'Needs an accountable reviewer'}</p><p className="text-xs text-muted-foreground">{read.data?.policy}</p>
 {!editing?<Button size="sm" variant="outline" onClick={begin}>Record next action</Button>:<form onSubmit={e=>{e.preventDefault();save.mutate();}} className="space-y-3">
 <Label htmlFor="intake-next-action">Next action</Label><Textarea id="intake-next-action" value={nextAction} minLength={3} maxLength={1000} required onChange={e=>setNextAction(e.target.value)}/>
 <RecordsStaffPicker label="Accountable reviewer" value={owner} onChange={setOwner} reviewersOnly/><RecordsStaffPicker label="Escalation reviewer" value={escalation} onChange={setEscalation} reviewersOnly/>
 <Label htmlFor="intake-response-target">Agreed response target ({Intl.DateTimeFormat().resolvedOptions().timeZone})</Label><Input id="intake-response-target" type="datetime-local" value={due} required onChange={e=>setDue(e.target.value)}/>
 <Label htmlFor="intake-waiting-reason">Waiting reason</Label><Textarea id="intake-waiting-reason" value={waiting} maxLength={1000} onChange={e=>setWaiting(e.target.value)} required={paused}/>
 {([['Paused while waiting',paused,setPaused],['First response recorded',responded,setResponded],['Request closed',closed,setClosed]] as const).map(([label,value,change])=><label key={label} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value} onChange={e=>change(e.target.checked)}/>{label}</label>)}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex gap-2"><Button type="button" variant="outline" disabled={save.isPending} onClick={()=>{if(window.confirm('Discard the unsaved response plan?'))setEditing(false);}}>Cancel</Button><Button type="submit" disabled={save.isPending||!owner||!escalation||!due||nextAction.trim().length<3||(paused&&waiting.trim().length<3)}>Save response plan</Button></div>
 </form>}</>}</section>;
}
