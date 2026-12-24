import React from 'react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {Button} from '@/components/ui/button';
export interface ReplyIdentity {channel:string;from:string|null;displayName:string;state:string;canSend:false;}
export function ReplyIdentityNotice({identity}:{identity:ReplyIdentity}){
 return <p className="shrink-0 border-t px-4 py-1.5 text-xs text-muted-foreground" aria-label="Reply sender identity">Replies come from: <strong className="break-words text-foreground">{identity.from??identity.displayName}</strong>. {identity.state}, so nothing is sent from here.</p>;
}
export function InboxReplyIdentity({sourceKey}:{sourceKey:string}){
 const query=useCrmQuery<ReplyIdentity>({queryKey:[`/api/inbox/items/${encodeURIComponent(sourceKey)}/reply-identity`]});
 if(query.isError)return <p role="alert" className="px-4 py-2 text-xs">The reply address could not be checked. <Button variant="outline" className="min-h-11" onClick={()=>void query.refetch()}>Retry</Button></p>;
 if(!query.data)return <p role="status" className="px-4 py-2 text-xs">Checking the reply address…</p>;
 return <ReplyIdentityNotice identity={query.data}/>;
}
