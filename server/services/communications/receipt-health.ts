import type {Pool} from 'pg';
/** Local committed receipt health, batched away from the upstream webhook transaction. */
export async function refreshNativeReceiptHealth(pool:Pick<Pool,'query'>,limit=50){
 if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('HEALTH_BATCH_INVALID');
 const result=await pool.query(`WITH candidates AS MATERIALIZED(
  SELECT a.source,a.account_id,r.observed FROM crm_communication_accounts a
  JOIN LATERAL(SELECT max(received_at) observed FROM crm_communication_receipts r WHERE r.source=a.source AND r.account_id=a.account_id) r ON true
  WHERE a.source='ghl' AND a.state='active' AND r.observed>coalesce(a.last_read_at,'-infinity'::timestamptz)
  ORDER BY a.last_read_at NULLS FIRST,a.account_id LIMIT $1
 ) UPDATE crm_communication_accounts a SET last_read_at=c.observed FROM candidates c
 WHERE a.source=c.source AND a.account_id=c.account_id AND c.observed>coalesce(a.last_read_at,'-infinity'::timestamptz) RETURNING a.account_id`,[limit]);
 return {updated:result.rows.length,providerEffects:0};
}
