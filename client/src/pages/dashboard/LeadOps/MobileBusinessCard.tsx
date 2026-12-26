/** One business as a two-line phone row: the row opens the business, the pin opens the maps app. Shares its wording with the desktop table. */
import { MapPin } from "lucide-react";
import { Link } from "wouter";
import { NOT_RECORDED } from "@shared/crm-format";
import { businessNextStep } from "@/lib/outreach-labels";
import { plainLabel } from "@/lib/plain-label";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BusinessListItem {
  id: number;
  canonical_name: string;
  website_domain: string | null;
  city: string | null;
  state: string | null;
  county_fips: string | null;
  vertical: string | null;
  sfpClassification?: {
    outcome: string;
    vertical: string | null;
    confidence: number;
    admissionTier: string | null;
    state: string;
    reasons: string[];
  } | null;
  record_class: string | null;
  free_enrichment_status: string | null;
  free_enrichment_attempt_count: number | null;
  email_discovery_status: string | null;
  emailEvidenceDisplay?: {
    candidateCount: number;
    maskedCandidateEmailPreview: string | null;
    candidateValidationState: "unvalidated" | "none";
    providerValidated: boolean;
    statusLabel: string;
    selectedWinner: { state: string | null; maskedValue: string | null } | null;
    validationIntent: { state: string | null } | null;
  };
  email_validation_updated_at: string | null;
  latitude: number | null;
  longitude: number | null;
  street_address: string | null;
  fit_tier: string | null;
  field_claim_status?: string | null;
  safeNextAction: string | null;
  fieldClaim: {
    claimedByEmail: string | null;
    claimedAt: string | null;
  } | null;
}

// ─── Plain labels, shared with the desktop table ─────────────────────────────

/** One industry, in words: the reviewed South Florida answer when there is one, otherwise the recorded industry. */
export const businessIndustry = (b: BusinessListItem) => plainLabel(b.sfpClassification?.vertical ?? b.vertical);
const EMAIL_STATUS: Record<string, string> = {
  provider_valid: "Valid", provider_catch_all: "Accepts all mail", provider_invalid: "Invalid",
  discovered: "Found, not checked", no_valid_candidate: "No address found", stale: "Needs a new check",
  provider_unknown: "Could not be checked", provider_spamtrap: "Unsafe to email", no_mx: "Cannot receive email", dns_indeterminate: "Could not be checked",
  syntax_invalid: "Invalid", placeholder: "Not a real address", disposable: "Temporary address", absent: "No address found",
};
export const businessEmailStatus = (b: Pick<BusinessListItem, "email_discovery_status">) => EMAIL_STATUS[b.email_discovery_status ?? ""] ?? plainLabel(b.email_discovery_status, "Not started");

function geoUri(b: BusinessListItem): string | null {
  if (b.latitude && b.longitude) {
    const addr = b.street_address
      ? encodeURIComponent(`${b.street_address}, ${b.city ?? ""}, ${b.state ?? ""}`)
      : encodeURIComponent(`${b.city ?? ""}, ${b.state ?? ""}`);
    return `geo:${b.latitude},${b.longitude}?q=${addr}`;
  }
  if (b.street_address || b.city) {
    const addr = encodeURIComponent(`${b.street_address ?? ""} ${b.city ?? ""} ${b.state ?? ""}`.trim());
    return `geo:0,0?q=${addr}`;
  }
  return null;
}

// ─── Row ──────────────────────────────────────────────────────────────────────

/** Two lines per business on a phone. The rest is on the business page; the next step replaces the place when there is one. */
export function MobileBusinessCard({ business: b }: { business: BusinessListItem }) {
  const mapsUri = geoUri(b);
  const place = [b.city, b.state].filter(Boolean).join(", ") || "Location not recorded";
  const industry = businessIndustry(b);
  const claimed = b.fieldClaim || b.field_claim_status === "claimed";
  return (
    <li className="flex items-center gap-2 text-sm">
      <Link href={`/dashboard/lead-ops/business/${b.id}`} className="min-w-0 flex-1 py-2.5" aria-label={`Open business ${b.canonical_name ?? b.id}`}>
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{b.canonical_name ?? `Business #${b.id}`}</span>
          {b.fit_tier && <span className="shrink-0 text-xs text-muted-foreground">Fit {b.fit_tier}</span>}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {claimed && <span className="text-amber-700 dark:text-amber-400">Field visit claimed · </span>}{b.safeNextAction ? businessNextStep(b.safeNextAction) : `Email: ${businessEmailStatus(b).toLowerCase()}`} · {place}{industry !== NOT_RECORDED && ` · ${industry}`}
        </span>
      </Link>
      {mapsUri && (
        <a href={mapsUri} className="grid h-11 w-11 shrink-0 place-items-center text-muted-foreground" aria-label={`Open ${b.canonical_name ?? "this business"} in Maps`}>
          <MapPin className="h-4 w-4" aria-hidden />
        </a>
      )}
    </li>
  );
}
