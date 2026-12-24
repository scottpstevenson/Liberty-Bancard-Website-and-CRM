import { businessDayKey, formatBusinessDateTime } from "./business-time";
import { formatMoney, plural } from "./crm-format";
import { volumeBandLabel } from "./public-inquiry";

/**
 * One reading of a deal's owner, next step, volume and warning, used by the board card, the list, the deal record,
 * the phone screens and any other page that names a deal. Presentation only: nothing here filters, authorizes or
 * writes a deal.
 */
export type DealSummaryInput = {
  id?: number;
  name?: string | null;
  pipeline?: string | null;
  stage?: string | null;
  owner?: string | null;
  /** Display name the server resolved for `owner`; the raw owner is an email address. */
  ownerName?: string | null;
  companyId?: number | null;
  nextAction?: string | null;
  nextFollowUp?: string | Date | null;
  totalVolume?: string | number | null;
  /** The visitor's own volume answer (code from shared/public-inquiry), for deals made from a website request. */
  statedVolumeBand?: string | null;
  archivedAt?: string | Date | null;
};

const CLOSED_STAGES: readonly string[] = ["Closed Won", "Closed Lost"];
/** Later sales stages, where a merchant application is close enough for manager review to mean something. */
const MANAGER_REVIEW_STAGES: readonly string[] = ["Verbal Commit", "Promise to Submit", "Closed Won"];

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/* ---------------------------------------------------------------- owner */

export type DealOwnerSummary = { state: "assigned" | "none"; name: string; email: string | null };

/** A person's name, never a bare email address. The email stays available for a tooltip. */
export function dealOwnerSummary(deal: Pick<DealSummaryInput, "owner" | "ownerName">): DealOwnerSummary {
  const owner = text(deal.owner);
  const named = text(deal.ownerName);
  if (!owner && !named) return { state: "none", name: "Not assigned", email: null };
  const email = owner.includes("@") ? owner : null;
  if (named) return { state: "assigned", name: named, email };
  if (!email) return { state: "assigned", name: owner, email: null };
  const words = email.split("@")[0].split(/[._+-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1));
  return { state: "assigned", name: words.join(" ") || owner, email };
}

/* ------------------------------------------------------------ next step */

export type DealNextStep = {
  state: "closed" | "overdue" | "today" | "scheduled" | "undated" | "none" | "unreadable";
  /** What happens next, in the rep's words, or a plain statement that nothing is recorded. */
  step: string;
  /** Relative due label ("Due tomorrow", "Overdue 3 days"); null when no date is saved. */
  due: string | null;
  /** The exact saved time, for a tooltip or the deal record. */
  dueAt: string | null;
};

const dayNumber = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** "Due today", "Due in 4 days", "Overdue 2 days": counted in business days on the calendar, not 24-hour blocks. */
export function relativeDue(value: string | Date | null | undefined, now: Date = new Date()): { overdue: boolean; today: boolean; label: string } | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  const due = businessDayKey(date), today = businessDayKey(now);
  if (!due || !today) return null;
  const days = dayNumber(due) - dayNumber(today);
  const overdue = date.getTime() < now.getTime();
  if (days === 0) return { overdue, today: true, label: overdue ? "Overdue today" : "Due today" };
  if (days === 1) return { overdue, today: false, label: "Due tomorrow" };
  return { overdue, today: false, label: days > 0 ? `Due in ${days} days` : `Overdue ${plural(-days, "day")}` };
}

