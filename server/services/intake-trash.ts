import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { recordsActor, recordsCommand, recordRows } from "./records-command";
import { WorkCommandError, type WorkActor } from "./work-item-command";

export const requestTrashCommand = z.object({
  id: z.string().uuid(), version: z.number().int().positive(),
  operation: z.enum(["trash", "restore"]), commandId: z.string().uuid(),
}).strict();

export async function deletedRequests(actor: WorkActor, offset: number) {
  return db.transaction(async tx => {
    await recordsActor(tx, actor, true);
    const rows = recordRows(await tx.execute(sql`
      SELECT a.source_id AS id, a.version, a.trashed_at AS "deletedAt",
        coalesce(nullif(r.attribution_refs->>'businessName',''), nullif(r.attribution_refs->>'submittedName',''), replace(r.source_type,'_',' ')) AS label
      FROM crm_intake_accountability a JOIN inbound_requests r ON r.id::text=a.source_id
      WHERE a.trashed_at IS NOT NULL AND a.source_kind='forms'
        AND r.source_class IN ('sales_request','support_request','fulfillment_request')
      ORDER BY a.trashed_at DESC,a.source_id LIMIT 26 OFFSET ${offset}`));
    return { rows: rows.slice(0,25), hasNext: rows.length>25 };
  });
}

export function changeRequestTrash(actor: WorkActor, input: z.infer<typeof requestTrashCommand>) {
  return recordsCommand(actor, input.commandId, 'request_'+input.operation, input, async (tx, principal) => {
    const trash = input.operation === "trash";
    const row = recordRows(await tx.execute(sql`
      UPDATE crm_intake_accountability a SET
        trashed_at=CASE WHEN ${trash} THEN now() ELSE NULL END,
        trashed_by=${trash ? principal.id : null}, updated_by=${principal.id}, updated_at=now(),version=a.version+1
      FROM inbound_requests r
      WHERE r.id=${input.id}::uuid AND a.source_id=r.id::text AND a.source_kind='forms'
        AND r.source_class IN ('sales_request','support_request','fulfillment_request')
        AND a.closed_at IS NOT NULL AND a.version=${input.version} AND (a.trashed_at IS NULL)=${trash}
      RETURNING a.source_id AS id,a.version,a.trashed_at AS "deletedAt"`))[0];
    if (!row) throw new WorkCommandError("Only closed, unchanged sales, support or fulfillment requests can move. Refresh and review the request.",409);
    return row;
  }, true);
}
