/** One list of everything that comes in. Its place in the CRM once it is decided is its "home". */
export const submissionKinds = ["forms", "merchants", "applications", "introductions", "referrals", "merchant_referrals"] as const;
export type SubmissionKind = typeof submissionKinds[number];

export const submissionTypes = ["all", "forms", "merchants", "applications", "introductions", "referrals"] as const;
export type SubmissionType = typeof submissionTypes[number];
export const submissionTypeLabels: Record<SubmissionType, string> = {
  all: "All types", forms: "Website requests", merchants: "Merchant applications", applications: "Partner applications",
  introductions: "Partner introductions", referrals: "Referrals",
};
export const submissionKindLabels: Record<SubmissionKind, string> = {
  forms: "Website request", merchants: "Merchant application", applications: "Partner application",
  introductions: "Partner introduction", referrals: "Partner referral", merchant_referrals: "Merchant referral",
};
/** Both kinds of referral are one type to the people who work the list. */
export const kindsOfType = (type: SubmissionType): readonly SubmissionKind[] =>
  type === "all" ? submissionKinds : type === "referrals" ? ["referrals", "merchant_referrals"] : [type];

/** What the list shows. "new" is everything still waiting on us; the rest are the follow-up views people already link to. */
export const defaultSubmissionView = "recent";
export const submissionViews = [defaultSubmissionView, "new", "attention", "overdue", "due_today", "response_overdue", "delivery", "tests"] as const;
export type SubmissionView = typeof submissionViews[number];
export const submissionViewLabels: Record<SubmissionView, string> = {
  new: "Awaiting review or reply", attention: "Needs attention", overdue: "Overdue", due_today: "Due today", response_overdue: "Reply overdue",
  delivery: "Email problems", recent: "Everything", tests: "Staff tests",
};

export interface SubmissionRow {
  id: string; kind: SubmissionKind; name: string | null; about: string | null; status: string; received_at: string;
  owner: string | null; owner_name: string | null; due_at: string | null; overdue: boolean; response_overdue: boolean; email_problem: boolean;
  meta_issue?: "intake" | "unlinked" | null;
  task_id: number | null; contact_id: number | null; is_new: boolean;
  /** Sales leads only: the card volume they gave, and whether the contact is approved while its deal is not. */
  stated_volume: string | null; deal_waiting: boolean;
}
export interface SubmissionPage { rows: SubmissionRow[]; total: number; page: number; pageSize: number; owners: Array<{ email: string; name: string }>; counts: Record<SubmissionType, number> }

/** Where a submission lives once it is decided, and where the decision is made when that is not the review window. */
export function submissionHome(row: { kind: SubmissionKind; id: string; contact_id?: number | null }): { href: string; label: string } | null {
  switch (row.kind) {
    case "forms": return row.contact_id ? { href: `/dashboard/contacts/${row.contact_id}`, label: "Contact" } : null;
    case "merchants": return { href: `/dashboard/merchant-applications?applicationId=${row.id}`, label: "Merchants" };
    case "applications": return { href: `/dashboard/referral-program?tab=applications&appStatus=all&application=${row.id}`, label: "Partners" };
    case "introductions": return { href: `/dashboard/referral-program?tab=referrals&introduction=${row.id}`, label: "Partners" };
    case "referrals": return { href: "/dashboard/referral-program?tab=referrals", label: "Partners" };
    case "merchant_referrals": return null;
  }
}
