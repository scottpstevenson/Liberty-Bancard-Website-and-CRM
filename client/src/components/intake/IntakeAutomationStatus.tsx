import {useCrmQuery} from '@/hooks/use-crm-query';
import {useAuth} from '@/hooks/use-auth';
import {useMutation} from '@tanstack/react-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {formatBusinessDateTime,plural} from '@shared/crm-format';
import {Button} from '@/components/ui/button';
import {ChevronDown} from 'lucide-react';
import {Badge} from '@/components/ui/badge';
import {useToast} from '@/hooks/use-toast';
import {InboundAcknowledgementCard} from '@/components/dashboard/InboundAcknowledgementCard';
import {LeadFollowupCard} from '@/components/dashboard/LeadFollowupCard';
export function IntakeAutomationStatus({defaultOpen=false}:{defaultOpen?:boolean}){
 const {user}=useAuth();const {toast}=useToast();
 const key='/api/intake-center/status';
 const read=useCrmQuery<{backgroundProfile:string;enabledAt:string|null;capability:{enabled:boolean;expiresAt?:string|null;sourceClasses:string[]};heartbeat:{at:string;failed:number}|null}>({queryKey:[key],refetchInterval:30000});
 const enable=useMutation({mutationFn:()=>apiRequest('POST','/api/intake-center/enable',{enable:true}),onSuccess:()=>{void queryClient.invalidateQueries({queryKey:[key]});void queryClient.invalidateQueries({queryKey:['/api/admin/inbound-acknowledgements/status']});toast({title:'Confirmation emails and follow-up enabled',description:'This applies to new submissions only. Cold outreach stays paused.'});},onError:(e:Error)=>toast({title:'Confirmation emails and follow-up were not enabled',description:e.message,variant:'destructive'})});
 const active=!!read.data?.enabledAt&&read.data.capability.enabled&&(!read.data.capability.expiresAt||Date.parse(read.data.capability.expiresAt)>Date.now())&&['sales_request','support_request','fulfillment_request','partner_application_request','privacy_request','intake_submission_request'].every(c=>read.data!.capability.sourceClasses.includes(c));
 return <details open={defaultOpen||undefined} className="group rounded-lg border bg-card px-4" data-testid="intake-automation-status"><summary className="cursor-pointer flex min-h-11 flex-wrap gap-3 items-center text-sm font-medium">Automatic confirmations and follow-up <Badge variant={active?'default':'secondary'}>{read.isError?'Status unavailable':read.isLoading?'Loading…':active?(read.data?.backgroundProfile==='off'?'Configured, but not running':'Enabled for new submissions'):'Setup needed'}</Badge><ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" /></summary><div className="space-y-4 border-t py-4"><p className="text-sm text-muted-foreground">When someone sends a form, this emails them a confirmation, alerts staff and creates a follow-up task. For a referral, the confirmation goes to the person who referred the business. It does not start cold outreach.</p>{read.isError?<p role="alert">Automation status could not be loaded. Refresh to try again.</p>:<><p className="text-sm">Last follow-up check: {read.data?.heartbeat?`${formatBusinessDateTime(read.data.heartbeat.at)}${read.data.heartbeat.failed?` · ${plural(read.data.heartbeat.failed,'form type')} could not be checked and will be tried again`:''}`:'Has not run yet'}</p>{!active&&user?.role==='admin'&&<Button disabled={enable.isPending||read.isLoading} onClick={()=>enable.mutate()}>Enable confirmation emails and follow-up</Button>}</>}<InboundAcknowledgementCard canControl={user?.role==='admin'}/>{(user?.role==='admin'||user?.role==='manager')&&<LeadFollowupCard canControl={user.role==='admin'}/>}</div></details>;
}
