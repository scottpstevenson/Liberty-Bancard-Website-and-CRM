import {SavedViewTeamSharing} from './SavedViewTeamSharing';
import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {RecordsStaffPicker} from './RecordsStaffPicker';
export function SavedViewSharing({viewId}:{viewId:number}){
 const [member,setMember]=useState(''),path=`/api/records/views/${viewId}/grants`,read=useCrmQuery<{memberId:string;name:string;email:string}[]>({queryKey:[path]});
 const change=useMutation({mutationFn:({memberId,revoke}:{memberId:string;revoke:boolean})=>apiRequest('POST',`/api/records/views/${viewId}/share`,{memberId,revoke,commandId:crypto.randomUUID()}),onSuccess:()=>{setMember('');void queryClient.invalidateQueries({queryKey:[path]});}});
 return <section className="border-t pt-3 space-y-3"><h3 className="font-medium text-sm">Share view preferences</h3><p className="text-xs text-muted-foreground">Selected staff can read this view. Their existing record permissions still apply. They can duplicate it into a personal view.</p><RecordsStaffPicker label="Staff recipient" value={member} onChange={setMember}/><Button variant="outline" size="sm" disabled={!member||change.isPending} onClick={()=>change.mutate({memberId:member,revoke:false})}>Share with selected staff</Button>
 {read.isError?<p role="alert" className="text-sm">View sharing unavailable. <Button variant="ghost" onClick={()=>void read.refetch()}>Retry</Button></p>:<ul className="text-sm space-y-2">{read.data?.map(p=><li key={p.memberId} className="flex gap-2 items-center justify-between"><span>{p.name||p.email} · {p.email}</span><Button variant="outline" size="sm" disabled={change.isPending} onClick={()=>change.mutate({memberId:p.memberId,revoke:true})}>Revoke</Button></li>)}</ul>}{change.isError&&<p role="alert" className="text-sm text-destructive">{change.error.message}</p>}
 <SavedViewTeamSharing viewId={viewId}/></section>;
}
