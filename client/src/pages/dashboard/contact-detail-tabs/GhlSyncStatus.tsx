import { formatBusinessDateTime } from "@shared/crm-format";
import type { Contact } from "@shared/schema";
import { Chip, Panel, type Tone } from "./shared";

type ReceiptLevel = "recorded_locally" | "waiting" | "processing" | "provider_accepted" | "provider_accepted_partial" | "held" | "ambiguous" | "failed" | "not_applicable";

export interface ContactProjectionStatus {
  present: boolean;
  receiptLevel: ReceiptLevel;
  state: string | null;
  exportDisposition: string | null;
  exportReason: string | null;
  desiredGeneration: number | null;
  settledGeneration: number | null;
  attemptCount: number | null;
  deferralCount: number | null;
  dispatchState: string | null;
  lastDispatchAt: string | null;
  nextAttemptAt: string | null;
  lastErrorCode: string | null;
  terminalReason: string | null;
  componentReceipts: Record<string, { attempted?: number; ok?: number; failed?: number; ambiguous?: number; lastHttpStatus?: number | null }>;
}

export const PROJECTION_LEVEL_LABELS: Record<ReceiptLevel, { label: string; detail: string; tone: Tone }> = {
  recorded_locally: { label: "Waiting to be sent", detail: "The latest changes are saved in this CRM and have not gone to GHL yet.", tone: "plain" },
  waiting: { label: "Waiting to try again", detail: "GHL has not confirmed the latest changes yet.", tone: "warn" },
  processing: { label: "Being sent", detail: "The latest changes are going to GHL now.", tone: "plain" },
  provider_accepted: { label: "Accepted by GHL", detail: "GHL accepted the latest changes. We have not checked the saved copy in GHL.", tone: "good" },
  provider_accepted_partial: { label: "Partly accepted by GHL", detail: "GHL accepted the contact and its tags. Some permission or profile fields were not sent. We have not checked the saved copy in GHL.", tone: "warn" },
  held: { label: "Kept in this CRM", detail: "This contact is not sent to GHL.", tone: "plain" },
  ambiguous: { label: "Needs a check", detail: "GHL may already have the latest changes, but it did not answer. They will not be sent again until someone checks.", tone: "warn" },
  failed: { label: "Not sent", detail: "Every try failed, or GHL cannot take this contact.", tone: "bad" },
  not_applicable: { label: "Nothing to send", detail: "No change to this contact is waiting to go to GHL.", tone: "plain" },
};

interface Props {
  contact: Contact;
  ghlSyncStatus?: {
    isSynced?: boolean; isRecent?: boolean; ghlContactId?: string | null; lastSyncedAt?: string | null;
    projection?: ContactProjectionStatus | null;
    linkEvidence?: string;
    outgoingControl?: { state: "enabled" | "paused" | "unknown"; epoch?: number | null; ownerSelected?: boolean | null };
  };
  resyncToGhlMutation: { mutate: () => void; isPending: boolean };
}

/** Whether GHL (the outside marketing system) has this contact. The plain answer is on top; support details stay folded. */
export function GhlSyncStatus({ contact, ghlSyncStatus }: Props) {
  const status = ghlSyncStatus, projection = status?.projection, ghlId = status?.ghlContactId || contact.ghlContactId;
  const level = projection ? PROJECTION_LEVEL_LABELS[projection.receiptLevel] ?? { label: "Not known", detail: "This page does not recognize the answer about GHL, so do not assume it worked.", tone: "warn" as const } : null;
  return (
    <Panel title="Copy in GHL" testId="section-ghl-sync-status">
      <div className="space-y-2 text-sm">
        <p className="flex flex-wrap items-center gap-2"><Chip tone={status?.isSynced && status.isRecent ? "good" : "warn"} testId="badge-ghl-sync-status">{!status ? "GHL status could not be loaded" : status.isSynced && status.isRecent ? "Synced with GHL recently" : "Not synced with GHL recently"}</Chip>
          {status?.lastSyncedAt && <span className="text-muted-foreground" data-testid="text-ghl-last-synced">Last synced {formatBusinessDateTime(status.lastSyncedAt)}</span>}</p>
        {level ? <p className="flex max-w-[70ch] flex-wrap items-center gap-2"><Chip tone={level.tone} testId="badge-projection-level">{level.label}</Chip><span>{level.detail}</span></p>
          : status && <p data-testid="text-projection-unavailable">We could not tell whether the latest changes went to GHL.</p>}
        <p className="max-w-[70ch] text-muted-foreground" data-testid="text-ghl-outgoing">{outgoingCopy(status?.outgoingControl)}</p>
      </div>
      {(ghlId || projection) && <details className="mt-2 border-t text-sm">
        <summary className="cursor-pointer py-3 font-medium">Details for support</summary>
        <div className="space-y-2 pb-1 text-muted-foreground">
          {ghlId && <p className="break-all" data-testid="text-ghl-contact-id">GHL contact ID {ghlId} <span className="break-normal" data-testid="text-ghl-link-evidence">(saved here, not checked in GHL)</span></p>}
          {projection && <SupportDetails projection={projection} />}
        </div>
      </details>}
    </Panel>
  );
}

export function outgoingCopy(control?: { state: "enabled" | "paused" | "unknown" } | null): string {
  if (!control || control.state === "unknown") return "We do not know whether contacts are being sent to GHL right now.";
  if (control.state === "paused") return "Sending contacts to GHL is paused, so nothing is being sent now.";
  return "Sending contacts to GHL is on. Changes go out when this contact's turn comes. No messages are sent to them.";
}

function SupportDetails({ projection }: { projection: ContactProjectionStatus }) {
  const { components, ...requests } = (projection.componentReceipts ?? {}) as Record<string, any>;
  const receipts = Object.entries(requests) as Array<[string, { ok?: number; failed?: number; ambiguous?: number }]>;
  const outcomes = Object.entries((components ?? {}) as Record<string, { state?: string; heldKeys?: string[]; code?: string }>);
  const words = (code: string) => code.replace(/_/g, " ");
  return (
    <div className="space-y-2 break-words" data-testid="section-projection-receipts">
      {projection.present && <p data-testid="text-projection-counters">Version {projection.settledGeneration ?? "not known"} of {projection.desiredGeneration ?? "not known"} sent, {projection.attemptCount ?? "unknown"} tries, {projection.deferralCount ?? "unknown"} delays
        {projection.nextAttemptAt && ["waiting", "recorded_locally"].includes(projection.receiptLevel) ? `, next try ${formatBusinessDateTime(projection.nextAttemptAt)}` : ""}
        {projection.lastErrorCode ? `, last error ${projection.lastErrorCode}` : ""}{projection.terminalReason ? `, stopped because ${projection.terminalReason}` : ""}.</p>}
      {outcomes.length > 0 && <ul data-testid="list-projection-component-outcomes">{outcomes.map(([name, outcome]) => <li key={name}>{words(name)}: {words(String(outcome?.state ?? "unknown"))}
        {outcome?.heldKeys?.length ? ` (not sent to GHL: ${outcome.heldKeys.join(", ")})` : ""}{outcome?.code ? ` (${outcome.code})` : ""}</li>)}</ul>}
      {receipts.length > 0 && <ul data-testid="list-projection-component-receipts">{receipts.map(([name, receipt]) => <li key={name}>{words(name)}: {receipt.ok ?? 0} accepted, {receipt.failed ?? 0} rejected, {receipt.ambiguous ?? 0} without an answer</li>)}</ul>}
    </div>
  );
}
