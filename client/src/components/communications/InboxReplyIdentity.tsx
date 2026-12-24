import React from 'react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {Button} from '@/components/ui/button';
export interface ReplyIdentity {channel:string;from:string|null;displayName:string;state:string;canSend:false;}
export function ReplyIdentityNotice({identity}:{identity:ReplyIdentity}){
 return <p className="border-t px-4 py-2 text-xs text-muted-foreground" aria-label="Reply sender identity">Reply sender: <strong className="break-all text-foreground">{identity.from??identity.displayName}</strong> · {identity.channel} · {identity.state}. Sending remains subject to the existing runtime gates.</p>;
}
export function InboxReplyIdentity({sourceKey}:{sourceKey:string}){
 const query=useCrmQuery<ReplyIdentity>({queryKey:[`/api/inbox/items/${encodeURIComponent(sourceKey)}/reply-identity`]});
 if(query.isError)return <p role="alert" className="px-4 py-2 text-xs">Reply sender could not be verified. <Button variant="outline" size="sm" onClick={()=>void query.refetch()}>Retry sender</Button></p>;
 if(!query.data)return <p role="status" className="px-4 py-2 text-xs">Reading reply sender…</p>;
 return <ReplyIdentityNotice identity={query.data}/>;
}