export function dealNextStep(deal: Pick<DealSummaryInput, "stage" | "nextAction" | "nextFollowUp">, now: Date = new Date()): DealNextStep {
  const step = text(deal.nextAction);
  if (CLOSED_STAGES.includes(deal.stage ?? "")) return { state: "closed", step: deal.stage!, due: null, dueAt: null };
  const stored = deal.nextFollowUp !== null && deal.nextFollowUp !== undefined && deal.nextFollowUp !== "";
  const due = relativeDue(deal.nextFollowUp, now);
  if (stored && !due) return { state: "unreadable", step: step || "Follow up", due: "Saved date cannot be read", dueAt: null };
  if (due) {
    return {
      state: due.overdue ? "overdue" : due.today ? "today" : "scheduled",
      step: step || "Follow up",
      due: due.label,
      dueAt: formatBusinessDateTime(deal.nextFollowUp!),
    };
  }
  return step ? { state: "undated", step, due: null, dueAt: null } : { state: "none", step: "No next step", due: null, dueAt: null };
}

/* --------------------------------------------------------------- volume */

export const MONTHLY_VOLUME_MAX = 1_000_000_000;
export type ParsedMonthlyVolume = { ok: true; value: string | null } | { ok: false; message: string };

/**
 * Reads what a person typed ("42,000", "$42,000.50", "42k") into the stored form: a plain decimal string, or null to clear.
 * The server uses the same function, so the form and the API cannot disagree.
 */
export function parseMonthlyVolume(input: unknown): ParsedMonthlyVolume {
  const invalid = { ok: false as const, message: "Enter monthly volume as a dollar amount, for example 42,000. Leave it blank if you do not know it." };
  if (input === null || input === undefined) return { ok: true, value: null };
  if (typeof input !== "string" && typeof input !== "number") return invalid;
  const raw = String(input).trim();
  if (!raw) return { ok: true, value: null };
  const match = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*([kKmM])?$/.exec(raw);
  if (!match) return invalid;
  const amount = Number(match[1].replace(/,/g, "") + (match[2] ?? "")) * (match[3] ? (/k/i.test(match[3]) ? 1_000 : 1_000_000) : 1);
  if (!Number.isFinite(amount)) return invalid;
  if (amount === 0) return { ok: false, message: "Monthly volume must be more than zero. Leave it blank if you do not know it." };
  if (amount > MONTHLY_VOLUME_MAX) return { ok: false, message: "Monthly volume must be $1,000,000,000 or less." };
  return { ok: true, value: String(Math.round(amount * 100) / 100) };
}

/** The stored number, or null when it is missing, zero or legacy text that is not an amount. */
export function monthlyVolumeAmount(value: string | number | null | undefined): number | null {
  const parsed = parseMonthlyVolume(value);
  return parsed.ok && parsed.value !== null ? Number(parsed.value) : null;
}

export type DealVolumeSummary = {
  kind: "monthly" | "stated" | "none";
  label: "Monthly volume" | "Stated volume";
  text: string;
  amount: number | null;
};

/** A number a rep entered wins; otherwise the visitor's own answer, labelled as theirs; otherwise "Not recorded". */
export function dealVolume(deal: Pick<DealSummaryInput, "totalVolume" | "statedVolumeBand">): DealVolumeSummary {
  const amount = monthlyVolumeAmount(deal.totalVolume);
  if (amount !== null) return { kind: "monthly", label: "Monthly volume", text: formatMoney(amount), amount };
  const stated = volumeBandLabel(text(deal.statedVolumeBand) || undefined);
  if (stated) return { kind: "stated", label: "Stated volume", text: stated, amount: null };
  return { kind: "none", label: "Monthly volume", text: "Not recorded", amount: null };
}

export type VolumeTotals = { deals: number; withVolume: number; withoutVolume: number; total: number | null; label: string };

/** A total never hides the deals it could not count: "5 deals, 2 without volume". */
export function dealVolumeTotals(deals: ReadonlyArray<Pick<DealSummaryInput, "totalVolume">>): VolumeTotals {
  const amounts = deals.map((d) => monthlyVolumeAmount(d.totalVolume)).filter((v): v is number => v !== null);
  const withoutVolume = deals.length - amounts.length;
  const total = amounts.length ? amounts.reduce((sum, v) => sum + v, 0) : null;
  const parts = [plural(deals.length, "deal")];
  if (withoutVolume > 0) parts.push(`${withoutVolume.toLocaleString("en-US")} without volume`);
  return { deals: deals.length, withVolume: amounts.length, withoutVolume, total, label: parts.join(", ") };
}

