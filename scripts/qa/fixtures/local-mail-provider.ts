/** Durable local-only fake provider. Not registered in the application or
 * selectable by HTTP. Requires a private test DB and synthetic recipients;
 * there is no network or live-provider fallback. */
import {mkdtempSync,readFileSync,writeFileSync,renameSync,mkdirSync,rmdirSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {pool} from '../../../server/db';
import {authorize,recheckEpochFromDB} from '../../../server/services/outbound-pause-authority';
import {registerInflight,deregisterInflight} from '../../../server/services/outbound-control-service';
import {evaluateContactability,WEBSITE_WARM_REQUESTED_FOLLOWUP_CAMPAIGN} from '../../../server/services/contactability';
import {PROGRAM_PURPOSE,type WarmProgram} from '../../../server/services/website-email-contracts';
interface Accepted {id:string;threadId:string;messageId:string;to:string;subject:string;acceptedAt:string;attemptKey?:string;enrollmentId?:number;}
interface Ledger {account:string;accepted:Accepted[];attempts:number;}
async function assertLocal(){
 const url=new URL(process.env.DATABASE_URL??'');
 if(process.env.NODE_ENV!=='test'||!url.searchParams.get('host')?.startsWith('/')||!/^\/test_crm_/.test(url.pathname))throw Error('LOCAL_PROVIDER_PRIVATE_TEST_DB_REQUIRED');
 const {rows:[r]}=await pool.query('SELECT current_database() AS name,inet_server_addr() AS address');
 if(r.address!==null||!/^test_crm_/.test(r.name))throw Error('LOCAL_PROVIDER_PRIVATE_TEST_DB_REQUIRED');
}
export async function openLocalMailProvider(account:string,directory?:string){
 await assertLocal();
 const root=directory?realpathSync(directory):mkdtempSync(join(tmpdir(),'crm-local-provider-'));
 if(!basename(root).startsWith('crm-local-provider-'))throw Error('LOCAL_PROVIDER_DIRECTORY_REQUIRED');
 const file=join(root,'accepted.json'),marker=join(root,'LOCAL_ONLY_PROVIDER');
 if(!directory){writeFileSync(marker,'local-only synthetic provider\n',{flag:'wx'});writeFileSync(file,JSON.stringify({account,accepted:[],attempts:0} satisfies Ledger),{flag:'wx'});}
 if(readFileSync(marker,'utf8')!=='local-only synthetic provider\n')throw Error('LOCAL_PROVIDER_DIRECTORY_REQUIRED');
 const read=():Ledger=>JSON.parse(readFileSync(file,'utf8'));
 if(read().account!==account)throw Error('LOCAL_PROVIDER_ACCOUNT_CHANGED');
 const mutate=(fn:(l:Ledger)=>unknown)=>{
  const lock=join(root,'writer.lock');mkdirSync(lock);
  try{const l=read(),result=fn(l),temp=file+'.'+randomUUID();writeFileSync(temp,JSON.stringify(l));renameSync(temp,file);return result;}finally{rmdirSync(lock);}
 };
 const send=async(params:{to:string;subject:string;contactId?:number;rfcMessageId?:string;commercialPurpose?:string},loseResponse=false)=>{
  await assertLocal();
  if(!/^[^@\s]+@[^@\s]+\.(test|invalid)$/i.test(params.to)||!params.rfcMessageId||!params.contactId)throw Error('LOCAL_PROVIDER_SYNTHETIC_RECEIPT_REQUIRED');
  const pause=await authorize({});
  if(!pause.allowed)return {success:false,outcome:'unsent' as const,failureCode:'OUTBOUND_PAUSED',error:'Local provider respects outbound pause'};
  const token=randomUUID();await registerInflight(token,pause.epoch);
  try{
   // A fake provider still consumes only the runtime's durable pending receipt,
   // and repeats the warm suppression policy immediately before acceptance.
   const {rows:[receipt]}=await pool.query(`SELECT a.id,a.request_id,a.program,a.state FROM website_email_send_receipts r JOIN website_lifecycle_admissions a ON a.id=r.admission_id WHERE r.rfc_message_id=$1 AND r.contact_id=$2 AND r.provider_account=$3 AND r.outcome='pending'`,[params.rfcMessageId,params.contactId,account]);
   if(!receipt||receipt.state!=='active')return {success:false,outcome:'unsent' as const,failureCode:'LOCAL_RECEIPT_NOT_CLAIMED',error:'No current pending receipt'};
   const policy=await evaluateContactability({contactId:params.contactId,channel:'email',mode:'enforcement',campaignType:receipt.program==='requested_followup'?WEBSITE_WARM_REQUESTED_FOLLOWUP_CAMPAIGN:`website_warm:${receipt.program}`,commercialPurpose:PROGRAM_PURPOSE[receipt.program as WarmProgram].transport,inboundRequestId:receipt.request_id,intendedRecipientContactId:params.contactId,websiteWarmAdmissionId:Number(receipt.id)});
   if(!policy.allowed)return {success:false,outcome:'unsent' as const,failureCode:'CONTACTABILITY_BLOCKED',error:policy.reason};
   if(!await recheckEpochFromDB(pause.epoch))return {success:false,outcome:'unsent' as const,failureCode:'OUTBOUND_PAUSED',error:'Pause changed before local acceptance'};
   const accepted=mutate(l=>{
    l.attempts++;
    const previous=l.accepted.find(m=>m.messageId===params.rfcMessageId);if(previous)return previous;
    const a={id:'local-'+randomUUID(),threadId:'local-thread-'+randomUUID(),messageId:params.rfcMessageId!,to:params.to,subject:params.subject,acceptedAt:new Date().toISOString()};
    l.accepted.push(a);return a;
   }) as Accepted;
   if(loseResponse)throw Error('LOCAL_PROVIDER_ACCEPTED_RESPONSE_LOST');
   return {success:true,outcome:'accepted' as const,messageId:accepted.id,threadId:accepted.threadId};
  }finally{deregisterInflight(token);}
 };
 const acceptSmtp=async(envelope:{from:string;to:string;subject:string;messageId?:string},loseResponse=false)=>{
  await assertLocal();
  if(!/^[^@\s]+@[^@\s]+\.(test|invalid)$/i.test(envelope.to)||!envelope.from.toLowerCase().includes(account.toLowerCase()))throw Error('LOCAL_PROVIDER_SYNTHETIC_ENVELOPE_REQUIRED');
  const {rows:claims}=await pool.query(`SELECT idempotency_key,sequence_enrollment_id FROM outbound_send_log WHERE channel='email_smtp' AND status='dispatching' AND lower(to_address)=lower($1)`,[envelope.to]);
  if(claims.length!==1)throw Error('LOCAL_SMTP_EXACT_DISPATCH_CLAIM_REQUIRED');
  const claim=claims[0],accepted=mutate(l=>{
   l.attempts++;const prior=l.accepted.find(a=>a.attemptKey===claim.idempotency_key);if(prior)return prior;
   const id='QA'+randomUUID().replaceAll('-','');
   const a={id,threadId:id,messageId:envelope.messageId??'<'+id+'@provider.fixture.test>',to:envelope.to,subject:envelope.subject,acceptedAt:new Date().toISOString(),attemptKey:claim.idempotency_key,enrollmentId:claim.sequence_enrollment_id};l.accepted.push(a);return a;
  }) as Accepted;
  if(loseResponse)throw Error('LOCAL_PROVIDER_ACCEPTED_RESPONSE_LOST');
  return {messageId:accepted.messageId,accepted:[accepted.to],response:'250 2.0.0 Ok: queued as '+accepted.id};
 };
 return {directory:root,read,send,acceptSmtp,metadata:(messageId:string)=>{
  const a=read().accepted.find(a=>a.messageId===messageId);if(!a)throw Error('LOCAL_SENT_EVIDENCE_NOT_FOUND');
  return {providerMessageId:a.id,threadId:a.threadId,labelIds:['SENT'],receivedAt:new Date(a.acceptedAt),headers:{from:account,subject:a.subject,messageId:a.messageId,inReplyTo:null,references:null,autoSubmitted:null,precedence:null,xAutoreply:null,xFailedRecipients:null,contentType:null,labelIds:['SENT']}};
 }};
}
