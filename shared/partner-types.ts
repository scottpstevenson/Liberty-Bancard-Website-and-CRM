/** The one list of partner types, with the names staff and partners see. */
export const PARTNER_TYPE_LABELS = {
  referral: "Referral partner",
  affiliate: "Affiliate",
  iso_agent: "Sales agent",
  iso: "ISO",
  bank_partner: "Bank partner",
  cpa_accountant: "CPA or accountant",
  pos_vendor: "POS vendor",
  web_agency: "Web agency",
  local_partner: "Local partner",
  technology: "Technology partner",
  association: "Association",
  strategic: "Strategic partner",
} as const;
export type PartnerType = keyof typeof PARTNER_TYPE_LABELS;
export const PARTNER_TYPES = Object.keys(PARTNER_TYPE_LABELS) as [PartnerType, ...PartnerType[]];
export const isPartnerType = (value: unknown): value is PartnerType => typeof value === "string" && Object.hasOwn(PARTNER_TYPE_LABELS, value);
export function partnerTypeLabel(type: string | null | undefined): string {
  const value = type || "referral";
  if (isPartnerType(value)) return PARTNER_TYPE_LABELS[value];
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What the commission on a partner record can hold: a whole percent from 1 to 100. Anything else is refused, never rounded. */
export const holdsCommission = (percent: number) => Number.isInteger(percent) && percent >= 1 && percent <= 100;

export const PARTNER_STATUS_LABELS: Record<string, string> = { active: "Active", pending: "Waiting for approval", suspended: "Suspended", inactive: "Inactive" };
/** Whether the commission this partner has earned was approved or paid. It is not the agreed percent. */
export const COMMISSION_PAYMENT_LABELS: Record<string, string> = { pending: "Not approved yet", approved: "Approved to pay", paid: "Paid" };
