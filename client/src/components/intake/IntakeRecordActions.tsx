import {MetaFeedback} from "./MetaFeedback";
import { Link as DashboardLink } from "wouter";
import {intakeDrawerSelection} from "@/lib/crm-destination-state";
import {IntakeStatementReview} from "./IntakeStatementReview";
import type {TaskEvidence} from "@shared/task-evidence";
import {Link,useSearch,useLocation} from "wouter";
import {IntakeAccountability} from "./IntakeAccountability";
import {useRef,useState,createContext,useContext,type ReactNode} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmActorIdentity,useCrmQuery} from '@/hooks/use-crm-query';
import {useAuth} from '@/hooks/use-auth';
import {taskSelectionHref} from '@/lib/crm-destination-state';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {useToast} from '@/hooks/use-toast';
import {Button} from '@/components/ui/button';
import {Sheet,SheetContent,SheetHeader,SheetTitle,SheetDescription} from '@/components/ui/sheet';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Label} from '@/components/ui/label';
import {Badge} from '@/components/ui/badge';
import {EmailPreviewContent} from '@/components/EmailPreviewModal';
import {CrmDataState} from '@/components/crm/CrmPresentation';
import {Skeleton} from '@/components/ui/skeleton';
import {submissionHome} from '@shared/submissions';
import {ApproveRequestsForm,RejectRequestsForm,NEW_REQUESTS_PATH} from '@/components/crm/NewRequestDecision';
import type {NewRequestPreviewPage} from '@shared/new-requests';
import {mayDiscard} from '@/lib/discard-changes';
import {humanErrorMessage} from '@/lib/api-error';
import {formatBusinessDateTime,plural} from '@shared/crm-format';
import {Mail,ClipboardList,RefreshCw} from 'lucide-react';
export type IntakeKind='forms'|'merchants'|'applications'|'introductions'|'referrals'|'merchant_referrals';
type Delivery={state:string;updated_at:string;blocked_reason?:string;last_error?:string;subject?:string;html_body?:string;text_body?:string;attempt_count?:number};
type Match={id:number;name:string;basis:string};
type RecordDetail={identityMatches?:{contacts:Match[];companies:Match[];hasMore:boolean;policy:string};taskEvidence?:TaskEvidence|null;submittedAnswers?:Array<{label:string;value:string}>;source:{source_class?:string;name:string|null;email:string|null;status:string;received_at:string;contact_id?:number|null};recipientMeaning:string;operation:{ready:boolean}|null;nextSteps:string[];notifications:Array<{id:number;title:string;created_at:string}>;tasks:Array<{id:number;title:string;status:string;assigned_to:string|null;due_date:string|null}>;receipts:Delivery[];alerts:Delivery[];correspondence:Delivery[];href:string};
type Preview={to:string;subject:string;html:string;text:string;hash:string};
export const intakeDeliveryStateLabel=(value:string)=>({accepted:'Accepted by the mail server',sent:'Accepted by the mail server',uncertain:'Result unknown, do not resend',blocked:'Waiting',prepared:'Prepared',attempting:'Attempt in progress',suppressed:'Suppressed',failed:'Failed',pending:'Pending'}[value]??value.replaceAll('_',' '));
function Deliveries({items,empty}:{items:Delivery[];empty:string}) {const {user}=useAuth();return items.length?<ul className="space-y-3">{items.map((item,i)=><li key={i} className="rounded-lg border p-3 text-sm space-y-1"><Badge variant="outline">{intakeDeliveryStateLabel(item.state)}</Badge>{item.subject&&<p className="font-medium">{item.subject}</p>}<p className="text-xs text-muted-foreground">{formatBusinessDateTime(item.updated_at)}{item.attempt_count!==undefined?` · ${plural(item.attempt_count,'attempt')}`:''}</p>{user?.role==='admin'&&(item.blocked_reason||item.last_error)&&<details><summary className="cursor-pointer py-2">Why it was not sent</summary><p>{(item.blocked_reason||item.last_error)?.replaceAll('_',' ')}</p></details>}{item.html_body&&<details><summary className="cursor-pointer py-2">View recorded email</summary><EmailPreviewContent subject={item.subject} body={item.html_body} showComplianceNotice={false}/></details>}</li>)}</ul>:<p className="text-sm text-muted-foreground">{empty}</p>;}
const sentence=(value:string)=>{const text=value.replaceAll('_',' ');return text.charAt(0).toUpperCase()+text.slice(1);};
/** The approval step for a website lead that is still hidden from the Pipeline. Shown only while it is waiting. */
function LeadApproval({id,onDecided}:{id:string;onDecided:()=>void}){
 const [open,setOpen]=useState<'approve'|'reject'|null>(null);const [message,setMessage]=useState<{text:string;approved:boolean}|null>(null);
 const waiting=useCrmQuery<NewRequestPreviewPage>({queryKey:[`${NEW_REQUESTS_PATH}/preview`,id],staleTime:0,queryFn:async({signal})=>(await apiRequest('POST',`${NEW_REQUESTS_PATH}/preview`,{ids:[id]},undefined,signal)).json()});
 const item=waiting.data?.items?.[0];
 if(message)return <p role="status" className="rounded-lg border bg-muted/50 p-3 text-sm">{message.text}{message.approved&&<> <DashboardLink className="font-medium underline underline-offset-4" href="/dashboard/pipeline">Open the Pipeline</DashboardLink></>}</p>;
 if(!item?.row||item.blocked)return null;
 return <section className="overflow-hidden rounded-lg border" data-testid="lead-approval"><div className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><h3 className="font-semibold">This lead is waiting for approval</h3><p className="text-sm text-muted-foreground">Its deal is not in the Pipeline yet.{item.row.likelySpam?` Possible spam: ${item.row.spamReasons.join('. ')}.`:''}</p></div>{!open&&<div className="flex flex-wrap gap-2"><Button size="sm" className="min-h-11 md:min-h-9" onClick={()=>setOpen('approve')}>Approve and assign</Button><Button size="sm" variant="outline" className="min-h-11 md:min-h-9" onClick={()=>setOpen('reject')}>Reject</Button></div>}</div>{open&&<div className="border-t">{open==='approve'?<ApproveRequestsForm ids={[id]} onCancel={()=>setOpen(null)} onDone={text=>{setMessage({text,approved:true});onDecided();}}/>:<RejectRequestsForm rows={[item.row]} onCancel={()=>setOpen(null)} onDone={text=>{setMessage({text,approved:false});onDecided();}}/>}</div>}</section>;
}
/** Applications and introductions are decided on their own page, where the whole file is. This opens that one record there. */
function DecideAtHome({kind,id}:{kind:IntakeKind;id:string}){
 const home=kind==='forms'?null:submissionHome({kind,id});
 if(!home)return null;
 return <section className="flex flex-wrap items-center gap-3 rounded-lg border p-4" data-testid="submission-home"><p className="min-w-0 flex-1 text-sm">{kind==='referrals'?'This referral is kept under Partners.':`Approve or decline this in ${home.label}. It stays there afterwards.`}</p><Button asChild size="sm" className="min-h-11 md:min-h-9"><DashboardLink href={home.href}>Open in {home.label}</DashboardLink></Button></section>;
}
const IntakeDrawerHost=createContext(false);
export function IntakeRecordDrawerProvider({children}:{children:ReactNode}){
 const search=useSearch(),selected=intakeDrawerSelection(search),kind=selected?.kind,id=selected?.id,actor=useCrmActorIdentity();
 const valid=!!selected;
 return <IntakeDrawerHost.Provider value={true}>{children}{valid&&<IntakeRecordActions key={`${actor}:${kind}:${id}`} kind={kind as IntakeKind} id={id!} drawerOnly/>}</IntakeDrawerHost.Provider>;
}
export function IntakeRecordActions({kind,id,drawerOnly=false,label}:{kind:IntakeKind;id:string;drawerOnly?:boolean;label?:string}) {
 const actor=useCrmActorIdentity();
 return <IntakeRecordActionsForActor key={`${actor}:${kind}:${id}`} kind={kind} id={id!} drawerOnly={drawerOnly} label={label}/>;
}
function IntakeRecordActionsForActor({kind,id,drawerOnly=false,label}:{kind:IntakeKind;id:string;drawerOnly?:boolean;label?:string}) {
 const search=useSearch();const [,navigate]=useLocation();const selected=intakeDrawerSelection(search);const hosted=useContext(IntakeDrawerHost);const open=(!hosted||drawerOnly)&&selected?.kind===kind&&selected?.id===id;const setOpen=(value:boolean)=>{const next=new URLSearchParams(window.location.search);if(value){next.set('reviewKind',kind);next.set('reviewId',id);}else{next.delete('reviewKind');next.delete('reviewId');}navigate(window.location.pathname+'?'+next.toString()+window.location.hash);};const {user}=useAuth();const {toast}=useToast();
 const planDirty=useRef(false),emailDirty=useRef(false);
 const requestOpen=(value:boolean)=>{if(!value&&!mayDiscard(planDirty.current||emailDirty.current))return;planDirty.current=false;emailDirty.current=false;setOpen(value);};
 const [subject,setSubject]=useState('Following up on your Liberty Bancard submission');
 const [body,setBody]=useState('Thank you for your submission. Our team is reviewing the information you shared.\n\nIf you would like to discuss the next steps, choose a time to speak with us using the link below.');
 const [preview,setPreview]=useState<Preview|null>(null);const [commandKey,setCommandKey]=useState(()=>crypto.randomUUID());
 const path=`/api/intake-center/records/${kind}/${encodeURIComponent(id)}`;
 const read=useCrmQuery<RecordDetail>({queryKey:[path],enabled:open,refetchInterval:open?15000:false});
 const refresh=()=>Promise.all([queryClient.invalidateQueries({queryKey:[path]}), queryClient.invalidateQueries({queryKey:[`/api/intake-center/triage/${kind}`]}), queryClient.invalidateQueries({queryKey:['/api/intake-center/submissions']})]);
 const previewEmail=useMutation({mutationFn:async()=>{const res=await apiRequest('POST',`${path}/preview`,{subject,body});return res.json() as Promise<Preview>;},onSuccess:setPreview,onError:(e:Error)=>toast({title:'The preview could not be made',description:humanErrorMessage(e,'Check the subject and message, then try again.'),variant:'destructive'})});
 const send=useMutation({mutationFn:async()=>{if(!preview)throw Error('Preview this email first.');const res=await apiRequest('POST',`${path}/send`,{subject,body,previewHash:preview.hash,commandKey});return res.json();},onSuccess:()=>{toast({title:'Email queued',description:'It will go out shortly. Check back here for the result.'});emailDirty.current=false;setPreview(null);setCommandKey(crypto.randomUUID());void refresh();},onError:(e:Error)=>toast({title:'The email was not queued',description:humanErrorMessage(e,'Preview it again, then try again.'),variant:'destructive'})});
 const task=useMutation({mutationFn:()=>apiRequest('POST',`${path}/task`,{}),onSuccess:()=>{toast({title:'Follow-up task ready'});void refresh();},onError:(e:Error)=>toast({title:'The task was not created',description:humanErrorMessage(e,'Try again.'),variant:'destructive'})});
 const edit=(which:'subject'|'body',value:string)=>{emailDirty.current=true;which==='subject'?setSubject(value):setBody(value);setPreview(null);setCommandKey(crypto.randomUUID());};
 return <>{!drawerOnly&&<Button variant="outline" size="sm" className="min-h-11 gap-2 whitespace-normal lg:min-h-9" onClick={e=>{e.stopPropagation();setOpen(true);}} data-testid={`intake-actions-${kind}-${id}`}>{!label&&<ClipboardList className="h-4 w-4 shrink-0"/>}{label??'Review & next steps'}</Button>}
 <Sheet open={open} onOpenChange={requestOpen}><SheetContent onClick={event=>event.stopPropagation()} className="w-full sm:max-w-2xl overflow-y-auto" data-testid="intake-record-drawer"><SheetHeader><SheetTitle>Review &amp; next steps</SheetTitle><SheetDescription>What they sent, who is handling it and what has been said.</SheetDescription></SheetHeader>
 {read.isLoading?<Skeleton className="h-80 mt-6"/>:read.isError||!read.data?<CrmDataState state="unavailable" message="This submission could not be loaded." onRetry={()=>void read.refetch()}/>:<div className="mt-6 space-y-7">
 <section><h3 className="font-semibold text-xl break-words">{read.data.source.name||'Submission'}</h3><p className="mt-1 text-sm text-muted-foreground">{sentence(read.data.source.status||'Status not recorded')} · received {read.data.source.received_at?formatBusinessDateTime(read.data.source.received_at):'time not recorded'}</p><p className="mt-1 text-sm break-all">{read.data.recipientMeaning}: {read.data.source.email||'No email given'}</p></section>
 <section><h3 className="font-semibold mb-3">Submitted information</h3>{read.data.submittedAnswers?.length?<dl className="grid gap-3 sm:grid-cols-2">{read.data.submittedAnswers.map(answer=><div key={answer.label} className={answer.label==='Original message'?'sm:col-span-2':''}><dt className="text-xs text-muted-foreground">{answer.label}</dt><dd className="text-sm whitespace-pre-wrap break-words">{answer.value}</dd></div>)}</dl>:<p className="text-sm text-muted-foreground">No answers can be shown here. Open the full record to see what was sent.</p>}</section>
 {kind==='forms'?<LeadApproval id={id} onDecided={()=>void refresh()}/>:<DecideAtHome kind={kind} id={id}/>}
 {kind==='forms'&&user?.role==='admin'&&<MetaFeedback key={id} id={id}/>}
 <IntakeAccountability kind={kind} id={id} label={read.data.source.name||"Submission"} sourceClass={read.data.source.source_class} onDirty={value=>{planDirty.current=value;}} onDeleted={()=>setOpen(false)}/>
 {read.data.taskEvidence&&<IntakeStatementReview evidence={read.data.taskEvidence} onCreated={()=>void refresh()}/>}
 <section aria-label="Company and contact matches"><h3 className="font-semibold mb-3">Company and contact matches</h3><p className="text-sm text-muted-foreground">{read.data.identityMatches?.policy??'Possible matches could not be checked. Refresh, then look again.'}</p>{(['contacts','companies'] as const).map(type=><div key={type} className="mt-3"><h4 className="font-medium capitalize">{type}</h4>{read.data.identityMatches?.[type].length?<ul>{read.data.identityMatches[type].map(match=><li key={match.id} className="py-2 text-sm"><Link className="underline" href={`/dashboard/${type}/${match.id}`}>{match.name||'Unnamed record'}</Link> · {match.basis==='recorded_link'?'Linked to this submission':match.basis==='email_candidate'?'Same email address. Check it is the same person.':'Company of a contact with the same email. Check it before linking.'}</li>)}</ul>:<p className="text-sm">None found.</p>}</div>)}{read.data.identityMatches?.hasMore&&<p className="text-sm">Showing the first ten of each. Search Contacts or Companies to see more.</p>}</section>
 <section><h3 className="font-semibold mb-3">Next steps</h3><ol className="space-y-2 list-decimal pl-5 text-sm">{read.data.nextSteps.map(s=><li key={s}>{s}</li>)}</ol><a className="inline-flex min-h-11 items-center text-sm underline mt-2" href={read.data.href}>See it in the full list</a></section>
 <section><div className="flex justify-between gap-3 items-center mb-3"><h3 className="font-semibold">Follow-up tasks</h3>{read.data.tasks.length===0&&<Button variant="outline" size="sm" disabled={task.isPending} onClick={()=>task.mutate()}>Find or create task</Button>}</div>{read.data.tasks.length?read.data.tasks.map(t=><a key={t.id} href={taskSelectionHref(t.id)} className="block border rounded-lg p-3 text-sm mb-2"><span className="font-medium">{t.title}</span><p>{sentence(t.status)} · {t.assigned_to||'Unassigned'}</p>{t.due_date&&<p>Due {formatBusinessDateTime(t.due_date)}</p>}</a>):<p className="text-sm text-muted-foreground">No follow-up task yet.</p>}</section>
 <section><h3 className="font-semibold mb-3">Alerts in the CRM</h3>{read.data.notifications.length?read.data.notifications.map(n=><p key={n.id} className="text-sm border rounded-lg p-3">{n.title} · {formatBusinessDateTime(n.created_at)}</p>):<p className="text-sm text-muted-foreground">No alert was made for this submission.</p>}</section>
 <section><h3 className="font-semibold mb-3">Staff email alerts</h3><p className="text-xs text-muted-foreground mb-2">{user?.role==='admin'?'Recipient: scott@libertybancard.com. ':''}These go to staff only.</p><Deliveries items={read.data.alerts} empty="No alert has been emailed to staff."/></section>
 <section><h3 className="font-semibold mb-3">Confirmation email</h3><Deliveries items={read.data.receipts} empty="No confirmation email has been sent."/></section>
 <section className="border-t pt-5 space-y-3"><h3 className="font-semibold flex gap-2 items-center"><Mail className="h-4 w-4"/>Email this requester</h3><p className="text-sm text-muted-foreground">For questions about this submission. For a referral, it goes to the person who referred the business. It does not add anyone to marketing.</p><Label htmlFor={`intake-subject-${kind}-${id}`}>Subject</Label><Input id={`intake-subject-${kind}-${id}`} value={subject} maxLength={180} onChange={e=>edit('subject',e.target.value)}/><Label htmlFor={`intake-message-${kind}-${id}`}>Message</Label><Textarea id={`intake-message-${kind}-${id}`} value={body} maxLength={8000} rows={6} onChange={e=>edit('body',e.target.value)}/><Button variant="outline" disabled={!read.data.source.email||previewEmail.isPending||send.isPending} onClick={()=>previewEmail.mutate()}>Preview email</Button>
 {preview&&<div className="space-y-3 border rounded-xl p-3" data-testid="intake-email-preview"><p className="text-sm break-all">To: {preview.to}</p><EmailPreviewContent subject={preview.subject} body={preview.html} showComplianceNotice={false}/>{user?.role==='admin'?<Button disabled={send.isPending} onClick={()=>send.mutate()} data-testid="intake-send-email">{send.isPending?'Queuing…':'Send this email'}</Button>:<p className="text-sm text-muted-foreground">An administrator can send this previewed email.</p>}</div>}
 </section><section><h3 className="font-semibold mb-3">Messages sent from this request</h3><Deliveries items={read.data.correspondence} empty="No emails have been sent from here."/>{read.data.source.contact_id&&<DashboardLink className="inline-flex min-h-11 items-center text-sm underline" href={`/dashboard/contacts/${read.data.source.contact_id}?area=conversations&section=comm-timeline`}>See all messages with this contact</DashboardLink>}</section><Button variant="outline" className="gap-2" onClick={()=>void read.refetch()}><RefreshCw className="h-4 w-4"/>Refresh</Button><p className="text-xs text-muted-foreground">“Accepted” means a mail server took the email. It does not prove it reached the inbox. An email with an unknown result is never sent again automatically.</p>
 </div>}
 </SheetContent></Sheet></>;
}
