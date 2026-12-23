import {metricContract} from './metric-contract';
export type SentReportRow={id:number;source:string;recipient:string|null;subject?:string|null;status:string;sentAt:string|Date|null;bouncedAt?:string|Date|null;repliedAt?:string|Date|null;salesMessageId?:string|null;lineage?:unknown};
export function sentReceiptWork(row:SentReportRow){return {attemptKey:`${row.source}:${row.id}`,recipient:row.recipient,state:row.repliedAt?'reply_observed':row.bouncedAt||row.status==='bounced'?'bounce_review':row.status==='failed'?'failure_review':row.sentAt?'accepted_receipt':'uncertain_review',replyObserved:!!row.repliedAt,replyWorkRef:row.salesMessageId?`/dashboard/comms-hub?view=sales&salesMessage=${encodeURIComponent(row.salesMessageId)}`:null};}
export function sentReportContract(input:{from?:string;until?:string;asOf:string;ownerScope:string;filters:Record<string,string>;sampleSize:number|null}){
 return metricContract({name:'Sent email attempts and observed outcomes',object:'native_send_attempt',inclusion:['Sequence, campaign and permitted staff-test receipts','One row per source and native attempt ID','Late reply/bounce observations stay with the original send cohort'],exclusion:['Queued work without a native send attempt','Provider delivery without observed evidence','Duplicate observations of an attempt'],ownerScope:input.ownerScope,eventDate:'sent_at, otherwise recorded failed_at/created_at; outcomes observed through asOf',timezone:'UTC',source:['outbound_send_log','outbound_messages','sfp_seed_sent_emails','communication_events','email_engagement_signals','verified provider outcomes'],asOf:input.asOf,from:input.from??null,until:input.until??null,snapshot:'single_statement',filters:input.filters,drilldown:'/api/inbox/sent-email?'+new URLSearchParams({...input.filters,mode:'work',totals:'true'}),availability:'observed',sampleSize:input.sampleSize});
}
export function sentReportCsv(rows:SentReportRow[],population:Record<string,number>,contract:ReturnType<typeof sentReportContract>){
 const cell=(v:unknown)=>{let s=v instanceof Date?v.toISOString():v==null?'':String(v);if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 const values:unknown[][]=[['record_type','key','value','recipient','status','accepted_at','replied_at','bounced_at','reply_work_ref']];
 for(const [key,value] of Object.entries(population))values.push(['population',key,value]);
 for(const [key,value] of Object.entries(contract))values.push(['definition',key,typeof value==='object'?JSON.stringify(value):value]);
 for(const row of rows){const work=sentReceiptWork(row);values.push(['attempt',work.attemptKey,'',row.recipient,row.status,row.sentAt,row.repliedAt,row.bouncedAt,work.replyWorkRef]);}
 return values.map(row=>row.map(cell).join(',')).join('\r\n');
}
