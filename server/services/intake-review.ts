import type { Pool } from "pg";
import { Resolver } from "node:dns/promises";
import { STAFF_TEST_LABEL_PATTERN } from "@shared/staff-test-label";
import { businessDomain, publicAddress, wording, campaignFacts } from "./intake-evidence";

const eligible = `r.source_category='website_form' AND r.caller_scope LIKE 'public:%'
 AND r.source_type IN ('general_inquiry','equipment_inquiry','get_started_form','statement_upload','estimate_form','callback_form','equipment_order','integration_request')
 AND r.contact_id IS NOT NULL AND r.source_class <> 'privacy_request'`;

async function lookup(domain:string) {
  const resolver = new Resolver({timeout:1500, tries:1});
  const answers = await Promise.allSettled([resolver.resolve4(domain),resolver.resolve6(domain)]);
  return answers.flatMap(r=>r.status==="fulfilled"?r.value:[]);
}

export async function maintain(db:Pool, resolve = lookup) {
  await db.query("DELETE FROM intake_evidence WHERE received_at < now()-interval '90 days'");
  // Only recover fields that were frozen on the request. Never infer historical clients from caller_scope.
  const missing = await db.query(`SELECT r.id,r.source_received_at,r.submitted_email,r.attribution_refs
    FROM inbound_requests r WHERE ${eligible} AND r.source_received_at BETWEEN now()-interval '90 days' AND now()-interval '10 minutes'
    AND NOT EXISTS(SELECT FROM intake_evidence e WHERE e.receipt=r.id::text)
    ORDER BY r.source_received_at DESC LIMIT 100`);
  for(const r of missing.rows) {
    const a=r.attribution_refs?.attribution || {};
    const facts=campaignFacts({source:a.utmSource,medium:a.utmMedium,
      campaign:a.utmCampaign,landing:a.landingPage,googleClick:a.gclidPresent,metaClick:a.fbclidPresent,microsoftClick:a.msclkidPresent});
    await db.query(`INSERT INTO intake_evidence(receipt,received_at,domain,wording_token,facts)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [r.id,r.source_received_at,businessDomain(r.submitted_email||""),
      wording(r.attribution_refs?.note||""),{...facts,via:"historical · IP unknown"}]);
  }
  const merchants=await db.query(`SELECT id,business_email,owner_email,website,submitted_at FROM merchant_applications m
    WHERE submitted_at BETWEEN now()-interval '90 days' AND now()-interval '10 minutes'
    AND NOT EXISTS(SELECT FROM intake_evidence e WHERE e.receipt='merchant:'||m.id)
    ORDER BY submitted_at DESC LIMIT 100`);
  for(const m of merchants.rows) {
    await db.query(`INSERT INTO intake_evidence(receipt,received_at,domain,facts)
      VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,["merchant:"+m.id,m.submitted_at,
      businessDomain(m.business_email||m.owner_email||"",m.website),{via:"historical · IP unknown"}]);
  }
  const pending=await db.query(`SELECT DISTINCT domain FROM intake_evidence WHERE domain IS NOT NULL
    AND (dns_at IS NULL OR (hosts='{}' AND dns_at < now()-interval '1 day')) ORDER BY domain LIMIT 12`);
  for(const {domain} of pending.rows) {
    const hosts=Array.from(new Set((await resolve(domain)).map(publicAddress).filter(Boolean))).slice(0,32);
    await db.query("UPDATE intake_evidence SET hosts=$1,dns_at=now() WHERE domain=$2 AND (dns_at IS NULL OR hosts='{}')",[hosts,domain]);
  }
}

export function startIntakeMaintenance(db:Pool) {
  let running=false;
  async function tick(){
    if(running)return;
    running=true;
    try { await maintain(db); } catch { console.error("[intake] Evidence maintenance unavailable"); }
    finally { running=false; }
  }
  void tick();
  setInterval(tick, 300000).unref();
}

export async function reviewQueue(db:Pool) {
  const {rows}=await db.query(`SELECT e.*,coalesce(r.contact_id,m.contact_id) AS contact,
    coalesce(r.attribution_refs->>'businessName',m.legal_business_name,c.company_name,e.domain,e.receipt) AS name
    FROM intake_evidence e LEFT JOIN inbound_requests r ON r.id::text=e.receipt
    LEFT JOIN merchant_applications m ON 'merchant:'||m.id=e.receipt
    LEFT JOIN contacts c ON c.id=coalesce(r.contact_id,m.contact_id)
    WHERE e.received_at >= now()-interval '90 days' AND ((${eligible}) OR m.submitted_at IS NOT NULL)
    AND coalesce(c.record_class,'') NOT IN ('test','demo','synthetic') AND c.archived_at IS NULL
    AND concat_ws(' ',r.attribution_refs->>'businessName',m.legal_business_name,c.company_name) !~* $1
    AND NOT EXISTS(SELECT FROM staff_test_records s WHERE (s.source_kind='forms' AND s.source_id=r.id::text)
    OR (s.source_kind='contacts' AND s.source_id=c.id::text) OR (s.source_kind='merchants' AND s.source_id=m.id::text))
    AND NOT EXISTS(SELECT FROM inbound_request_work_links w JOIN tasks t ON t.id=w.task_id WHERE w.request_id=r.id AND t.source='staff_test')
    ORDER BY e.received_at DESC,e.receipt`,[STAFF_TEST_LABEL_PATTERN]);
  const groups=new Map<string,typeof rows>();
  const signals=(r:any):[string,string][]=>[
    ["Same visit",r.session_token],["Same visitor IP",r.network_token],["Same wording",r.wording_token],
    ["Same business domain",r.domain],...r.hosts.map((h:string)=>["Shared hosting "+h,h] as [string,string])
  ];
  for(const row of rows) for(const [label,key] of signals(row)) if(key) {
    const id=label+":"+key;
    if(!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push(row);
  }
  return rows.map(r=>{
    const matches=[];
    let reviewed=!!r.reviewed_at;
    for(const [label,key] of signals(r)) {
      const group=key?groups.get(label+":"+key):null;
      if(!group || group.length<2) continue;
      const other=group[0]===r?group[1]:group[0];
      if(other.received_at>r.reviewed_at || (label.startsWith("Shared hosting") && (r.dns_at>r.reviewed_at || other.dns_at>r.reviewed_at))) reviewed=false;
      matches.push({label,count:group.length-1,examples:group.slice(0,5).filter(x=>x!==r).slice(0,4).map(x=>({name:x.name,receipt:x.receipt,contact:x.contact}))});
    }
    return {receipt:r.receipt,contact:r.contact,name:r.name,received:r.received_at,domain:r.domain,
      facts:r.facts,dnsChecked:r.dns_at,hosts:r.hosts,matches,reviewed,reviewedAt:r.reviewed_at};
  });
}
export async function setReview(db:Pool, receipt:string, actor:string, reviewed:boolean) {
  return (await db.query(`UPDATE intake_evidence SET reviewed_by=$2,reviewed_at=CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
    WHERE receipt=$1 AND received_at>=now()-interval '90 days'`,[receipt,reviewed?actor:null])).rowCount;
}
