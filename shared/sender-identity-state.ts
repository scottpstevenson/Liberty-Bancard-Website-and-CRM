/** Same explicit eligibility as inbox selection; configuration alone never authorizes a send. */
export interface SenderIdentityLike {
 isActive?:boolean|null;warmupStatus?:string|null;dailyLimit?:number|null;sentToday?:number|null;counterDate?:string|null;warmupStartedAt?:Date|string|null;
}
export const SENDABLE_WARMUP_STATES=['warm','warming'] as const;
export function isUsableSenderIdentity(identity:SenderIdentityLike):boolean{
 return identity.isActive===true&&SENDABLE_WARMUP_STATES.includes(identity.warmupStatus as typeof SENDABLE_WARMUP_STATES[number]);
}
/** Same warmup and hard ceiling used by the native inbox reservation. */
export function effectiveSenderDailyLimit(identity:SenderIdentityLike,now=new Date()):number{
 if(!isUsableSenderIdentity(identity))return 0;
 const configured=Math.max(0,Math.min(identity.dailyLimit||30,35));
 if(identity.warmupStatus==='warm')return configured;
 const started=identity.warmupStartedAt?new Date(identity.warmupStartedAt).getTime():null;
 const days=started===null?999:Math.max(0,Math.floor((now.getTime()-started)/86400000));
 return Number.isFinite(days)?Math.min(5+days*3,configured):0;
}
export function remainingDailyCapacity(identity:SenderIdentityLike,now=new Date()):number{
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const value=(type:string)=>parts.find(p=>p.type===type)!.value;
 const today=`${value('year')}-${value('month')}-${value('day')}`;
 const used=identity.counterDate&&identity.counterDate<today?0:Number(identity.sentToday??0);
 return Math.max(0,effectiveSenderDailyLimit(identity,now)-used);
}
/** The one daily limit every screen and every endpoint uses for an inbox. */
export const INBOX_DAILY_MIN=20;
export const INBOX_DAILY_MAX=35;
export const INBOX_DAILY_WORDS=`Enter a whole number from ${INBOX_DAILY_MIN} to ${INBOX_DAILY_MAX}.`;
export function inboxDailyLimitProblem(limit:unknown):string|null{
 const value=typeof limit==='string'&&limit.trim()===''?NaN:Number(limit);
 return Number.isInteger(value)&&value>=INBOX_DAILY_MIN&&value<=INBOX_DAILY_MAX?null:INBOX_DAILY_WORDS;
}
/** Outreach may only leave from addresses on these domains. */
export function inboxDomainProblem(emailAddress:string,allowed:readonly string[]):string|null{
 const at=emailAddress.lastIndexOf('@');
 if(at===-1)return 'Enter a full email address, such as sales@example.com.';
 return allowed.includes(emailAddress.slice(at+1).trim().toLowerCase())?null:`Outreach can only be sent from ${allowed.join(', ')}.`;
}
