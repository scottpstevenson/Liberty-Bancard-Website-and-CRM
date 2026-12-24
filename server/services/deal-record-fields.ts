import { and, eq, sql } from "drizzle-orm";
import { companies } from "@shared/schema";
import { parseMonthlyVolume } from "@shared/deal-summary";
import { db, pool } from "../db";
import { companyPredicate, pinActor } from "./company-authority";
import { activeMasterSql } from "./master-retention-state";
import { WorkCommandError, type WorkActor } from "./work-item-command";

export type DealRecordFields = {
  linkedCompanyName: string | null;
  /** The visitor's own volume answer, read from the website request the deal was made from. Never copied onto the deal. */
  statedVolumeBand: string | null;
  ownerName: string | null;
};
const NOTHING: DealRecordFields = { linkedCompanyName: null, statedVolumeBand: null, ownerName: null };

/** Adds the linked company, the visitor's stated volume and the owner's name to deals the caller has already been authorized to read. */
export async function withDealRecordFields<T extends { id: number }>(rows: T[]): Promise<Array<T & DealRecordFields>> {
  if (!rows.length) return [];
  const result = await pool.query(
    `SELECT d.id, nullif(trim(co.legal_name),'') AS company_name, r.attribution_refs->>'volumeBand' AS volume_band,
       (SELECT CASE WHEN count(*)=1 THEN max(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),'')) END
          FROM users u WHERE lower(trim(u.email))=lower(trim(d.owner))) AS owner_name
     FROM deals d
     LEFT JOIN companies co ON co.id=d.company_id
     LEFT JOIN inbound_requests r ON r.id=d.inbound_request_id
     WHERE d.id = ANY($1::int[])`,
    [rows.map((row) => row.id)],
  );
  const byId = new Map<number, DealRecordFields>(result.rows.map((row) => [Number(row.id), {
    linkedCompanyName: row.company_name ?? null,
    statedVolumeBand: row.volume_band ?? null,
    ownerName: row.owner_name ?? null,
  }]));
  return rows.map((row) => ({ ...row, ...(byId.get(row.id) ?? NOTHING) }));
}

/** Validates what a person typed for monthly volume and returns the stored form; null clears it. */
export function normalizeMonthlyVolume(input: unknown): string | null {
  const parsed = parseMonthlyVolume(input);
  if (!parsed.ok) throw new WorkCommandError(parsed.message, 400);
  return parsed.value;
}

/** A deal can only be linked to an active, verified company the person can already open. Null removes the link. */
export async function resolveDealCompany(actor: WorkActor, input: unknown): Promise<number | null> {
  if (input === null) return null;
  if (typeof input !== "number" || !Number.isSafeInteger(input) || input <= 0) throw new WorkCommandError("Choose a company from the list.", 400);
  return db.transaction(async (tx) => {
    const principal = await pinActor(tx, actor);
    const [company] = await tx.select({ id: companies.id }).from(companies).where(and(
      eq(companies.id, input), eq(companies.recordClass, "production"),
      companyPredicate(principal), activeMasterSql("company", sql`${companies.id}`)));
    if (!company) throw new WorkCommandError("That company cannot be linked. It may still need review, or you may not have access to it. Choose another company.", 409);
    return company.id;
  });
}

/** Refuses to save over a change the person has not seen. */
export function assertDealVersion(current: Date | string | null | undefined, expected: unknown): void {
  if (expected === undefined) return;
  const seen = typeof expected === "string" ? Date.parse(expected) : Number.NaN;
  if (!Number.isFinite(seen)) throw new WorkCommandError("Reload the deal, then save again.", 400);
  if (!current || new Date(current).getTime() !== seen) {
    throw new WorkCommandError("This deal changed after you opened it. Check the latest details, then save again.", 409);
  }
}
