import type { Contact } from "@shared/schema";

export type ContactFieldConflict = { field: string; current: unknown };

export class ContactFieldConflictError extends Error {
  constructor(readonly currentVersion: number, readonly conflicts: ContactFieldConflict[]) {
    super("CONTACT_FIELD_CONFLICT");
    this.name = "ContactFieldConflictError";
  }
}

/** Written by the server beside an edited field, never by the person editing. */
const DERIVED_WITH: Record<string, string> = { manualVerticalOverride: "vertical" };

const comparable = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) return value.toISOString();
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

/**
 * Edited fields whose saved value is no longer the one the form loaded. A field without a loaded value counts as
 * changed, so a caller that omits it keeps the strict whole-version check.
 */
export function changedSinceLoaded(current: Contact, edited: Record<string, unknown>, loaded: Record<string, unknown>): ContactFieldConflict[] {
  const row = current as unknown as Record<string, unknown>;
  return Object.keys(edited)
    .filter((field) => !DERIVED_WITH[field] || !(DERIVED_WITH[field] in edited))
    .filter((field) => !Object.hasOwn(loaded, field) || comparable(row[field]) !== comparable(loaded[field]))
    .map((field) => ({ field, current: row[field] ?? null }));
}
