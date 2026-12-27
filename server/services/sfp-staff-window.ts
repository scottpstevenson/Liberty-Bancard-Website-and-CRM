import type { PoolClient } from "pg";

// Only after a successful, single-use staff send from the same clock transaction.
// A provider cooldown or any other clock update changes xmin and invalidates this path.
const prior = new Map([
  ["6996ac60eb3c27c896256ded8d8591ff9b846e37e9af6da048993635304fe606","e228f86d5a7ca77e84e9eeeeae95b69759130807a4138093aafc8731bdc82ac2"],
  ["02ffed9df08826e480a22245630f915e66a68db0a47dc378f17de7516ae4e0fc","6996ac60eb3c27c896256ded8d8591ff9b846e37e9af6da048993635304fe606"],
]);
export async function staffWindow(db:PoolClient, hash:string) {
  const previous=prior.get(hash);
  if(!previous) return false;
  const r=await db.query(`UPDATE system_settings c SET updated_at=now(),
    value=jsonb_set(c.value,'{nextAt}',to_jsonb(greatest((c.value->>'nextAt')::timestamptz,now()+interval '60 minutes')))
    FROM system_settings p, system_settings receipt
    WHERE c.key='sfp_delivery_clock:sales@meetlibertybancard.com'
      AND now() >= timestamptz '2026-12-27 14:50:00+00' AND now() < timestamptz '2026-12-27 17:00:00+00'
      AND NOT (c.value ? 'hold') AND c.xmin=p.xmin AND p.key='sfp_direct_staff_1226:'||$1
      AND p.updated_at>now()-interval '45 minutes'
      AND starts_with(receipt.key,'sfp_seed_test_receipt:')
      AND receipt.value->>'occurrenceId'=p.value #>> '{}'
      AND receipt.value->>'mailboxHash'=$1 AND receipt.value->>'state'='sent'
      AND receipt.value->>'workerEnrollmentId' IS NOT NULL
      AND EXISTS (SELECT 1 FROM system_settings cur WHERE cur.key='sfp_direct_staff_1226:'||$2
        AND cur.xmin::text=pg_current_xact_id()::xid::text)
    RETURNING c.key`,[previous,hash]);
  return r.rowCount===1;
}
