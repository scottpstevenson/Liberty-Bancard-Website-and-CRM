import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { formatMoney, plural } from "@shared/crm-format";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Tier = { id: number; label: string | null; minReferrals: number; maxReferrals: number | null; commissionAmount: string | null };
type Ranking = { leaderboard: Array<{ rank: number; displayName: string; referrals: number; conversions: number; earnings: number; partnerId: number }>; month: string };
const range = (t: Tier) => t.maxReferrals == null ? `${t.minReferrals} or more referrals` : t.minReferrals === t.maxReferrals ? plural(t.minReferrals, "referral") : `${t.minReferrals} to ${t.maxReferrals} referrals`;
const count = (value: string) => /^\d{1,5}$/.test(value.trim()) && Number(value) >= 1;

function TierDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [label, setLabel] = useState(""), [min, setMin] = useState(""), [max, setMax] = useState(""), [amount, setAmount] = useState("");
  const valid = count(min) && (!max.trim() || (count(max) && Number(max) >= Number(min))) && /^\d+(\.\d{1,2})?$/.test(amount.trim());
  const create = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/commission-tiers", { label: label.trim(), minReferrals: Number(min), maxReferrals: max.trim() ? Number(max) : null, commissionAmount: amount.trim() })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/commission-tiers"] }); toast({ title: "Tier added" }); onClose(); },
    onError: (error) => toast({ title: "Tier not added", description: plainError(error), variant: "destructive" }),
  });
  const field = (id: string, text: string, value: string, set: (v: string) => void, mode?: "numeric" | "decimal") => (
    <div className="space-y-1"><Label htmlFor={id}>{text}</Label><Input id={id} className="min-h-11 text-base md:text-sm" inputMode={mode} value={value} onChange={(e) => set(e.target.value)} data-testid={id} /></div>
  );
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent className="flex max-h-[85dvh] max-w-md flex-col gap-0 p-0">
        <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Add commission tier</DialogTitle><DialogDescription>An amount per converted referral.</DialogDescription></DialogHeader>
        <form id="add-tier" className="flex-1 space-y-4 overflow-y-auto p-4" onSubmit={(e) => { e.preventDefault(); if (valid) create.mutate(); }}>
          {field("input-tier-label", "Name (optional)", label, setLabel)}
          <div className="grid grid-cols-2 gap-3">{field("input-tier-min", "From, referrals", min, setMin, "numeric")}{field("input-tier-max", "To (optional)", max, setMax, "numeric")}</div>
          {field("input-tier-amount", "Amount, in US dollars", amount, setAmount, "decimal")}
        </form>
        <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="min-h-11" disabled={create.isPending} onClick={onClose}>Cancel</Button>
          <Button type="submit" form="add-tier" className="min-h-11" disabled={!valid || create.isPending} data-testid="button-submit-tier">{create.isPending ? "Adding…" : "Add tier"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Commission tiers and who has referred the most, on one page. */
export function PartnerCommissionPanel({ isAdmin }: { isAdmin: boolean }) {
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [period, setPeriod] = useState<"alltime" | "monthly">("alltime");
  const tiers = useCrmQuery<Tier[]>({ queryKey: ["/api/commission-tiers"] });
  const ranking = useCrmQuery<Ranking>({ queryKey: [`/api/partners/leaderboard?period=${period}`] });
  const remove = useMutation({
    mutationFn: async (id: number) => (await apiRequest("DELETE", `/api/commission-tiers/${id}`)).json(),
    onSuccess: () => { setRemoving(null); void queryClient.invalidateQueries({ queryKey: ["/api/commission-tiers"] }); toast({ title: "Tier removed" }); },
    onError: (error) => toast({ title: "Tier not removed", description: plainError(error), variant: "destructive" }),
  });
  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby="tiers-heading">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="tiers-heading" className="text-lg font-semibold">Commission tiers</h2>{isAdmin && <Button variant="outline" className="min-h-11 gap-2" onClick={() => setAdding(true)} data-testid="button-add-tier"><Plus className="h-4 w-4" /> Add tier</Button>}</div>
        {tiers.isError ? <CrmDataState state="unavailable" message="Commission tiers could not be loaded." onRetry={() => void tiers.refetch()} />
          : !tiers.data ? <CrmDataState state="loading" message="Loading commission tiers…" />
          : tiers.data.length === 0 ? <p className="rounded-lg border bg-card p-4 text-sm" data-testid="text-no-tiers">No tiers. Each partner's own agreed commission applies.</p>
          : <ul className="divide-y rounded-lg border bg-card">{tiers.data.map((t) => (
            <li key={t.id} className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm" data-testid={`row-tier-${t.id}`}>
              <span><span className="font-medium">{t.label || "Unnamed tier"}</span><span className="block text-muted-foreground">{range(t)}</span></span>
              <span className="flex items-center gap-2"><span className="font-medium tabular-nums">{formatMoney(t.commissionAmount)} each</span>
                {isAdmin && (removing === t.id
                  ? <><Button variant="destructive" className="min-h-11" disabled={remove.isPending} onClick={() => remove.mutate(t.id)}>Remove tier</Button><Button variant="outline" className="min-h-11" onClick={() => setRemoving(null)}>Keep</Button></>
                  : <Button variant="ghost" className="min-h-11" onClick={() => setRemoving(t.id)} data-testid={`button-delete-tier-${t.id}`}>Remove</Button>)}</span>
            </li>))}</ul>}
      </section>
      <section className="space-y-3" aria-labelledby="ranking-heading" data-testid="leaderboard-tab">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="ranking-heading" className="text-lg font-semibold">Most referrals</h2>
          <div className="flex gap-2" role="group" aria-label="Period">{([["alltime", "All time"], ["monthly", "This month"]] as const).map(([value, text]) => <Button key={value} variant={period === value ? "secondary" : "outline"} aria-pressed={period === value} className="min-h-11" onClick={() => setPeriod(value)} data-testid={`button-period-${value}`}>{text}</Button>)}</div></div>
        {ranking.isError ? <CrmDataState state="unavailable" message="The ranking could not be loaded." onRetry={() => void ranking.refetch()} />
          : !ranking.data ? <CrmDataState state="loading" message="Loading the ranking…" />
          : ranking.data.leaderboard.length === 0 ? <p className="rounded-lg border bg-card p-4 text-sm" data-testid="card-leaderboard-empty">{period === "monthly" ? "No referrals converted this month." : "No referrals recorded yet."}</p>
          : <ol className="divide-y rounded-lg border bg-card">{ranking.data.leaderboard.map((e) => (
            <li key={e.partnerId} className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"><span><span className="mr-2 tabular-nums text-muted-foreground">{e.rank}.</span><span className="font-medium">{e.displayName}</span></span><span className="text-muted-foreground">{e.conversions} of {e.referrals} converted{e.earnings ? `, ${formatMoney(e.earnings)} commission recorded` : ""}</span></li>))}</ol>}
      </section>
      {adding && <TierDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
