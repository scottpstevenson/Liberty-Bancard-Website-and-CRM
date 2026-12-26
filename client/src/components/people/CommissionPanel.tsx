import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { formatBusinessDate, plural } from "@shared/crm-format";
import type { AgentMerchant, AgentQuota } from "@shared/schema";
import { AgentSplitApproval } from "@/components/crm/AgentSplitApproval";
import { TaskPicker } from "@/components/work/TaskPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { Facts } from "./Facts";
import { formatCurrency, type PersonAgent } from "./person";

const assignMerchantSchema = z.object({ dealId: z.coerce.number<string | number>().min(1, "Select a merchant"), merchantName: z.string().optional() });
type AssignMerchantData = z.infer<typeof assignMerchantSchema>;
type Residual = { netRevenue: string | null; agentCommission: string | null };

/** Split, quota, residuals and assigned merchants of one agent. */
export function CommissionPanel({ agent, onEdit, onQuota }: { agent: PersonAgent; onEdit: () => void; onQuota: () => void }) {
  const { user } = useAuth(), { toast } = useToast();
  const quotas = useQuery<AgentQuota[]>({ queryKey: ["/api/agent-quotas"] });
  const quota = quotas.data?.find(q => q.agentId === agent.id);
  const merchants = useQuery<AgentMerchant[]>({ queryKey: ["/api/agent-merchants", agent.id], queryFn: async () => (await apiRequest("GET", `/api/agent-merchants?agentId=${agent.id}`)).json() });
  const residuals = useQuery<Residual[]>({ queryKey: ["/api/merchant-residuals", "agent", agent.id], queryFn: async () => (await apiRequest("GET", `/api/merchant-residuals?agentId=${agent.id}`)).json() });
  const form = useForm<z.input<typeof assignMerchantSchema>, unknown, AssignMerchantData>({ resolver: zodResolver(assignMerchantSchema), defaultValues: { dealId: 0, merchantName: "" } });
  const reload = () => queryClient.invalidateQueries({ queryKey: ["/api/agent-merchants", agent.id] });
  const assign = useMutation({
    mutationFn: async (data: AssignMerchantData) => { await apiRequest("POST", "/api/agent-merchants", { agentId: agent.id, dealId: data.dealId, ...(data.merchantName?.trim() ? { merchantName: data.merchantName.trim() } : {}) }); },
    onSuccess: () => { void reload(); toast({ title: "Merchant assigned" }); form.reset({ dealId: 0, merchantName: "" }); },
    onError: (err: Error) => toast({ title: "Merchant not assigned", description: requestProblem(err, "Check your connection, then try again."), variant: "destructive" }),
  });
  const unassign = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/agent-merchants/${id}`); },
    onSuccess: () => { void reload(); toast({ title: "Merchant removed from this agent" }); },
    onError: (err: Error) => toast({ title: "Merchant not removed", description: requestProblem(err, "Check your connection, then try again."), variant: "destructive" }),
  });
  const split = agent.commissionSplitPercent, sum = (key: keyof Residual) => (residuals.data ?? []).reduce((total, row) => total + parseFloat(row[key] || "0"), 0);
  const net = sum("netRevenue"), paid = sum("agentCommission");
  return <div className="space-y-6">
    <section className="space-y-3">
      <Facts items={[["Their split", <span data-testid="text-profile-split">{split === null ? "Not recorded" : `${split}%`}</span>], ["Owner share", <span data-testid="text-profile-override">{split === null ? "Not recorded" : `${100 - split}%`}</span>],
        ["Vesting", `${agent.vestingMonths ?? 3} months`], ["Quota", quotas.isError ? "Could not be loaded" : quota ? `${quota.actualDeals || 0} of ${plural(quota.targetDeals || 0, "opportunity", "opportunities")}, ${quota.period}` : "No quota set"],
        ["Opportunities", String(agent.totalDeals || 0)], ["Revenue managed", formatCurrency(agent.totalRevenue)]]} />
      {agent.notes && <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-3 text-sm" data-testid="text-profile-notes">{agent.notes}</p>}
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={onEdit} data-testid="button-edit-profile">Edit profile</Button><Button type="button" variant="outline" className="min-h-11" onClick={onQuota} data-testid="button-add-quota">Add quota</Button></div>
    </section>
    <AgentSplitApproval key={agent.id} agentId={agent.id} currentPercent={split} updatedAt={agent.updatedAt ? new Date(agent.updatedAt).toISOString() : null} actorId={String(user?.id ?? "")} isAdmin={user?.role === "admin"} />
    {residuals.isError ? <p role="alert" className="text-sm">Monthly residuals could not be loaded. <Button size="sm" variant="outline" onClick={() => void residuals.refetch()}>Try again</Button></p>
      : !!residuals.data?.length && <section className="space-y-2" data-testid="profile-residual-summary"><h3 className="font-semibold">Monthly residuals</h3>
        <Facts items={[["Net revenue", formatCurrency(net)], ["Paid to them", formatCurrency(paid)], ["Owner share", formatCurrency(net - paid)], ["Based on", plural(residuals.data.length, "merchant record")]]} /></section>}
    <section className="space-y-3">
      <h3 className="font-semibold">Assigned merchants{merchants.data ? ` (${merchants.data.length})` : ""}</h3>
      {merchants.isError ? <p role="alert" className="text-sm">The merchant list could not be loaded. <Button size="sm" variant="outline" onClick={() => void merchants.refetch()}>Try again</Button></p>
        : !merchants.data ? <Skeleton className="h-10 w-full" />
        : !merchants.data.length ? <p className="text-sm text-muted-foreground" data-testid="text-no-merchants">No merchants assigned yet.</p>
        : <ul className="divide-y rounded-md border" data-testid="list-assigned-merchants">{merchants.data.map(m => <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2" data-testid={`item-merchant-${m.id}`}>
          <span className="min-w-0 text-sm"><span className="block font-medium">{m.merchantName || "Merchant name not recorded"}</span><span className="block text-muted-foreground">Assigned {formatBusinessDate(m.assignedAt)}</span></span>
          <Button size="sm" variant="ghost" className="min-h-11" onClick={() => unassign.mutate(m.id)} disabled={unassign.isPending} data-testid={`button-unassign-${m.id}`}>Remove</Button></li>)}</ul>}
      <form onSubmit={form.handleSubmit(d => assign.mutate(d))} className="space-y-3">
        <TaskPicker label="Assign a merchant" kind="deal" value={form.watch("dealId") ? String(form.watch("dealId")) : ""} choose={id => form.setValue("dealId", id ? Number(id) : 0)} />
        {!!form.watch("dealId") && <><label className="block space-y-1 text-sm font-medium">Merchant name (optional)<Input {...form.register("merchantName")} data-testid="input-merchant-name" /></label>
          <Button type="submit" variant="outline" className="min-h-11" disabled={assign.isPending} data-testid="button-assign-merchant">{assign.isPending ? "Assigning…" : "Assign merchant"}</Button></>}
      </form>
    </section>
  </div>;
}
