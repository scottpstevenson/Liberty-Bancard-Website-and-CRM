import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import type {Pool} from "pg";
import {usableEmail} from "./directory-evidence";

const phoneGroup = `m.included and m.kind='contact' and m.action='ready' and m.email_points=0 and m.phone_points>0`;
const receiptKey = "crmDomainScreen20261225";
export const coverageCase = `case
 when nullif(trim(c.email),'') is null then 'missing'
 when not ${usableEmail('c.email')} then 'unusable'
 when c.email_status='valid' and c.email_validation_updated_at between now()-interval '90 days' and now() then 'current'
 when c.email_status='valid' and c.email_validation_updated_at < now()-interval '90 days' then 'stale'
 when c.email_validation_updated_at is not null then 'other'
 else 'unvalidated' end`;

export const coverageQuery = `select count(*)::int as total,
 count(*) filter(where state='missing')::int as missing,
 count(*) filter(where state='unvalidated')::int as unvalidated,
 count(*) filter(where state='unusable')::int as unusable,
 count(*) filter(where state='current')::int as current,
 count(*) filter(where state='stale')::int as stale,
 count(*) filter(where state='other')::int as other,
 (select value from system_settings where key='${receiptKey}') as screening
 from (select ${coverageCase} state from merchant_opportunities_v2 m join contacts c on c.id=m.source_id where ${phoneGroup}) counts`;

export const screenSelection = `select count(*)::int as n,
 md5(string_agg(c.id::text||':'||lower(trim(c.email)),',' order by c.id)) fingerprint,
 array_agg(split_part(lower(trim(c.email)),'@',2)) domains
 from merchant_opportunities_v2 m join contacts c on m.source_id=c.id
 left join contact_email_prefilter p on p.contact_id=c.id
 where ${phoneGroup} and ${usableEmail('c.email')} and c.email_validation_updated_at is null
 and not coalesce(p.status='dead_domain' and lower(trim(p.domain))=split_part(lower(trim(c.email)),'@',2),false)
 and not exists(select 1 from validation_intents v where v.contact_id=c.id and v.attempt_count>0)
 and not exists(select 1 from provider_observations v where v.subject_type='contact' and v.subject_id=c.id and v.provider='zerobounce')
 and not exists(select 1 from provider_observations v where v.email_token_hash=c.email_token_hash and v.provider='zerobounce')`;

// Only accept the approved private batch. Never expose its domains or addresses in responses.
export function unpackScreen(archive:unknown) {
 if(typeof archive!=="string" || archive.length>95000) throw Error("Invalid archive");
 const bytes=gunzipSync(Buffer.from(archive,"base64"),{maxOutputLength:510000});
 if(createHash("sha256").update(bytes).digest("hex")!=="16b25025c79631fdcb47ee0b989dc8806752ce74d4400f9f860b792c341a82a7") throw Error("Wrong batch");
 return JSON.parse(bytes.toString()) as Record<string,{status:"ok"|"a_only"|"dead_domain"|"dns_indeterminate",mxHosts:number,checkedAt:string,detail:string|null}>;
}
export function summarizeScreen(data:ReturnType<typeof unpackScreen>,domains:string[]) {
 const counts={ok:0,a_only:0,dead_domain:0,dns_indeterminate:0};
 if(new Set(domains).size!==Object.keys(data).length) throw Error("Domain count changed");
 for(const domain of domains){
   if(!Object.hasOwn(data,domain)) throw Error("Domain changed");
   counts[data[domain].status]++;
 }
 return {...counts,total:domains.length,domains:Object.keys(data).length,checkedAt:Object.values(data).map(x=>x.checkedAt).sort().at(-1)};
}

export const saveChecks = `insert into email_domain_checks(domain,status,mx_host_count,detail,checked_at)
 select key,value->>'status',(value->>'mxHosts')::int,value->>'detail',(value->>'checkedAt')::timestamptz
 from jsonb_each($1::jsonb)
 on conflict(domain) do update set status=excluded.status,mx_host_count=excluded.mx_host_count,
 detail=excluded.detail,checked_at=excluded.checked_at where email_domain_checks.checked_at<=excluded.checked_at`;

export async function importScreen(pool:Pool,archive:unknown) {
 const data=unpackScreen(archive);
 const db=await pool.connect();
 try {
   await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
   await db.query("SET LOCAL statement_timeout='30s'");
   const prior=await db.query("select value from system_settings where key=$1",[receiptKey]);
   if(prior.rowCount){await db.query("ROLLBACK");return prior.rows[0].value;}
   const {rows:[group]}=await db.query(screenSelection);
   if(group.n!==22183 || group.fingerprint!=="03c588e3e0321b1cddeff9448e466f0a") throw Error("Cohort changed");
   const receipt=summarizeScreen(data,group.domains);
   const saved=await db.query(saveChecks,[JSON.stringify(data)]);
   if(saved.rowCount!==receipt.domains) throw Error("Newer checks exist");
   await db.query("insert into system_settings(key,value,updated_at) values($1,$2,now())",[receiptKey,receipt]);
   await db.query("COMMIT");
   return receipt;
 }catch(error){await db.query("ROLLBACK");throw error;}
 finally {db.release();}
}