/** Column-width money: "$42K", "$1.2M". Null stays a dash, never $0. */
export function compactMoney(value: number | null): string {
  return value === null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
}

/* -------------------------------------------- closed-won gaps, warnings */

export type WonGap = "owner" | "company";
/** A won sales deal needs an owner and a company before onboarding can be prepared. */
export function wonDealGaps(deal: Pick<DealSummaryInput, "pipeline" | "stage" | "owner" | "companyId">): WonGap[] {
  if (deal.stage !== "Closed Won" || (deal.pipeline && deal.pipeline !== "sales")) return [];
  return [...(text(deal.owner) ? [] : ["owner" as const]), ...(deal.companyId ? [] : ["company" as const])];
}

/** Plain statement of what a won (or about to be won) deal still needs, naming the exact fields. Null when nothing is missing. */
export function wonGapMessage(deal: Pick<DealSummaryInput, "owner" | "companyId">): string | null {
  const gaps = wonDealGaps({ ...deal, stage: "Closed Won", pipeline: "sales" });
  if (!gaps.length) return null;
  const missing = gaps.map((gap) => (gap === "owner" ? "an owner" : "a linked company")).join(" and ");
  return `Onboarding cannot start until this deal has ${missing}. Add ${gaps.length > 1 ? "them" : "it"} here, then save.`;
}

/** At most one warning per card: the most useful thing to fix first. */
export function dealWarning(deal: DealSummaryInput, now: Date = new Date()): string | null {
  const gaps = wonDealGaps(deal);
  if (gaps.length === 2) return "Won without an owner or company";
  if (gaps.length === 1) return gaps[0] === "owner" ? "Won without an owner" : "Won without a linked company";
  if (CLOSED_STAGES.includes(deal.stage ?? "")) return null;
  if (!text(deal.owner)) return "No owner";
  return null;
}

/** Whole days an open deal has gone without any change, once that reaches two weeks. */
export function dealIdleDays(deal: { stage?: string | null; updatedAt?: string | Date | null }, now: Date = new Date()): number | null {
  if (!deal.updatedAt || CLOSED_STAGES.includes(deal.stage ?? "")) return null;
  const days = Math.floor((now.getTime() - new Date(deal.updatedAt).getTime()) / 86_400_000);
  return days >= 14 ? days : null;
}

/** The handoff checklist belongs to a deal that is won; before that none of its items can be acted on. */
export const showsHandoffReview = (deal: Pick<DealSummaryInput, "pipeline" | "stage">) =>
  (deal.pipeline ?? "sales") === "sales" && deal.stage === "Closed Won";

export const showsManagerReview = (deal: Pick<DealSummaryInput, "pipeline" | "stage">) =>
  (deal.pipeline ?? "sales") === "sales" && MANAGER_REVIEW_STAGES.includes(deal.stage ?? "");

export type DealSummary = {
  owner: DealOwnerSummary;
  next: DealNextStep;
  volume: DealVolumeSummary;
  warning: string | null;
};
export function dealSummary(deal: DealSummaryInput, now: Date = new Date()): DealSummary {
  return { owner: dealOwnerSummary(deal), next: dealNextStep(deal, now), volume: dealVolume(deal), warning: dealWarning(deal, now) };
}

/* -------------------------------------------------------------- filters */

/** "all": every chosen filter must hold. "any": at least one. No chosen filter keeps everything. */
export function matchesDealFilters<T>(deal: T, criteria: ReadonlyArray<(deal: T) => boolean>, mode: "all" | "any"): boolean {
  if (!criteria.length) return true;
  return mode === "any" ? criteria.some((test) => test(deal)) : criteria.every((test) => test(deal));
}
