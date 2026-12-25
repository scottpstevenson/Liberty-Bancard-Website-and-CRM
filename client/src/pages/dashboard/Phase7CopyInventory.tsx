import { useState } from "react";
import { z } from "zod";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { BUTTON } from "@/components/operator/GoLiveControls";
import { Empty, Heading, Loaded, Rows } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";

const row = z.object({
  owner: z.string(), asset_id: z.string(), name: z.string(), status: z.string(), version: z.number().nullable(), step_id: z.string(), step_order: z.number(), subject: z.string().nullable(), body: z.string().nullable(),
  delay_days: z.number().nullable(), delay_hours: z.number().nullable(), contentHash: z.string(), disposition: z.string(), findings: z.array(z.object({ rule: z.string(), match: z.string(), why: z.string() })).default([]),
});
const contract = z.object({ asOf: z.string(), complete: z.boolean(), rows: z.array(row), pins: z.array(z.object({ sequence_id: z.number(), vertical: z.string(), lifecycle_state: z.string() })) });
const ready = z.object({
  asOf: z.string(), selection: z.literal("volume_based_pilot_not_conversion_winner"), rankedVerticals: z.array(z.object({ vertical: z.string(), eligibleBusinesses: z.number().int().nonnegative() })),
  inventory: z.object({ releaseBlockers: z.array(z.object({ key: z.string(), state: z.enum(["blocked", "ok", "unknown"]), label: z.string().optional() }).passthrough()) }).passthrough(),
});
export type ReviewCopyDraft = { key: string; vertical: string; sourceSequenceId: string; challengerSubject: string; touch2: string; touch3: string };
const OWNER: Record<string, string> = { sequence: "Sequence", campaign: "Campaign", template: "Template" };
const get = <T,>(url: string, schema: z.ZodType<T>) => async ({ signal }: { signal: AbortSignal }) => schema.parse(await (await apiRequest("GET", url, undefined, undefined, signal)).json());
const wait = (days: number | null, hours: number | null) => (!days && !hours ? "right away" : `${[days ? plural(days, "day") : "", hours ? plural(hours, "hour") : ""].filter(Boolean).join(" ")} later`);

/** Suggested wording to start from. A person edits and approves it before anyone gets it. */
function suggestion(sequenceId: number, vertical: string): ReviewCopyDraft {
  const [challengerSubject, context] = vertical === "Healthcare" ? ["Patient-payment processing at {{companyName}}", "patient-payment processing"]
    : vertical === "Automotive" ? ["A review of repair-invoice card fees", "card-paid repair invoices"]
    : vertical === "Beauty/Spa" ? ["A review of card payments and tips", "card payments, tips and any recurring charges"]
    : vertical === "Construction/Trades/Home Services" ? ["A review of invoice and deposit card fees", "card-paid invoices and deposits"]
    : ["A statement review for {{companyName}}", "card-payment processing"];
  const cta = "https://libertybancard.com/upload-statement";
  return {
    key: "phase7-" + sequenceId + "-" + new Date().toISOString().slice(0, 10), vertical, sourceSequenceId: String(sequenceId), challengerSubject,
    touch2: `Hello,\n\nFollowing up on my note about ${context} at {{companyName}}. A statement review can separate network costs, processor markup and fixed fees using the same transaction volume.\n\nIf a breakdown would be useful, you can request a review at ${cta}. Please use the secure form rather than emailing financial documents.`,
    touch3: `Hello,\n\nThis is my final follow-up about reviewing ${context} at {{companyName}}. If a fee breakdown would help later, you can request a review at ${cta}.\n\nNo need to reply if the timing is not right.`,
  };
}

