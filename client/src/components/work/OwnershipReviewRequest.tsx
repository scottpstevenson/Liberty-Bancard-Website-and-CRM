import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {apiRequest} from '@/lib/queryClient';
import {useToast} from '@/hooks/use-toast';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {RecordsStaffPicker} from '@/components/crm/RecordsStaffPicker';
/** A review request is an accountable local record. It grants no linked-record access. */
export function OwnershipReviewRequest({taskId,expectedFence}:{taskId:number;expectedFence:number}){
 const [open,setOpen]=useState(false),[assignee,setAssignee]=useState(''),[reviewer,setReviewer]=useState(''),[reason,setReason]=useState(''),[commandId,setCommandId]=useState(()=>crypto.randomUUID());
 const {toast}=useToast();
 const request=useMutation({mutationFn:()=>apiRequest('POST','/api/records/ownership-reviews',{taskId,expectedFence,proposedAssignee:assignee,reviewerId:reviewer,reason,commandId}),
  onSuccess:()=>{setOpen(false);setReason('');setCommandId(crypto.randomUUID());toast({title:'Ownership review requested',description:'The manager can review the exact task. Existing access restrictions remain in effect.'});},
  onError:(e:Error)=>toast({title:'Review request not saved',description:e.message,variant:'destructive'})});
 return <><Button variant="ghost" size="sm" className="h-auto p-0" onClick={()=>setOpen(true)}>Request ownership review</Button><Dialog open={open} onOpenChange={value=>{if(!request.isPending)setOpen(value);}}><DialogContent><DialogHeader><DialogTitle>Review task ownership</DialogTitle><DialogDescription>Ask a named manager to review the linked record and proposed assignee. This request does not transfer ownership.</DialogDescription></DialogHeader>
 {open&&<><RecordsStaffPicker label="Proposed assignee" value={assignee} onChange={setAssignee}/><RecordsStaffPicker label="Review manager" value={reviewer} onChange={setReviewer} reviewersOnly/><Label htmlFor={`ownership-reason-${taskId}`}>Reason and requested handoff</Label><Textarea id={`ownership-reason-${taskId}`} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/><Button disabled={request.isPending||!assignee||!reviewer||reason.trim().length<10} onClick={()=>request.mutate()}>{request.isPending?'Saving…':'Request review'}</Button></>}
 </DialogContent></Dialog></>;
}
