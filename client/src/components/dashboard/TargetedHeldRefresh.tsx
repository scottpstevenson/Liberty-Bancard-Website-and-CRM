import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/queryClient";
import { ReleaseRecipientReview, type ReleaseReviewRecipient } from "./ReleaseRecipientReview";
import { EXACT_RELEASE_MAX_RECIPIENTS, MAX_ENROLLMENT_ID } from "@shared/sfp-launch-inventory";

interface RefreshReceipt {
  enrollmentId: number;
  refreshed: boolean;
  reviewRecipient: ReleaseReviewRecipient | null;
  subject: string | null;
  reason: string | null;
  audit: "recorded" | "failed" | null;
}

export function parseEnrollmentIds(value: string) {
  const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
  const ids = tokens.map(Number);
  if (tokens.length > EXACT_RELEASE_MAX_RECIPIENTS ||
    tokens.some((token, i) => !/^[1-9]\d*$/.test(token) || ids[i] > MAX_ENROLLMENT_ID) ||
    new Set(ids).size !== ids.length) return null;
  return ids;
}

export function TargetedHeldRefresh({ onStart }: { onStart: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<RefreshReceipt[]>([]);
  const ids = parseEnrollmentIds(value);

  async function refresh(enrollmentIds: number[]) {
    onStart();
    setResults([]);
    setBusy(true);
    try {
      for (let offset = 0; offset < enrollmentIds.length; offset += 2) {
        const receipts = await Promise.all(enrollmentIds.slice(offset, offset + 2).map(async enrollmentId => {
          try {
            return (await apiRequest("POST", "/api/canonical-enrichment/release/refresh-held", { enrollmentId })).json() as Promise<RefreshReceipt>;
          } catch (error) {
            const pause = error instanceof Error && error.message.startsWith("409:");
            return { enrollmentId, refreshed: false, reviewRecipient: null, subject: null, audit: null,
              reason: pause ? "Outreach must be paused to do this." : "This could not be confirmed. Try again." };
          }
        }));
        setResults(previous => [...previous, ...receipts]);
      }
    } finally {
      setBusy(false);
    }
  }

  const verified = results.flatMap(r => r.reviewRecipient ? [r.reviewRecipient] : []);
  const subjects = new Map(results.flatMap(r => r.subject === null ? [] : [[r.enrollmentId, r.subject] as const]));
  return <details className="mt-4 rounded-md border p-3" data-testid="targeted-held-refresh">
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium md:min-h-9 md:py-2">Update the emails for people on hold</summary>
    <p className="mt-2 text-sm text-muted-foreground">If the emails changed after someone was prepared, bring them up to date here. They stay on hold.</p>
    <label className="mt-2 block text-sm">
      Enrollment numbers, up to 50
      <Textarea className="mt-1" rows={3} maxLength={560} value={value} disabled={busy} onChange={e => { setValue(e.target.value); setResults([]); }} />
    </label>
    {!ids && <p role="alert" className="mt-1 text-sm text-destructive">Enter up to 50 different enrollment numbers, separated by commas or spaces.</p>}
    <Button className="mt-2 min-h-11 md:min-h-9" variant="outline" size="sm" disabled={busy || !ids?.length} onClick={() => { if (ids?.length) void refresh(ids); }}>
      {busy ? "Updating emails…" : "Update emails"}
    </Button>
    {(busy || results.length > 0) && <p className="mt-2 text-sm" role="status">
      {results.length} of {ids?.length ?? 0} checked. {verified.length} have the current emails. {results.filter(r => r.refreshed).length} updated.
    </p>}
    {results.some(r => r.reason || r.audit === "failed") && <ul className="mt-2 space-y-1 text-sm">
      {results.filter(r => r.reason || r.audit === "failed").map(r => <li key={r.enrollmentId}>
        Enrollment {r.enrollmentId}: {r.reason ?? "Up to date."}{r.audit === "failed" ? " The activity record could not be written." : ""}
      </li>)}
    </ul>}
    <ReleaseRecipientReview recipients={verified} verifiedSubjects={subjects} />
  </details>;
}