/** Which sequences could be tested, and every email now in the CRM. Reads only. */
export function Phase7CopyInventory({ onSelect }: { onSelect: (draft: ReviewCopyDraft) => void }) {
  const [open, setOpen] = useState(false);
  const inventory = useCrmQuery({ queryKey: ["/api/admin/cro07/phase7/inventory"], enabled: open, queryFn: get("/api/admin/cro07/phase7/inventory", contract) });
  const eligibility = useCrmQuery({ queryKey: ["/api/admin/cro07/phase7/eligibility"], enabled: open, queryFn: get("/api/admin/cro07/phase7/eligibility", ready) });
  return <section className="space-y-4" aria-label="Start a test">
    <Heading title="Start a test" action={<Button variant="outline" className={BUTTON} aria-expanded={open} onClick={() => setOpen(v => !v)} data-testid="button-ab-inventory">{open ? "Hide sequences" : "Choose a sequence"}</Button>}>You need a paused sequence of three emails that is part of a campaign package.</Heading>
    {open && <>
      <Loaded query={eligibility} what="who could be in a test">{data => <div className="space-y-1 text-sm" data-testid="ab-eligibility"><p>{data.rankedVerticals.length ? `Businesses ready now, most first: ${data.rankedVerticals.slice(0, 3).map(v => `${plainLabel(v.vertical)} (${v.eligibleBusinesses.toLocaleString("en-US")})`).join(", ")}.` : "No business is ready to be in a test yet. You can still write a draft."}</p></div>}</Loaded>
      <Loaded query={inventory} what="the emails in the CRM">{data => {
        const choices = data.rows.flatMap(r => { const pins = data.pins.filter(p => p.sequence_id === Number(r.asset_id) && p.lifecycle_state === "current"); return r.owner === "sequence" && r.step_order === 1 && pins.length === 1 && ["paused", "draft"].includes(r.status) ? [{ row: r, vertical: pins[0].vertical }] : []; });
        return <div className="space-y-4">
          {!data.complete && <p role="status" className="text-sm">There are too many emails to read at once, so a test cannot be started here. Tell your developer.</p>}
          {choices.length ? <Rows>{choices.map(({ row: r, vertical }) => <li key={r.step_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"><p className="min-w-0 flex-1 basis-52"><span className="block break-words font-medium">{r.name}</span><span className="block break-words text-muted-foreground">{plainLabel(vertical)}. Subject now: {r.subject || "none"}</span></p><Button variant="outline" className={BUTTON} disabled={!data.complete} aria-label={`Draft a test for ${r.name}`} onClick={() => onSelect(suggestion(Number(r.asset_id), vertical))}>Draft a test</Button></li>)}</Rows> : <Empty testId="ab-no-sequences">No sequence can be tested yet. It must be paused and part of a campaign package.</Empty>}
          <TechnicalSection title="Every email in the CRM" hint={plural(data.rows.length, "email")} testId="ab-all-copy"><p className="text-sm text-muted-foreground">Read {formatBusinessDateTime(data.asOf)}. A flag is only a hint for the person who reviews the wording.</p>
            <Rows>{data.rows.map(r => <li key={`${r.owner}:${r.step_id}`} className="px-4 py-1"><details><summary className="min-h-11 cursor-pointer content-center break-words"><span className="font-medium">{r.subject || "No subject"}</span><span className="text-muted-foreground">. {OWNER[r.owner] ?? plainLabel(r.owner)}: {r.name}{r.findings.length ? `. ${plural(r.findings.length, "flag")}` : ""}</span></summary>
              <div className="space-y-2 pb-3"><p className="text-muted-foreground">{plainLabel(r.status)}. Email {r.step_order}, {wait(r.delay_days, r.delay_hours)}.</p><p className="max-w-prose whitespace-pre-wrap break-words">{r.body || "No wording yet."}</p>
                <div data-testid={`copy-findings-${r.owner}-${r.step_id}`}>{r.findings.length ? <ul className="space-y-1" aria-label="Copy review findings">{r.findings.map((f, i) => <li key={`${f.rule}:${i}`}>{f.why} <q className="text-muted-foreground">{f.match}</q></li>)}</ul> : <p className="text-muted-foreground">No flags. A person still has to approve it.</p>}</div>
                <p className="break-all text-muted-foreground">{r.owner} {r.asset_id}, step {r.step_id}, version {r.version ?? "not set"}, {r.disposition}, {r.contentHash}</p></div></details></li>)}</Rows></TechnicalSection>
          {!!eligibility.data?.inventory.releaseBlockers.length && <TechnicalSection title="What still stops sending"><ul className="list-disc space-y-1 pl-5 text-sm">{eligibility.data.inventory.releaseBlockers.map(b => <li key={b.key}>{b.label ?? plainLabel(b.key)}{b.state === "ok" ? ": ready" : b.state === "unknown" ? ": not known" : ""}</li>)}</ul></TechnicalSection>}
        </div>;
      }}</Loaded>
    </>}
  </section>;
}
