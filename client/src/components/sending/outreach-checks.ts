import { formatPhone } from "@shared/crm-format";
import type { StatusItem } from "@/components/operator/StatusSummary";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { toReadableText } from "@/lib/api-error";

/** Where each part of Sending lives. The page is one address with four tabs. */
export const SENDING = "/dashboard/deliverability-hub";
export const SENDING_CONNECTIONS = `${SENDING}?tab=email-health`;
export const SENDING_INBOXES = `${SENDING}?tab=inbox-health`;

export interface GmailOAuthStatus {
  secretsPresent: boolean; encryptionAvailable: boolean; encryptionDetail: string; connected: boolean;
  email: string | null; connectedAt: string | null; aliases: string[]; acceptedAliases: string[]; scopes: string[];
}
export interface ColdEmailProbe {
  ok: boolean; method: string; apiReachable: boolean; requiredDomain: string; requiredSender: string; detectedDomain: string | null; detectedSender: string | null;
  domainVerified: boolean; senderVerified: boolean; attestation: { attestedBy: string; attestedAt: string; attestationNote: string } | null; probeTimestamp: string;
}
export interface SmsProbe {
  ok: boolean; method: string; apiReachable: boolean; smsCapable: boolean; smsSendingNumber: string | null; a2pApprovalAttested: boolean;
  a2pAttestation: { attestedBy: string; attestedAt: string } | null; phoneNumbers: { number: string; capabilities: string[] }[];
  consentNote: string; probeError: string | null; numberAttestation: { attestedBy: string } | null;
}
export const GMAIL_KEY = ["/api/admin/gmail-oauth/status"];
export const COLD_KEY = ["/api/admin/ghl-probes/cold-email"];
export const SMS_KEY = ["/api/admin/ghl-probes/sms"];
export const useGmailStatus = (enabled = true) => useCrmQuery<GmailOAuthStatus>({ enabled, queryKey: GMAIL_KEY, refetchInterval: 60_000 });
export const useColdEmailProbe = (enabled = true) => useCrmQuery<ColdEmailProbe>({ enabled, queryKey: COLD_KEY, refetchInterval: 120_000, retry: 1 });
export const useSmsProbe = (enabled = true) => useCrmQuery<SmsProbe>({ enabled, queryKey: SMS_KEY, refetchInterval: 120_000, retry: 1 });

export interface PreflightCheck { id: string; label: string; status: "pass" | "fail" | "warn" | "blocked"; detail: string }

/** The server's checks in plain words: the first sentence is for a pass, the second for anything else. */
const CHECK_TEXT: Record<string, { label: string; pass: string; other: string; href?: string; linkLabel?: string }> = {
  ghl_token: { label: "GoHighLevel access", pass: "An access token is saved.", other: "No valid access token is saved.", href: "/dashboard/ghl-integration?tab=settings", linkLabel: "Open GoHighLevel" },
  active_sequences: { label: "Campaign packages in place", pass: "Every current package has its campaign and sequence. This does not permit sending.", other: "A current package is missing its campaign or sequence, or could not be read.", href: "/dashboard/outbound-center?tab=sequences", linkLabel: "Open sequences" },
  package_qualification: { label: "Campaign packages reviewed", pass: "Every current package has approved, unchanged content.", other: "At least one package has content that is not approved or has changed since approval.", href: "/dashboard/outbound-center?tab=governance", linkLabel: "Open approvals" },
  bounce_handler: { label: "Bounced email handling", pass: "Bounced addresses are recorded.", other: "Bounces cannot be received until GoHighLevel is connected." },
  reply_stop: { label: "Stop after a reply", pass: "A reply pauses the contact's sequence.", other: "Replies cannot pause a sequence until GoHighLevel is connected." },
  sending_identity: { label: "A way to send email", pass: "The mail server or GoHighLevel is set up.", other: "Neither the mail server nor GoHighLevel is set up.", href: SENDING_CONNECTIONS, linkLabel: "Open connections" },
};
const WORDS: Record<PreflightCheck["status"], Pick<StatusItem, "tone" | "status">> = {
  pass: { tone: "ok", status: "passed" }, warn: { tone: "attention", status: "not passed" }, fail: { tone: "attention", status: "not passed" }, blocked: { tone: "unknown", status: "could not be read" },
};

export function preflightItems(checks: readonly PreflightCheck[]): StatusItem[] {
  return checks
    // The pause and the daily limit in force have their own lines above the checks.
    .filter(check => check.id !== "global_pause" && check.id !== "daily_cap")
    .map(check => {
      const known = CHECK_TEXT[check.id], passed = check.status === "pass";
      return { id: check.id, testId: `sending-check-${check.id}`, label: known?.label ?? check.label, ...WORDS[check.status],
        text: (known && (passed ? known.pass : known.other)) || toReadableText(check.detail), ...(!passed && known?.href ? { href: known.href, linkLabel: known.linkLabel } : {}) };
    });
}

type Read<T> = { data: T | undefined; isLoading: boolean };
/** A check that was not read is never shown as passed. */
function probeItem<T>(id: string, label: string, read: Read<T>, passed: (data: T) => boolean, text: (data: T) => string | undefined): StatusItem {
  const base = { id, testId: `sending-check-${id}`, label };
  if (!read.data) return { ...base, tone: "unknown", status: read.isLoading ? "checking" : "could not be read" };
  const ok = passed(read.data);
  return { ...base, tone: ok ? "ok" : "attention", status: ok ? "passed" : "not passed", text: text(read.data), ...(ok ? {} : { href: SENDING_CONNECTIONS, linkLabel: "Open connections" }) };
}
export function connectionItems(gmail: Read<GmailOAuthStatus>, cold: Read<ColdEmailProbe>, sms: Read<SmsProbe>): StatusItem[] {
  return [
    probeItem("encryption", "Saved passwords are encrypted", gmail, data => data.encryptionAvailable, data => data.encryptionAvailable ? undefined : "An administrator needs to add the encryption key on the server."),
    probeItem("gmail", "Gmail, for department email", gmail, data => data.connected, data => data.email ?? (data.secretsPresent ? "Sign-in is not finished." : "Not set up on the server.")),
    probeItem("first_contact", "First-contact email address", cold, data => data.ok, data => data.requiredSender),
    probeItem("texts", "Text number approved by the phone carriers", sms, data => data.ok, data => data.smsSendingNumber ? formatPhone(data.smsSendingNumber) : data.numberAttestation ? "Confirmed by an administrator." : "No text number found."),
  ];
}

/** Every check that has to pass before outreach is turned on, from the server's list and the live connections, once each. */
export function useOutreachChecks(enabled = true) {
  const report = useCrmQuery<{ timestamp: string; checks: PreflightCheck[] }>({ enabled, queryKey: ["/api/admin/outbound-preflight"], refetchInterval: 60_000 });
  const gmail = useGmailStatus(enabled), cold = useColdEmailProbe(enabled), sms = useSmsProbe(enabled);
  const items: StatusItem[] = [
    ...(report.data ? preflightItems(report.data.checks) : [{ id: "server_checks", label: "Server checks", tone: "unknown" as const, status: report.isLoading ? "checking" : "could not be read", testId: "sending-check-server" }]),
    ...connectionItems(gmail, cold, sms),
  ];
  const reads = [report, gmail, cold, sms];
  return { items, notPassed: items.filter(item => item.tone !== "ok"), asOf: report.data?.timestamp, isFetching: reads.some(read => read.isFetching), refetch: () => { for (const read of reads) void read.refetch(); } };
}
