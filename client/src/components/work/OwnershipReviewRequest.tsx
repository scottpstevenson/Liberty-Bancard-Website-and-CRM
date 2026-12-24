import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {apiRequest} from '@/lib/queryClient';
import {useToast} from '@/hooks/use-toast';
import {toastError} from '@/lib/toast-helpers';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogFooter,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {RecordsStaffPicker} from '@/components/crm/RecordsStaffPicker';
type Review={taskId:number;expectedFence:number};
/** A review request is an accountable local record. It grants no linked-record access. */
export function OwnershipReviewDialog({taskId,expectedFence,open,onOpenChange}:Review&{open:boolean;onOpenChange:(open:boolean)=>void}){
 const [assignee,setAssignee]=useState(''),[reviewer,setReviewer]=useState(''),[reason,setReason]=useState(''),[commandId,setCommandId]=useState(()=>crypto.randomUUID());
 const {toast}=useToast();
 const request=useMutation({mutationFn:()=>apiRequest('POST','/api/records/ownership-reviews',{taskId,expectedFence,proposedAssignee:assignee,reviewerId:reviewer,reason,commandId}),
  onSuccess:()=>{onOpenChange(false);setReason('');setCommandId(crypto.randomUUID());toast({title:'Request sent to the manager',description:'The task keeps its current owner until the manager decides.'});},
  onError:(error:Error)=>toastError(error,{title:'The request was not saved'})});
 return <Dialog open={open} onOpenChange={value=>{if(!request.isPending)onOpenChange(value);}}><DialogContent><DialogHeader><DialogTitle>Ask a manager to assign this task</DialogTitle><DialogDescription>Choose who should own it and who decides. The owner does not change until the manager approves.</DialogDescription></DialogHeader>
 {open&&<><div className="space-y-4"><RecordsStaffPicker label="Proposed owner" value={assignee} onChange={setAssignee}/><RecordsStaffPicker label="Manager who decides" value={reviewer} onChange={setReviewer} reviewersOnly/><div className="space-y-2"><Label htmlFor={`ownership-reason-${taskId}`}>Reason (at least 10 characters)</Label><Textarea id={`ownership-reason-${taskId}`} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></div></div>
 <DialogFooter><Button variant="outline" disabled={request.isPending} onClick={()=>onOpenChange(false)}>Cancel</Button><Button disabled={request.isPending||!assignee||!reviewer||reason.trim().length<10} onClick={()=>request.mutate()}>{request.isPending?'Sending…':'Send request'}</Button></DialogFooter></>}
 </DialogContent></Dialog>;
}
export function OwnershipReviewRequest(props:Review){
 const [open,setOpen]=useState(false);
 return <><Button variant="outline" size="sm" className="min-h-11 lg:min-h-0" onClick={()=>setOpen(true)}>Ask a manager to assign it</Button><OwnershipReviewDialog {...props} open={open} onOpenChange={setOpen}/></>;
}
