import { formatBusinessDate, formatBusinessDateTime, formatMoney, formatPhone, plural } from "@shared/crm-format";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOwnerNames } from "@/hooks/use-owner-names";
import { getActionMeta, LoadProblem, offerReason, SectionLoading, words, type ActivityEvent } from "./shared";

interface AuditLogEntry {
  id: number;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  details: Record<string, unknown> | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  actorType: string | null;
  actorId: string | null;
  createdAt: string;
}

interface ChangeHistoryTabProps {
  entityType: string;
  entityId: number;
}

/** Bookkeeping the system keeps for itself. A change to only these is still listed, as one plain line. */
const internal = (key: string) => ["updatedAt", "createdAt", "scoreBreakdown", "dealBlueprint", "savingsProposal", "boardingLog", "linkedinEnrichmentLog", "version", "offerRoutedAt", "offerRoutingSource", "offerMatchedSignals"].includes(key)
  || /(Id|Ids|Fence|Version|Hash|Key|Token|Breakdown|Fingerprint)$/.test(key);
const FIELD_WORDS: Record<string, string> = { doNotContact: "Do not contact", assignedTo: "Owner", owner: "Owner", companyName: "Business name", lifecycleState: "Relationship stage", dncReason: "Do not contact reason", archivedAt: "Archived", primaryOfferPath: "Suggested offer", offerReasoning: "Why this offer", offerConfidence: "How sure we are, out of 100", recommendedNextAction: "Suggested next step", processorDetected: "Current provider" };

const fieldName = (key: string) => FIELD_WORDS[key] ?? words(key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()) ?? key;

function valueText(key: string, value: unknown, nameOf: (owner: string) => string): string {
  if (value === null || value === undefined || value === "") return "Empty";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.every(item => typeof item !== "object") ? value.join(", ") || "Empty" : plural(value.length, "item");
  if (typeof value === "object") return "Updated";
  const text = key === "offerReasoning" ? offerReason(String(value)) : String(value);
  if (/(volume|amount|value)$/i.test(key) && /^\d+(\.\d+)?$/.test(text)) return formatMoney(Number(text));
  if (/phone$/i.test(key)) return formatPhone(text);
  if (/^(owner|assignedTo)$/.test(key)) return nameOf(text);
  if (/^\d{4}-\d\d-\d\d(T|$)/.test(text)) return formatBusinessDate(text);
  return /^[A-Z]+(_[A-Z]+)*$/.test(text) && text.length > 3 || /^[a-z]+(_[a-z]+)+$/.test(text) ? words(text)! : text;
}

function readChanges(entry: AuditLogEntry, nameOf: (owner: string) => string) {
  const before = entry.beforeState ?? {}, after = entry.afterState ?? {}, shown: Array<{ field: string; from: string; to: string }> = [];
  let hidden = false;
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key] ?? null) === JSON.stringify(after[key] ?? null)) continue;
    const from = valueText(key, before[key], nameOf), to = valueText(key, after[key], nameOf);
    if (internal(key) || (from === to && from !== "Updated")) hidden = true;
    else shown.push({ field: fieldName(key), from, to });
  }
  return { shown, hidden };
}

function ChangeEntry({ entry, nameOf }: { entry: AuditLogEntry; nameOf: (owner: string) => string }) {
  // A record without an earlier state has nothing to compare with, so its first values are not presented as edits.
  const { shown, hidden } = entry.beforeState ? readChanges(entry, nameOf) : { shown: [], hidden: false };
  const person = entry.userId ? nameOf(entry.userId) : null;
  const who = entry.actorType === "ai" ? "AI assistant" : entry.actorType === "system" ? "Automatic" : person && person !== entry.userId ? person : entry.userId ? "Someone no longer on the team list" : "Person not recorded";
  const { label } = getActionMeta({ id: String(entry.id), type: "audit", action: entry.action, entityType: entry.entityType, entityId: entry.entityId ?? 0, details: entry.details ?? {}, createdAt: entry.createdAt } as ActivityEvent);
  return (
    <li className="space-y-1 py-3 text-sm first:pt-0" data-testid={`history-entry-${entry.id}`}>
      <p className="font-medium" data-testid={`history-action-${entry.id}`}>{label}</p>
      <p className="text-muted-foreground"><span data-testid={`history-actor-${entry.id}`}>{who}</span>, <span data-testid={`history-time-${entry.id}`}>{formatBusinessDateTime(entry.createdAt)}</span></p>
      {shown.length > 0 && <dl className="space-y-1 pt-1" data-testid={`history-diff-${entry.id}`}>
        {shown.map(change => <div key={change.field} className="break-words"><dt className="inline text-muted-foreground">{change.field}: </dt><dd className="inline">{change.from} <span className="text-muted-foreground">changed to</span> <span className="font-medium">{change.to}</span></dd></div>)}
      </dl>}
      {!shown.length && hidden && <p className="text-muted-foreground">Only system details changed.</p>}
    </li>
  );
}

/** Shown inside the History drawer, so it is a plain list and not a card in a card. */
export function ChangeHistoryTab({ entityType, entityId }: ChangeHistoryTabProps) {
  const nameOf = useOwnerNames();
  const { data: logs, isLoading, isError, refetch } = useQuery<AuditLogEntry[]>({
    queryKey: ["/api/audit-logs/entity", entityType, entityId],
    queryFn: async () => {
      const res = await fetch(`/api/audit-logs/entity/${entityType}/${entityId}?limit=100`, { credentials: "include" });
      if (!res.ok) throw new Error("Change history unavailable");
      return res.json();
    },
    enabled: !!entityId,
    staleTime: 30000,
  });

  if (isError) return <LoadProblem what="The change history" onRetry={() => void refetch()} />;
  if (isLoading) return <SectionLoading label="Loading change history" />;
  if (!logs?.length) return <p className="text-sm text-muted-foreground" data-testid="history-empty">No changes recorded yet.</p>;
  return (
    <div data-testid="change-history-timeline">
      <ul className="divide-y">{logs.map(entry => <ChangeEntry key={entry.id} entry={entry} nameOf={nameOf} />)}</ul>
      {logs.length >= 100 && <p className="border-t pt-3 text-sm text-muted-foreground">Showing the latest 100 changes.</p>}
    </div>
  );
}
