import React from 'react';
import {formatAge,formatBusinessDateTime,NOT_RECORDED} from '@shared/crm-format';
export interface MailboxStatus {id:string;label:string;state:string;failed:boolean;partial:boolean;lastSyncAt:string|null;
 /** Older messages still being copied into the CRM. null when this source has none to copy. */
 loading?:{percent:number|null}|null;newestMessageAt?:string|null;
 /** Kept by the CRM itself, so there is no outside sync to time. */
 local?:boolean;}
const when=(value:string|null|undefined)=>value?`${formatAge(value)} ago (${formatBusinessDateTime(value)})`:NOT_RECORDED;
export const historyWords=(loading:{percent:number|null})=>loading.percent?`History loading, ${loading.percent}%`:'History loading has not started';
/** One quiet line while every source is read; it steps forward when something is missing. `note` adds what the list covers. On a phone the
 * healthy line is left out, so the messages start higher. */
export function MailboxReadStatus({sources,onRetry,note}:{sources:MailboxStatus[];onRetry:()=>void;note?:React.ReactNode}){
 const failed=sources.filter(source=>source.failed),off=sources.filter(source=>!source.failed&&source.state==='Not connected'),loading=sources.filter(source=>source.loading&&!source.failed);
 // The slowest source is the honest figure for the whole list.
 const slowest=loading.length?Math.min(...loading.map(source=>source.loading!.percent??0)):null;
 const summary=[failed.length?`${failed.length} not available`:'',off.length?`${off.length} not connected`:'',slowest!==null?`${historyWords({percent:slowest})}`:''].filter(Boolean).join(' · ')||(!sources.length?'Checking…':sources.some(source=>source.state==='Loading')?'Loading…':'All sources read');
 const healthy=!failed.length&&!loading.length&&!sources.some(source=>!['OK','Loading'].includes(source.state));
 return <div aria-label="Source status" className={healthy?"text-xs text-muted-foreground max-md:hidden":"text-xs text-muted-foreground"} data-testid="mailbox-read-status">
  <div className="flex flex-wrap items-start gap-x-2"><details className="liberty-inbox-sources min-w-0 flex-1 basis-32"><summary className="min-h-11 cursor-pointer py-3 md:min-h-9 md:py-2"><span className="font-medium text-foreground">Source status</span><span className="ml-1.5" data-testid="source-status-summary">· {summary}</span></summary>
   <ul className="grid gap-x-6 gap-y-3 pb-3 sm:grid-cols-2 lg:grid-cols-3">{sources.map(source=><li key={source.id} className="min-w-0" data-testid={`source-${source.id}`}><p className="text-sm font-medium text-foreground">{source.label}</p>
    <p>{source.failed?source.state:source.loading?`Incomplete. ${historyWords(source.loading)}`:source.state}</p>
    {source.loading&&!source.failed&&<div role="progressbar" aria-label={`${source.label} history loaded`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={source.loading.percent??0} className="my-1 h-1.5 max-w-48 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{width:`${source.loading.percent??0}%`}}/></div>}
    <p>Last sync: {source.local?'saved by the CRM as it happens':when(source.lastSyncAt)}</p>
    {source.newestMessageAt!==undefined&&<p>Newest message: {when(source.newestMessageAt)}</p>}</li>)}</ul>{note}
  </details>{failed.length>0&&<button type="button" className="min-h-11 shrink-0 rounded-md border bg-background px-3 text-sm text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring md:min-h-9" onClick={onRetry}>Try again</button>}</div>
  {off.length>0&&<p role="status" className="pb-1 text-sm" data-testid="mailbox-not-connected">{off.map(source=>source.label).join(' and ')} {off.length===1?'is':'are'} not connected, so {off.length===1?'its':'their'} messages are missing.</p>}
  {failed.length>0&&<p role="status" className="pb-1 text-sm text-destructive">{failed.map(source=>source.label).join(', ')} unavailable. Messages from {failed.length===1?'it':'them'} may be missing.</p>}
  {loading.length>0&&<p role="status" className="pb-1 text-sm" data-testid="history-loading-note">{slowest?'Older messages are still loading, newest first. This list is not complete yet.':'Older messages are not in the CRM yet.'}</p>}
 </div>;
}
