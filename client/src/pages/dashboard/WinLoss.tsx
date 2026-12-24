import { mayDiscard } from "@/lib/discard-changes";
import { useState } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { useToast } from "@/hooks/use-toast";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { DealPicker, useDealNames } from "@/components/crm/DealPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WIN_LOSS_REASONS, type DealCompetitor } from "@shared/schema";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { winRateDisplay } from "@shared/win-rate";
import { Plus } from "lucide-react";

const count = (values: Array<string | null | undefined>) => {
  const totals = new Map<string, number>();
  for (const value of values) if (value) totals.set(value, (totals.get(value) ?? 0) + 1);
  return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
const EMPTY = { dealId: null as number | null, competitorName: "", competitorRate: "", competitorProgram: "", result: "", reason: "", notes: "" };

function EntryDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const set = (next: Partial<typeof EMPTY>) => setForm(f => ({ ...f, ...next }));
  const save = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/deal-competitors", {
      dealId: form.dealId, competitorName: form.competitorName.trim(), competitorRate: form.competitorRate.trim() || null, competitorProgram: form.competitorProgram.trim() || null,
      result: form.result, ...(form.result === "Won" ? { winFactor: form.reason } : { lossReason: form.reason }), notes: form.notes.trim() || null,
    })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/deal-competitors"] }); toast({ title: "Entry saved" }); onClose(); },
    onError: (error) => toast({ title: "The entry was not saved", description: plainError(error), variant: "destructive" }),
  });
  const ready = !!form.dealId && !!form.competitorName.trim() && !!form.result && !!form.reason;
  const leave = () => { if (!save.isPending && mayDiscard(JSON.stringify(form) !== JSON.stringify(EMPTY))) onClose(); };
  return (
    <Dialog open onOpenChange={o => { if (!o) leave(); }}>
      <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Add competitor entry</DialogTitle><DialogDescription>Record who else was in the deal and why it was won or lost.</DialogDescription></DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <DealPicker value={form.dealId} onChange={dealId => set({ dealId })} testId="input-deal" />
          <div className="space-y-2"><Label htmlFor="competitorName">Competitor</Label><Input id="competitorName" className="min-h-11 text-base" value={form.competitorName} onChange={e => set({ competitorName: e.target.value })} placeholder="Square, Stripe…" data-testid="input-competitor-name" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="competitorRate">Their rate (optional)</Label><Input id="competitorRate" className="min-h-11 text-base" value={form.competitorRate} onChange={e => set({ competitorRate: e.target.value })} placeholder="2.6%" data-testid="input-competitor-rate" /></div>
            <div className="space-y-2"><Label htmlFor="competitorProgram">Their program (optional)</Label><Input id="competitorProgram" className="min-h-11 text-base" value={form.competitorProgram} onChange={e => set({ competitorProgram: e.target.value })} placeholder="Flat rate" data-testid="input-competitor-program" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="wl-result">Result</Label><Select value={form.result} onValueChange={result => set({ result })}><SelectTrigger id="wl-result" className="min-h-11" data-testid="select-result"><SelectValue placeholder="Won or lost" /></SelectTrigger><SelectContent><SelectItem value="Won">Won</SelectItem><SelectItem value="Lost">Lost</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label htmlFor="wl-reason">Main reason</Label><Select value={form.reason} onValueChange={reason => set({ reason })}><SelectTrigger id="wl-reason" className="min-h-11" data-testid="select-reason"><SelectValue placeholder="Choose a reason" /></SelectTrigger><SelectContent>{WIN_LOSS_REASONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select></div>
          </div>
          <div className="space-y-2"><Label htmlFor="notes">Notes (optional)</Label><Textarea id="notes" className="text-base" value={form.notes} onChange={e => set({ notes: e.target.value })} data-testid="input-notes" /></div>
        </div>
        <DialogFooter className="gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="min-h-11" disabled={save.isPending} onClick={leave}>Cancel</Button>
          <Button className="min-h-11" onClick={() => save.mutate()} disabled={!ready || save.isPending} data-testid="button-save-competitor">{save.isPending ? "Saving…" : "Save entry"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function WinLoss() {
  const [adding, setAdding] = useState(false);
  const { data: entries = [], isLoading, isError, refetch } = useCrmQuery<DealCompetitor[]>({ queryKey: ["/api/deal-competitors"] });
  const deals = useDealNames(entries.length > 0);
  const dealName = (id: number | null) => deals.data?.find(d => d.id === id)?.name ?? (deals.isPending ? "Loading…" : "Deal not available to you");

  if (isLoading) return <CrmDataState state="loading" message="Loading competitor entries…" />;
  if (isError) return <CrmDataState state="unavailable" message="Competitor entries could not be loaded." onRetry={() => void refetch()} />;

  const wins = entries.filter(c => c.result === "Won").length, losses = entries.filter(c => c.result === "Lost").length;
  const rate = winRateDisplay(wins, wins + losses);
  const [competitor] = count(entries.map(c => c.competitorName));
  const lossReasons = count(entries.filter(c => c.result === "Lost").map(c => c.lossReason));
  const reasonOf = (c: DealCompetitor) => (c.result === "Won" ? c.winFactor : c.lossReason) || "Not recorded";
  const figures = [
    { id: "total-deals", label: "Entries", value: String(entries.length), note: `${wins} won, ${losses} lost` },
    { id: "win-rate", label: "Won against a competitor", value: rate.value, note: rate.note },
    { id: "top-competitor", label: "Met most often", value: competitor?.[0] ?? "—", note: competitor ? plural(competitor[1], "deal") : "No entries yet" },
    { id: "common-loss-reason", label: "Most common loss reason", value: lossReasons[0]?.[0] ?? "—", note: lossReasons[0] ? plural(lossReasons[0][1], "deal") : "No losses recorded" },
  ];
  return (
    <div className="space-y-5" data-testid="page-win-loss">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold" data-testid="text-page-title">Win/Loss</h2><p className="text-sm text-muted-foreground" data-testid="text-page-subtitle">Only deals where someone logged a competitor. The overall win rate is on Overview.</p></div>
        <Button className="min-h-11" onClick={() => setAdding(true)} data-testid="button-add-competitor"><Plus className="mr-2 h-4 w-4" aria-hidden="true" />Add entry</Button>
      </div>
      {entries.length === 0
        ? <div className="rounded-lg border bg-card p-6 text-sm" data-testid="text-no-results"><p className="font-medium">No competitor entries yet</p><p className="mt-1 text-muted-foreground">Add an entry when a deal is won or lost against another processor. Reasons and rates then show up here.</p></div>
        : <>
          <dl className="grid grid-cols-1 gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
            {figures.map(f => <div key={f.id} className="min-w-0"><dt className="text-sm text-muted-foreground">{f.label}</dt><dd className="truncate text-xl font-semibold" title={f.value} data-testid={`text-${f.id}`}>{f.value}</dd><dd className="text-xs text-muted-foreground">{f.note}</dd></div>)}
          </dl>
          <Card data-testid="card-results-table"><CardHeader className="pb-3"><CardTitle className="text-base">Entries</CardTitle></CardHeader><CardContent>
            <ul className="divide-y">{[...entries].sort((a, b) => b.id - a.id).map(c => (
              <li key={c.id} className="grid gap-x-4 gap-y-1 py-3 text-sm md:grid-cols-[1.5fr_1fr_auto_1.2fr_1fr_auto] md:items-center" data-testid={`row-competitor-${c.id}`}>
                {c.dealId ? <Link href={`/dashboard/pipeline?id=${c.dealId}`} className="min-h-11 min-w-0 truncate py-2.5 font-medium underline underline-offset-2 md:min-h-0 md:py-0" title={dealName(c.dealId)}>{dealName(c.dealId)}</Link> : <span className="font-medium">No deal linked</span>}
                <span className="min-w-0 truncate" title={c.competitorName}>vs. {c.competitorName}</span>
                <span><Badge variant={c.result === "Won" ? "default" : "destructive"} data-testid={`badge-result-${c.id}`}>{c.result ?? "Not recorded"}</Badge></span>
                <span className="min-w-0 truncate" title={reasonOf(c)}>{reasonOf(c)}</span>
                <span className="min-w-0 truncate text-muted-foreground">{[c.competitorRate, c.competitorProgram].filter(Boolean).join(", ") || "Rate not recorded"}</span>
                <span className="text-muted-foreground">{formatBusinessDate(c.createdAt)}</span>
                {c.notes && <p className="min-w-0 whitespace-pre-line break-words text-muted-foreground md:col-span-full" data-testid={`text-notes-${c.id}`}>{c.notes}</p>}
              </li>))}</ul>
          </CardContent></Card>
          {lossReasons.length > 0 && <Card data-testid="card-loss-breakdown"><CardHeader className="pb-3"><CardTitle className="text-base">Why deals were lost</CardTitle></CardHeader><CardContent className="space-y-3">
            {lossReasons.map(([reason, n]) => <div key={reason} className="space-y-1 text-sm"><p className="flex justify-between gap-2"><span>{reason}</span><span className="tabular-nums text-muted-foreground">{n}</span></p><div className="h-2 rounded-full bg-muted" aria-hidden="true"><div className="h-2 rounded-full bg-destructive" style={{ width: `${(n / lossReasons[0][1]) * 100}%` }} /></div></div>)}
          </CardContent></Card>}
        </>}
      {adding && <EntryDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
