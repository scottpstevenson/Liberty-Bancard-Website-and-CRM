import { Link } from "wouter";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { useCrmQuery } from "@/hooks/use-crm-query";

type Handoff = {
  total: number;
  leftOut: Array<{ id: number; name: string | null; contact: string | null; won: boolean; reasons: string[] }>;
  duplicates: Array<{ business: string | null; reasons: string[]; deals: Array<{ id: number; name: string | null; stage: string | null; createdAt: string | null }> }>;
};

const PLAIN: Record<string, string> = {
  "No merchant account is registered": "No merchant account added",
  "No registered merchant account is active": "Merchant account is not active",
  "Active account activation has not been recorded": "Account is active but has no activation date",
};
const summary = "flex min-h-11 cursor-pointer items-center text-sm font-medium";

/** Merchants the portfolio leaves out, with the reason, and onboardings that look like the same business. Changes nothing. */
export function MerchantHandoffReview() {
  const read = useCrmQuery<Handoff>({ queryKey: ["/api/portfolio/left-out"] });
  if (read.isError) return <p className="text-sm" role="alert">Merchants missing from the portfolio could not be checked. <button type="button" className="min-h-11 underline" onClick={() => void read.refetch()}>Try again</button></p>;
  if (!read.data || (!read.data.total && !read.data.duplicates.length)) return null;
  const { total, leftOut, duplicates } = read.data;
  return (
    <section className="divide-y rounded-lg border bg-card px-4" aria-label="Handoff checks" data-testid="merchant-handoff-review">
      {total > 0 && <details><summary className={summary}>{plural(total, "merchant")} not in the portfolio yet</summary>
        <p className="pb-2 text-sm text-muted-foreground">A merchant joins the portfolio when one of its accounts is active and has an activation date.</p>
        <ul className="divide-y pb-2">{leftOut.map(row => (
          <li key={row.id} className="grid gap-x-4 py-1 text-sm md:grid-cols-[1.4fr_1fr_1.6fr] md:items-center">
            <Link className="inline-flex min-h-11 min-w-0 items-center font-medium underline underline-offset-2" href={"/dashboard/contacts/" + row.id}><span className="truncate" title={row.name ?? undefined}>{row.name ?? "Unnamed contact"}</span></Link>
            <span className="text-muted-foreground">{row.contact}</span>
            <span>{row.reasons.map(r => PLAIN[r] ?? r).join(", ")}{row.won ? " (deal won)" : ""}</span>
          </li>))}</ul>
        {total > leftOut.length && <p className="pb-3 text-sm text-muted-foreground">Showing the first {leftOut.length}. Use the search below the portfolio title to check another merchant.</p>}
      </details>}
      {duplicates.length > 0 && <details><summary className={summary}>{plural(duplicates.length, "possible duplicate onboarding")}</summary>
        <p className="pb-2 text-sm text-muted-foreground">These onboardings look like the same business. Open each one and decide which to keep. Nothing is merged for you.</p>
        <ul className="divide-y pb-2">{duplicates.map(group => (
          <li key={group.deals[0]?.id} className="py-2 text-sm"><p className="font-medium">{group.business ?? "Business name not recorded"} <span className="font-normal text-muted-foreground">({group.reasons.join(", ").toLowerCase()})</span></p>
            <ul>{group.deals.map(d => <li key={d.id} className="flex flex-wrap items-center gap-x-3"><Link className="inline-flex min-h-11 items-center underline underline-offset-2" href={"/dashboard/pipeline?pipeline=onboarding&id=" + d.id}>Review {d.name ?? "unnamed onboarding"}</Link><span className="text-muted-foreground">{d.stage ?? "No stage"}, started {formatBusinessDate(d.createdAt)}</span></li>)}</ul>
          </li>))}</ul>
      </details>}
    </section>
  );
}
