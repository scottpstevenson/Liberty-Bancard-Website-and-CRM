import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Agent, AgentMerchant } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { sectionButton } from "./shared";

/** Who earns the residual on this deal. It is separate from the deal's owner. */
export function DealAgentAssignment({ dealId, agents }: { dealId: number; agents: Agent[] }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: assignment, isLoading, isError, refetch } = useQuery<AgentMerchant | null>({
    queryKey: ["/api/agent-merchants/deal", dealId],
    queryFn: async () => {
      const res = await fetch(`/api/agent-merchants/deal/${dealId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Agent assignment unavailable");
      return res.json();
    },
  });

  const assignMutation = useMutation({
    mutationFn: async (agentId: number | null) => {
      const res = await apiRequest("PUT", `/api/agent-merchants/deal/${dealId}/assign`, { agentId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-merchants/deal", dealId] });
      queryClient.invalidateQueries({ queryKey: ["/api/my-day"] });
      toast({ title: "Residual agent saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Residual agent not saved", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  if (isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading residual agent…</p>;
  if (isError) return <div role="alert" className="flex flex-wrap items-center gap-3 text-sm"><p>The residual agent could not be loaded.</p><Button size="sm" variant="outline" className={sectionButton} onClick={() => void refetch()}>Try again</Button></div>;

  const active = agents.filter(agent => agent.status === "active");
  // Someone who has left is still who this deal is assigned to, so they stay in the list.
  const former = assignment && !active.some(agent => agent.id === assignment.agentId) ? agents.find(agent => agent.id === assignment.agentId) : undefined;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Label htmlFor={`deal-agent-${dealId}`} className="text-sm font-normal text-muted-foreground">Residual agent</Label>
      <Select value={assignment ? String(assignment.agentId) : "none"} disabled={assignMutation.isPending} onValueChange={(val) => assignMutation.mutate(val === "none" ? null : Number(val))}>
        <SelectTrigger id={`deal-agent-${dealId}`} className="min-h-11 w-full text-base sm:w-56 lg:min-h-9 lg:text-sm" data-testid={`select-deal-agent-${dealId}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Not assigned</SelectItem>
          {former && <SelectItem value={String(former.id)} disabled>{former.firstName} {former.lastName} (no longer active)</SelectItem>}
          {active.map((agent) => <SelectItem key={agent.id} value={String(agent.id)}>{agent.firstName} {agent.lastName}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
