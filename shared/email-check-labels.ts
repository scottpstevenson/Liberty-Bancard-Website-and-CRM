/**
 * Plain labels for a ZeroBounce answer, the kind of mailbox an address is, and the published credit prices.
 * Pure: no database, no network. Status and sub-status meanings follow
 * https://www.zerobounce.net/docs/email-validation-api-quickstart/v2-status-codes (read 2026-12-25).
 */
export const EMAIL_CHECK_LABELS = [
  "valid", "shared_inbox", "catch_all", "unknown",
  "invalid", "spam_trap", "abuse", "disposable", "global_suppression", "do_not_mail",
] as const;
export type EmailCheckLabel = typeof EMAIL_CHECK_LABELS[number];

const SUB_STATUS_LABELS: Record<string, EmailCheckLabel> = {
  role_based: "shared_inbox", role_based_catch_all: "shared_inbox", role_based_accept_all: "shared_inbox",
  possible_trap: "spam_trap", toxic: "abuse", disposable: "disposable",
  // ZeroBounce describes a forwarded MX domain as "similar to a disposable domain".
  mx_forward: "disposable", global_suppression: "global_suppression",
};
const clean = (value: string | null | undefined) => String(value ?? "").trim().toLowerCase();

export function labelZeroBounceResult(status: string | null | undefined, subStatus?: string | null): EmailCheckLabel {
  const sub = SUB_STATUS_LABELS[clean(subStatus)];
  switch (clean(status)) {
    // A role address on an accept-all domain comes back as "valid". It is still a shared inbox.
    case "valid": return sub === "shared_inbox" ? "shared_inbox" : "valid";
    case "invalid": return "invalid";
    case "spamtrap": return "spam_trap";
    case "abuse": return "abuse";
    case "do_not_mail": return sub ?? "do_not_mail";
    case "catch-all": return "catch_all";
    default: return "unknown";
  }
}

/** Shared inboxes stay blocked until the owner picks a policy; everything except a pass is blocked. */
export const emailCheckAllowsSending = (label: EmailCheckLabel): boolean => label === "valid";

export type MailboxKind = "website_match" | "personal" | "named" | "shared" | "system";

const PERSONAL_DOMAINS = [
  "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "rocketmail.com", "hotmail.com", "outlook.com", "live.com",
  "msn.com", "aol.com", "icloud.com", "me.com", "mac.com", "comcast.net", "att.net", "sbcglobal.net", "bellsouth.net",
  "verizon.net", "cox.net", "charter.net", "earthlink.net", "proton.me", "protonmail.com",
];
// The same system mailboxes the national program never checks, plus the shapes automated senders use.
const SYSTEM_PATTERN = "^(no[._-]?reply|do[._-]?not[._-]?reply|abuse|postmaster|mailer-daemon|privacy|webmaster|hostmaster)$";
const SHARED_PATTERN = "^(info|contact|contactus|office|hello|support|sales|admin|billing|accounts?|accounting|service|services|"
  + "customerservice|customercare|team|help|hr|jobs|careers|marketing|media|press|reception|frontdesk|bookings?|appointments?|"
  + "reservations?|enquir(y|ies)|inquir(y|ies)|mail|email|orders|store|shop|payroll|general|management)[0-9]*([._+-].*)?$";

/** Host only: no scheme, path, port or leading www. */
export function websiteHost(website: string | null | undefined): string | null {
  const host = clean(website).replace(/^[a-z]+:\/\//, "").split("/")[0].split(":")[0].replace(/^www\./, "");
  return host || null;
}

export function mailboxKind(email: string, website: string | null | undefined): MailboxKind {
  const [local, domain = ""] = clean(email).split("@");
  if (new RegExp(SYSTEM_PATTERN).test(local)) return "system";
  if (new RegExp(SHARED_PATTERN).test(local)) return "shared";
  if (PERSONAL_DOMAINS.includes(domain)) return "personal";
  const host = websiteHost(website);
  return host && (domain === host || domain.endsWith(`.${host}`)) ? "website_match" : "named";
}

/** SQL form of mailboxKind. Both arguments are trusted column expressions, never request values. */
export function mailboxKindSql(emailSql: string, websiteSql: string): string {
  const local = `split_part(lower(btrim(${emailSql})),'@',1)`;
  const domain = `split_part(lower(btrim(${emailSql})),'@',2)`;
  const host = `NULLIF(regexp_replace(split_part(split_part(regexp_replace(lower(btrim(coalesce(${websiteSql},''))),'^[a-z]+://',''),'/',1),':',1),'^www[.]',''),'')`;
  return `(CASE WHEN ${local} ~ '${SYSTEM_PATTERN}' THEN 'system' WHEN ${local} ~ '${SHARED_PATTERN}' THEN 'shared'
    WHEN ${domain} IN (${PERSONAL_DOMAINS.map(d => `'${d}'`).join(",")}) THEN 'personal'
    WHEN ${domain}=${host} OR right(${domain},length(${host})+1)='.'||${host} THEN 'website_match' ELSE 'named' END)`;
}

/** Pay-as-you-go packs shown on https://www.zerobounce.net/pricing on 2026-12-25, before any promotion. */
export const ZEROBOUNCE_PRICES_READ_ON = "2026-12-25";
export const ZEROBOUNCE_PRICES = [
  { credits: 2_000, usdPerCredit: 0.0195, usd: 39 }, { credits: 5_000, usdPerCredit: 0.0138, usd: 69 },
  { credits: 10_000, usdPerCredit: 0.0129, usd: 129 }, { credits: 25_000, usdPerCredit: 0.01096, usd: 274 },
  { credits: 50_000, usdPerCredit: 0.00998, usd: 499 }, { credits: 100_000, usdPerCredit: 0.00649, usd: 649 },
  { credits: 250_000, usdPerCredit: 0.005196, usd: 1_299 }, { credits: 500_000, usdPerCredit: 0.004398, usd: 2_199 },
  { credits: 1_000_000, usdPerCredit: 0.003199, usd: 3_199 },
] as const;

/** Cheapest way to buy at least this many credits: the exact amount at its volume rate, or a larger, cheaper pack. */
export function estimateCreditCost(credits: number): { credits: number; buyCredits: number; usd: number } {
  if (credits <= 0) return { credits: 0, buyCredits: 0, usd: 0 };
  const rate = [...ZEROBOUNCE_PRICES].reverse().find(p => p.credits <= credits);
  const options = ZEROBOUNCE_PRICES.filter(p => p.credits >= credits).map(p => ({ buyCredits: p.credits as number, usd: p.usd as number }));
  if (rate) options.push({ buyCredits: credits, usd: Math.round(credits * rate.usdPerCredit * 100) / 100 });
  options.sort((a, b) => a.usd - b.usd || b.buyCredits - a.buyCredits);
  return { credits, ...options[0] };
}
