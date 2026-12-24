import { formatBusinessDate, formatMoney } from "@shared/crm-format";
import { Button } from "@/components/ui/button";

export type OrganizationCommission = { currency: null; reconciledEarnings: null; items: Array<{ id: number; period: string; amount: string | null; status: string; paidAt: string | null }>; nextCursor: number | null; paymentEvidence: string };
const month = (period: string) => /^\d{4}-\d{2}$/.test(period) ? new Date(`${period}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : period;
const STATUS: Record<string, string> = { pending: "Pending", approved: "Approved", paid: "Marked paid", held: "On hold" };

/** Only the organization's own partner share is provided, never another payee's ledger fields. */
export function PartnerCommissionLedger({ data, onOlder, onLatest, older = false }: { data: OrganizationCommission; onOlder: (id: number) => void; onLatest: () => void; older?: boolean }) {
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" data-testid="partner-commission-ledger">
      <h3 className="font-semibold">Recorded organization commissions</h3>
      {data.items.length ? <>
        <ul className="divide-y text-sm">{data.items.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <span><span className="font-medium">{month(row.period)}</span><span className="block text-muted-foreground">{STATUS[row.status] ?? "Status not recognized"}{row.paidAt ? ` ${formatBusinessDate(row.paidAt)}` : ""}</span></span>
            <span className="tabular-nums">{formatMoney(row.amount, { currency: null, cents: true })}</span>
          </li>))}</ul>
        <p className="text-sm text-muted-foreground">These are the amounts entered by staff. They have not been checked against a bank payment.</p>
      </> : <p className="text-sm">{older ? "No older commissions." : "No commissions have been recorded yet."}</p>}
      {(older || data.nextCursor) && <div className="flex gap-2">{older && <Button variant="outline" className="min-h-11" onClick={onLatest}>Latest</Button>}{data.nextCursor && <Button variant="outline" className="min-h-11" onClick={() => onOlder(data.nextCursor!)}>Older</Button>}</div>}
    </section>
  );
}
