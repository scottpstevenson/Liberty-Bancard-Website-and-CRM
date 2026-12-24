import { sql, type SQL } from "drizzle-orm";

/**
 * Records name their owner by email. That text was typed, imported and synced for years, so the same person appears as
 * "Jordan.Blake@Example.test " on one record and "jordan.blake@example.test" on another. Every server access check compares
 * owners through this file so the answer never depends on capitals or surrounding spaces.
 *
 * A blank address never matches anything: an account without an email does not own the records without an owner.
 * Trimming is spaces only, the same as btrim() in PostgreSQL, so the TypeScript and SQL answers cannot differ.
 */
export function normalizeOwnerEmail(value: string | null | undefined): string {
  return (value ?? "").replace(/^ +| +$/g, "").toLowerCase();
}

export function sameOwnerEmail(left: string | null | undefined, right: string | null | undefined): boolean {
  const owner = normalizeOwnerEmail(left);
  return owner !== "" && owner === normalizeOwnerEmail(right);
}

/** Drizzle form. The left side matches the existing lower(btrim(...)) owner indexes on contacts and deals. */
export function ownerEmailSql(column: unknown, email: string | null | undefined): SQL {
  return sql`lower(btrim(${column as any}))=lower(nullif(btrim(${email ?? ""}::text),''))`;
}

/** pg form for hand-written queries: `value` is a placeholder such as "$2" or another column. Never pass request text. */
export function ownerEmailText(column: string, value: string): string {
  return `lower(btrim(${column}))=lower(nullif(btrim(${value}::text),''))`;
}
