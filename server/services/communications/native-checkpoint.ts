import {sql} from 'drizzle-orm';
/** Mirror only a checkpoint that the native reader actually committed. The
 * caller supplies its existing transaction, so cursor and health never split.
 * Local projection pause/ownership and every native control remain unchanged. */
export async function mirrorNativeReadCheckpoint(tx:{execute:(query:any)=>Promise<any>},source:'gmail'|'sales',accountId:string,
 evidence:{cursor:string|null;lastSuccessAt:string|null;lastError:string|null}){
 await tx.execute(sql`INSERT INTO crm_communication_accounts(source,account_id,direction,state,cursor,last_read_at,last_error)
  VALUES(${source},${accountId},'read','active',${evidence.cursor},${evidence.lastSuccessAt}::timestamptz,${evidence.lastError})
  ON CONFLICT(source,account_id) DO UPDATE SET cursor=excluded.cursor,last_read_at=excluded.last_read_at,last_error=excluded.last_error`);
}
