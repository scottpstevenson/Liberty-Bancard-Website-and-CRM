/**
 * MI-08: Mobile Business Card
 * Renders a canonical business as a card at ≤768px viewports.
 * - Touch targets ≥44px
 * - No horizontal scroll
 * - "Open in Maps" link using geo: URI, beside (not inside) the card link
 * - Tap → business record
 */
import { MapPin } from "lucide-react";
import { NOT_RECORDED, plural } from "@shared/crm-format";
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

interface MobileBusinessCardProps {
  business: BusinessListItem;
  onTap: (b: BusinessListItem) => void;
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

// ─── Component ────────────────────────────────────────────────────────────────

export function MobileBusinessCard({ business: b, onTap }: MobileBusinessCardProps) {
  const mapsUri = geoUri(b);
  const found = b.emailEvidenceDisplay?.candidateCount ?? 0;
  const place = [b.city, b.state].filter(Boolean).join(", ") || "Location not recorded";
  return (
    <article className="rounded-lg border bg-card text-sm shadow-sm">
      <button
        type="button"
        className="w-full space-y-1 rounded-lg p-3 text-left active:bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ minHeight: 44 }}
        onClick={() => onTap(b)}
        aria-label={`View details for ${b.canonical_name}`}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 font-semibold">{b.canonical_name}</span>
          {b.fit_tier && <span className="shrink-0 text-muted-foreground">Fit {b.fit_tier}</span>}
        </span>
        <span className="block text-muted-foreground">{place}. {businessIndustry(b) === NOT_RECORDED ? "Industry not recorded" : businessIndustry(b)}</span>
        <span className="block text-muted-foreground">Email: {businessEmailStatus(b).toLowerCase()}{found > 0 ? `, ${plural(found, "address", "addresses")} to check` : ""}</span>
        <span className="block text-muted-foreground">Enrichment: {plainLabel(b.free_enrichment_status, "Not started").toLowerCase()}</span>
        {b.safeNextAction && <span className="block">Next: {businessNextStep(b.safeNextAction).toLowerCase()}</span>}
        {(b.fieldClaim || b.field_claim_status === "claimed") && (
          <span className="block text-amber-700 dark:text-amber-400">Field visit claimed{b.fieldClaim?.claimedByEmail ? ` by ${b.fieldClaim.claimedByEmail}` : ""}</span>
        )}
      </button>
      {mapsUri && (
        <a href={mapsUri} className="flex min-h-11 items-center gap-1.5 border-t px-3 text-blue-600 dark:text-blue-400" aria-label={`Open ${b.canonical_name} in Maps`}>
          <MapPin className="h-4 w-4" aria-hidden /> Open in Maps
        </a>
      )}
    </article>
  );
}
