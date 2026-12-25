import { mapProviderCsvRow } from "./provider-import-columns.ts";
import type { BusinessRecoveryEvidence } from "./business-industry-recovery.ts";

/** Pure adapter for an already-retained import row. The exporting owner must verify
 * original-row hashes, execution/row coordinates and the current business source link.
 * This helper does NOT perform or upgrade identity verification. Imported consent,
 * email validity, source keywords and person fields are deliberately not projected. */
export function businessEvidenceFromRetainedImport(input: {
  rawRow: Record<string, unknown>;
  sourceFormat: "google_maps_outscraper" | "apollo_lead_list";
  sourceRef: string;
  binding: BusinessRecoveryEvidence["binding"];
  proofRefs: string[];
}): BusinessRecoveryEvidence[] {
  if (!["google_maps_outscraper", "apollo_lead_list"].includes(input.sourceFormat) ||
    !input.sourceRef.trim() || (input.binding === "verified" && input.proofRefs.length === 0)) {
    throw new Error("BUSINESS_IMPORT_EVIDENCE_INVALID_PROVENANCE");
  }
  const mapped = mapProviderCsvRow(input.rawRow, input.sourceFormat);
  const result: BusinessRecoveryEvidence[] = [];
  const add = (kind: BusinessRecoveryEvidence["kind"], value: string | undefined) => {
    if (value?.trim()) result.push({ kind, value: value.trim(), source: "retained_import", sourceRef: input.sourceRef,
      binding: input.binding, proofRefs: [...input.proofRefs] });
  };
  add("category", mapped.vertical);
  if (mapped.industry !== mapped.vertical) add("category", mapped.industry);
  add("website", mapped.website);
  return result;
}
