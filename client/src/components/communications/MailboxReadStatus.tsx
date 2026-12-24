import React from 'react';
export interface MailboxStatus {id:string;label:string;state:string;failed:boolean;partial:boolean;lastSyncAt:string|null;}
export function MailboxReadStatus({sources,onRetry}:{sources:MailboxStatus[];onRetry:()=>void}){
 const failed=sources.filter(source=>source.failed),partial=sources.filter(source=>source.partial);
 return <div aria-label="Mailbox status" className="text-xs text-muted-foreground" data-testid="mailbox-read-status">
  <div className="flex items-start gap-2"><details className="min-w-0 flex-1"><summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground">Mailbox status · {failed.length} failed · {partial.length} partial</summary>
   <ul className="space-y-2 pb-2">{sources.map(source=><li key={source.id}><strong>{source.label}</strong> · {source.state}<p>Source last sync: {source.lastSyncAt?new Date(source.lastSyncAt).toLocaleString():'Not observed'}</p></li>)}</ul>
   <p className="pb-2">Search covers retained CRM messages before pagination, Gmail mailbox search and Sales sender/subject search. More source pages may be available.</p>
  </details><button type="button" className="min-h-11 shrink-0 rounded-md border bg-background px-3 text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" onClick={onRetry}>Retry mailboxes</button></div>
  {failed.length>0&&<p role="status" className="pb-1 text-destructive">{failed.map(source=>source.label).join(', ')} unavailable. Showing permitted results from other mailboxes.</p>}
  {partial.length>0&&<p className="pb-1">More retained messages are available. Load further pages below.</p>}
 </div>;
}
