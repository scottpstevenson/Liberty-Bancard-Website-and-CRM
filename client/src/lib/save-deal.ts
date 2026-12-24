import type { ReachFacts } from "@shared/contact-reach";
import type { Deal } from "@shared/schema";
import { apiRequest } from "./queryClient";
import { getApiErrorMessage } from "./ghlTruth";

/** A deal row as the list and record endpoints return it. */
export type DealRow = Deal & {
  contactName?: string | null; companyName?: string | null; contactEmail?: string | null; contactPhone?: string | null; contactReach?: ReachFacts | null;
  contactVertical?: string | null; linkedCompanyName?: string | null; statedVolumeBand?: string | null; ownerName?: string | null;
};

const FIELD_NAMES: Record<string, string> = {
  totalVolume: "monthly volume", nextAction: "next step", nextFollowUp: "follow-up date", companyId: "company", notes: "notes",
  vertical: "business type", offerPath: "offer path", name: "deal name", expectedGoLiveDate: "expected go-live date", owner: "owner", stage: "stage",
};
const DATE_FIELDS = new Set(["nextFollowUp", "expectedGoLiveDate"]);
const comparable = (field: string, value: unknown): string => {
  if (value === null || value === undefined || value === "") return "";
  if (DATE_FIELDS.has(field)) { const at = new Date(value as string).getTime(); return Number.isFinite(at) ? String(at) : ""; }
  return String(value);
};

export class DealChangedError extends Error {
  constructor(message: string, readonly latest: DealRow) { super(message); this.name = "DealChangedError"; }
}

export async function readDeal(id: number, signal?: AbortSignal): Promise<DealRow> {
  const row = await (await apiRequest("GET", `/api/deals/${id}`, undefined, undefined, signal)).json();
  if (row?.id !== id) throw new Error("The deal could not be read.");
  return row as DealRow;
}

/**
 * The version to save against. Background work (scoring, the deal brief) also moves a deal's version, so a changed
 * version alone is not a conflict: only a change to a field this person is saving is, and then nothing is written.
 */
export async function currentDealVersion(opened: DealRow, fields: string[]): Promise<{ expectedUpdatedAt: string | undefined; latest: DealRow }> {
  const latest = await readDeal(opened.id);
  const changed = fields.filter((field) => comparable(field, (latest as any)[field]) !== comparable(field, (opened as any)[field]));
  if (changed.length) {
    const names = changed.map((field) => FIELD_NAMES[field] ?? field).join(" and ");
    throw new DealChangedError(`Someone else changed the ${names} after you opened this deal. Your entries are still here. Check the latest value, then save again.`, latest);
  }
  return { expectedUpdatedAt: latest.updatedAt ? new Date(latest.updatedAt).toISOString() : undefined, latest };
}

/** Saves plain fields (never a stage) and returns the saved deal. */
export async function saveDealFields(opened: DealRow, updates: Record<string, unknown>): Promise<DealRow> {
  const { expectedUpdatedAt } = await currentDealVersion(opened, Object.keys(updates));
  const saved = await (await apiRequest("PUT", `/api/deals/${opened.id}`, { ...updates, expectedUpdatedAt })).json();
  if (saved?.id !== opened.id) throw new Error("The save was not confirmed. Reload the deal to check it before saving again.");
  return saved as DealRow;
}

export const dealSaveError = (error: unknown) =>
  error instanceof DealChangedError ? error.message : getApiErrorMessage(error, "The deal was not saved. Check your connection, then try again.");

/** A new deal takes its contact's review state, and only verified records are on the board, so say when it will not appear yet. */
export const dealCreatedToast = (deal: { recordClass?: string | null } | null | undefined) =>
  deal?.recordClass && deal.recordClass !== "production"
    ? { title: "Deal created", description: "It will not appear on the board until its contact has been reviewed. You can find it on the contact." }
    : { title: "Deal created" };
