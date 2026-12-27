/** Contract of the new-requests review lane (GET/POST /api/crm/new-requests). */
export const NEW_REQUEST_REJECT_REASONS = ["spam", "test", "duplicate", "not_a_lead"] as const;
export type NewRequestRejectReason = typeof NEW_REQUEST_REJECT_REASONS[number];
export const NEW_REQUEST_REJECT_LABELS: Record<NewRequestRejectReason, string> = {
  spam: "Spam", test: "Staff test", duplicate: "Duplicate request", not_a_lead: "Not a sales lead",
};

const SOURCE_LABELS: Record<string, string> = {
  estimate_form: "Savings estimate form", get_started_form: "Get started form", callback_form: "Callback request",
  free_analysis: "Free analysis form", statement_upload: "Statement upload", integration_request: "Integration request",
  equipment_inquiry: "Terminal inquiry form", general_inquiry: "Website inquiry form", equipment_order: "Equipment order",
  support_form: "Support form", partner_form: "Partner referral form", partner_portal: "Partner page form",
  appointment_booked: "Sales meeting booking", partner_application: "Agent / partner application", privacy_request: "Privacy request",
};
const CHANNEL_LABELS: Record<string, string> = {
  facebook: "Facebook", fb: "Facebook", instagram: "Instagram", ig: "Instagram", meta: "Meta ads", google: "Google", bing: "Bing", linkedin: "LinkedIn",
};
/** "Terminal inquiry form · Facebook": the form, then the recorded campaign source when there is one. */
export function requestSourceLabel(sourceType: string, utmSource?: string | null): string {
  const form = SOURCE_LABELS[sourceType] ?? "Website request";
  const raw = utmSource?.trim();
  return raw ? `${form} · ${CHANNEL_LABELS[raw.toLowerCase()] ?? raw}` : form;
}

export interface NewRequestRow {
  canShareMeta?: boolean;
  requestId: string;
  shortRef: string;
  contactId: number;
  dealId: number | null;
  contactName: string | null;
  businessName: string | null;
  phone: string | null;
  email: string | null;
  statedVolume: string | null;
  source: string;
  owner: string | null;
  createdAt: string;
  contactClass: string;
  dealClass: string | null;
  likelySpam: boolean;
  spamReasons: string[];
  possibleTest: boolean;
  /** Revision to send back with a decision, so a decision never lands on a request somebody else just changed. */
  version: number | null;
  /** The contact is already approved and only its deal is still hidden. */
  dealOnly: boolean;
  rejectedReason: NewRequestRejectReason | null;
}
export interface NewRequestPage { data: NewRequestRow[]; total: number; canReview: boolean; defaultOwnerEmail: string | null }

export interface CompanySuggestion { id: number; name: string; match: "linked" | "name" | "website"; approved: boolean }
export interface NewRequestPreview {
  requestId: string;
  row: NewRequestRow | null;
  /** Why this request cannot be approved right now, in plain words; null when it can. */
  blocked: string | null;
  changes: string[];
  companies: CompanySuggestion[];
}
/** `defaultOwnerEmail` is the recorded default owner, offered first; the reviewer still chooses. */
export interface NewRequestPreviewPage { items: NewRequestPreview[]; defaultOwnerEmail: string | null }
export type NewRequestCompanyChoice = { mode: "none" } | { mode: "existing"; companyId: number } | { mode: "create"; legalName: string };
export interface NewRequestDecision {
  requestId: string; decision: "approved" | "rejected"; contactId: number; dealIds: number[]; companyId: number | null;
  owner: string | null; taskId: number | null; version: number;
}
