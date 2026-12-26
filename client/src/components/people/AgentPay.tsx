import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { exportToCSV } from "@/lib/export-csv";
import type { Agent } from "@shared/schema";
import { formatCurrency } from "./person";

const calcSchema = z.object({
  agentId: z.coerce.number<string | number>().min(1, "Select an agent"),
  totalResidual: z.coerce.number<string | number>().min(0, "Enter a valid amount"),
  month: z.string().optional(),
});
type CalcFormData = z.infer<typeof calcSchema>;

interface CalcResult {
  agentId: number;
  agentName: string;
  splitPercent: number;
  totalResidual: number;
  repPayout: number;
  ownerOverride: number;
  month: string | null;
  breakdown: Array<{
    id: number;
    dealId: number;
    merchantName: string;
    share: number;
    repShare: number;
    ownerShare: number;
  }>;
}

/** The monthly residual split for one agent, and how agents are paid. */
export function AgentPay({ showModel }: { showModel: boolean }) {
  const { toast } = useToast();
  const { data: agents } = useQuery<Agent[]>({ queryKey: ["/api/agents"] });
  const activeAgents = agents?.filter((a) => a.status === "active") || [];
  const [calcResult, setCalcResult] = useState<CalcResult | null>(null);
  const calcForm = useForm<z.input<typeof calcSchema>, unknown, CalcFormData>({
    resolver: zodResolver(calcSchema),
    defaultValues: { agentId: 0, totalResidual: 0, month: "" },
  });
  const runCalculator = useMutation({
    mutationFn: async (data: CalcFormData) =>
      (await apiRequest("POST", "/api/agents/residual-calculator", data)).json() as Promise<CalcResult>,
    onSuccess: (result) => setCalcResult(result),
    onError: (err: Error) => toast({ title: "Not calculated", description: requestProblem(err,"Check the entries, then try again."), variant: "destructive" }),
  });
  const exportAgentPayouts = (result: CalcResult) => {
    const rows = result.breakdown.map(b => ({
      merchantName: b.merchantName,
      totalShare: b.share.toFixed(2),
      repPayout: b.repShare.toFixed(2),
      ownerOverride: b.ownerShare.toFixed(2),
    }));
    rows.push({
      merchantName: "TOTAL",
      totalShare: result.totalResidual.toFixed(2),
      repPayout: result.repPayout.toFixed(2),
      ownerOverride: result.ownerOverride.toFixed(2),
    });
    exportToCSV(rows, `${result.agentName.replace(/\s/g, "_")}_payout_${result.month || "monthly"}`, [
      { key: "merchantName", label: "Merchant" },
      { key: "totalShare", label: "Total Residual Share" },
      { key: "repPayout", label: "Rep Payout" },
      { key: "ownerOverride", label: "Owner Override" },
    ]);
  };

  return <div className="space-y-8">
    <Card data-testid="card-residual-calculator">
      <CardHeader>
        <CardTitle className="text-lg">Monthly residual calculator</CardTitle>
        <CardDescription>
          Enter the residual the processor paid for one agent’s merchants. It is split by that agent’s percentage.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...calcForm}>
          <form onSubmit={calcForm.handleSubmit((d) => runCalculator.mutate(d))} className="space-y-4 max-w-md">
            <FormField control={calcForm.control} name="agentId" render={({ field }) => (
              <FormItem>
                <FormLabel>Agent</FormLabel>
                <Select onValueChange={field.onChange} value={String(field.value || "")}>
                  <FormControl><SelectTrigger data-testid="select-calc-agent"><SelectValue placeholder="Select agent" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {activeAgents.map(a => (
                      <SelectItem key={a.id} value={String(a.id)} data-testid={`option-calc-agent-${a.id}`}>
                        {a.firstName} {a.lastName} ({a.commissionSplitPercent ?? 60}% split)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={calcForm.control} name="totalResidual" render={({ field }) => (
              <FormItem>
                <FormLabel>Residual received ($)</FormLabel>
                <FormControl><Input {...field} type="number" step="0.01" min={0} placeholder="e.g. 2500.00" data-testid="input-calc-total" /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={calcForm.control} name="month" render={({ field }) => (
              <FormItem>
                <FormLabel>Month (optional)</FormLabel>
                <FormControl><Input {...field} placeholder="e.g. April 2026" data-testid="input-calc-month" /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <Button type="submit" disabled={runCalculator.isPending} data-testid="button-run-calculator">
              {runCalculator.isPending ? "Calculating…" : "Calculate split"}
            </Button>
          </form>
        </Form>

        {calcResult && (
          <div className="mt-8 space-y-4" data-testid="calc-result">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-lg">Results for {calcResult.agentName}{calcResult.month ? ` — ${calcResult.month}` : ""}</h3>
              <Button size="sm" variant="outline" onClick={() => exportAgentPayouts(calcResult)} data-testid="button-export-payout">
                <Download className="w-4 h-4 mr-1" /> Export CSV
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card className="bg-muted/40">
                <CardContent className="pt-6">
                  <div className="text-sm text-muted-foreground">Total residual</div>
                  <div className="text-2xl font-bold" data-testid="text-calc-total">{formatCurrency(calcResult.totalResidual)}</div>
                </CardContent>
              </Card>
              <Card className="border-primary/30 bg-primary/5">
                <CardContent className="pt-6">
                  <div className="text-sm text-muted-foreground">Rep payout ({calcResult.splitPercent}%)</div>
                  <div className="text-2xl font-bold text-primary" data-testid="text-calc-rep-payout">{formatCurrency(calcResult.repPayout)}</div>
                </CardContent>
              </Card>
              <Card className="border-green-500/30 bg-green-500/5">
                <CardContent className="pt-6">
                  <div className="text-sm text-muted-foreground">Owner share ({100 - calcResult.splitPercent}%)</div>
                  <div className="text-2xl font-bold text-green-700 dark:text-green-400" data-testid="text-calc-owner-override">{formatCurrency(calcResult.ownerOverride)}</div>
                </CardContent>
              </Card>
            </div>

            {calcResult.breakdown.length > 0 && (
              <div>
                <h4 className="font-medium mb-2">By merchant</h4>
                <Table data-testid="table-calc-breakdown">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Merchant</TableHead>
                      <TableHead className="text-right">Total share</TableHead>
                      <TableHead className="text-right">Rep payout</TableHead>
                      <TableHead className="text-right">Owner share</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {calcResult.breakdown.map((b, i) => (
                      <TableRow key={i} data-testid={`row-breakdown-${b.dealId}`}>
                        <TableCell className="font-medium">{b.merchantName}</TableCell>
                        <TableCell className="text-right">{formatCurrency(b.share)}</TableCell>
                        <TableCell className="text-right text-primary">{formatCurrency(b.repShare)}</TableCell>
                        <TableCell className="text-right text-green-700 dark:text-green-400">{formatCurrency(b.ownerShare)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="border-t-2 font-semibold bg-muted/30">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right">{formatCurrency(calcResult.totalResidual)}</TableCell>
                      <TableCell className="text-right text-primary">{formatCurrency(calcResult.repPayout)}</TableCell>
                      <TableCell className="text-right text-green-700 dark:text-green-400">{formatCurrency(calcResult.ownerOverride)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
            {calcResult.breakdown.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No merchants assigned to this agent yet. Assign them under Commission on the person to get a per-merchant breakdown.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
    {showModel && <div className="max-w-3xl space-y-6 text-sm" data-testid="card-comp-model">
      <section className="space-y-2" data-testid="comp-model-structure">
        <h3 className="text-lg font-semibold">How agents are paid</h3>
        <ol className="list-decimal space-y-2 pl-5">
          <li><strong className="font-medium">The processor pays the owner.</strong> Payarc pays 50% of the spread on every merchant account. The spread is what is left after the processor's costs.</li>
          <li><strong className="font-medium">The owner pays the agent.</strong> The agent gets their split of that payment, usually 60% to 70%. Open a person and choose Commission to see their split.</li>
          <li><strong className="font-medium">The owner keeps the rest.</strong> With a 65% split, that is 35%: about 15 to 20 cents of every dollar of spread, or 0.05% to 0.10% of card volume.</li>
        </ol>
      </section>
      <section className="space-y-2">
        <h3 className="text-lg font-semibold">Example</h3>
        <dl className="divide-y rounded-lg border bg-card">
          {[["The processor pays the owner", "$1,000"], ["The agent gets 65%", "$650"], ["The owner keeps 35%", "$350"]].map(([label, amount]) => <div key={label} className="flex justify-between gap-4 px-4 py-2"><dt>{label}</dt><dd className="font-medium tabular-nums">{amount}</dd></div>)}
        </dl>
      </section>
      <section className="space-y-2">
        <h3 className="text-lg font-semibold">Usual splits</h3>
        <dl className="divide-y rounded-lg border bg-card">
          {[["New agent", "First 12 months, or fewer than 10 merchants", "50% to 60%"], ["Experienced agent", "12 months or more, with 10 to 25 active merchants", "60% to 70%"], ["Top agent or ISO", "25 merchants or more, or an ISO agreement", "70% to 80%"]].map(([label, note, split]) => <div key={label} className="flex justify-between gap-4 px-4 py-2"><dt><span className="font-medium">{label}</span><span className="block text-muted-foreground">{note}</span></dt><dd className="shrink-0 font-medium tabular-nums">{split}</dd></div>)}
        </dl>
      </section>
      <section className="space-y-2">
        <h3 className="text-lg font-semibold">When a merchant or an agent leaves</h3>
        <ul className="list-disc space-y-2 pl-5">
          <li>An agent usually earns on a merchant after 90 days of processing. A merchant lost before then may not lead to a payment for that month.</li>
          <li>If a merchant leaves within 6 months of starting, the agent may have to pay back some or all of what they earned on it.</li>
          <li>When an agent leaves, the owner keeps the merchants and pays the agent nothing more, unless their contract says otherwise.</li>
        </ul>
        <p className="text-muted-foreground">Terms for one agent are in the Notes on their profile. Open the person, choose Commission, then Edit profile.</p>
      </section>
    </div>}
  </div>;
}
