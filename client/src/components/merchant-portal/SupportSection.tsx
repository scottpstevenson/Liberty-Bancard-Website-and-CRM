import { PortalConversation } from "@/components/crm/PortalConversation";
import { useEffect, useState } from "react";
import { mayDiscard } from "@/lib/discard-changes";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus } from "lucide-react";
import type { Ticket } from "@shared/schema";
import { HelpCenter } from "@/components/HelpCenter";
import { formatDate } from "./portal-format";

export const TICKET_STATUS: Record<string, string> = { "New Ticket": "Received", "In Progress": "In progress", "Waiting on Merchant": "Waiting for your reply", "Resolved": "Resolved", "Closed": "Closed" };
type PortalTicket = Pick<Ticket, "id" | "subject" | "status" | "createdAt">;

/** The merchant's own requests. Home shows the open ones and Support shows them all. */
export function usePortalTickets(contactId: number | null | undefined) {
  const { user: viewer } = useAuth();
  return useQuery<{ data: PortalTicket[]; total: number }>({
    queryKey: ["/api/merchant-portal/tickets", viewer?.id, contactId],
    queryFn: async () => (await apiRequest("GET", "/api/merchant-portal/tickets")).json(),
    enabled: !!contactId && viewer?.role === "merchant",
  });
}

export function SupportTab({ contactId, subject, onSubjectUsed }: { contactId: number | null | undefined; subject?: string | null; onSubjectUsed?: () => void }) {
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [newTicket, setNewTicket] = useState({ subject: "", description: "", priority: "Normal" });

  // "Message support" elsewhere in the portal opens a new request about that subject.
  useEffect(() => {
    if (!subject) return;
    setNewTicket({ subject, description: "", priority: "High" });
    setCreateOpen(true);
    onSubjectUsed?.();
  }, [subject]);

  const {user: viewer} = useAuth();
  const [commandId, setCommandId] = useState(() => crypto.randomUUID());
  const { data: ticketsRes, isLoading, isError, refetch } = usePortalTickets(contactId);
  const tickets = ticketsRes?.data;

  const createMutation = useMutation({
    mutationFn: async (data: { subject: string; description: string; priority: string; contactId?: number }) => {
      const res = await apiRequest("POST", "/api/merchant-portal/tickets", {...data, commandId});
      return res.json();
    },
    onSuccess: () => {
      setCommandId(crypto.randomUUID());
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-portal/tickets"] });
      setCreateOpen(false);
      setNewTicket({ subject: "", description: "", priority: "Normal" });
      toast({ title: "Request sent", description: "Our support team can see it now. Replies appear here." });
    },
    onError: () => {
      toast({ title: "The request was not sent", description: "What you wrote is still here. Try again.", variant: "destructive" });
    },
  });

  const changeOpen = (open: boolean) => {
    if (!open) {
      if (!mayDiscard(!!(newTicket.subject.trim() || newTicket.description.trim()))) return;
      setNewTicket({ subject: "", description: "", priority: "Normal" });
    }
    setCreateOpen(open);
  };

  const handleCreateTicket = () => {
    if (!newTicket.subject.trim() || !newTicket.description.trim()) {
      toast({ title: "Add a subject and a description", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      subject: newTicket.subject,
      description: newTicket.description,
      priority: newTicket.priority,
    });
  };

  if (!contactId || viewer?.role !== "merchant") return <p role="status" className="text-sm">Support requests appear here once your login is linked to a merchant account. Until then, call 786-375-9726.</p>;
  if (isError) return <div role="alert" className="text-sm">Your support requests could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => refetch()}>Try again</Button></div>;
  if (isLoading) {
    return (
      <div className="space-y-3" data-testid="support-loading">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Support requests</h2>
        <Dialog open={createOpen} onOpenChange={changeOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-ticket">
              <Plus className="w-4 h-4 mr-2" />
              New request
            </Button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} className="flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0">
            <DialogHeader className="border-b p-4 pr-12">
              <DialogTitle>New support request</DialogTitle>
            </DialogHeader>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="space-y-2">
                <Label htmlFor="ticket-subject">Subject</Label>
                <Input
                  id="ticket-subject" maxLength={180}
                  value={newTicket.subject}
                  onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })}
                  placeholder="For example, the terminal will not turn on"
                  data-testid="input-ticket-subject"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-description">What do you need?</Label>
                <Textarea
                  id="ticket-description" maxLength={5000}
                  value={newTicket.description}
                  onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })}
                  data-testid="input-ticket-description"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-urgency">How soon do you need help?</Label>
                <Select value={newTicket.priority} onValueChange={(v) => setNewTicket({ ...newTicket, priority: v })}>
                  <SelectTrigger id="ticket-urgency" data-testid="select-ticket-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Low">When you can</SelectItem>
                    <SelectItem value="Normal">In the next few days</SelectItem>
                    <SelectItem value="High">Today</SelectItem>
                    <SelectItem value="Urgent">I cannot take payments</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <Button variant="outline" className="min-h-11" onClick={() => changeOpen(false)}>Cancel</Button>
                <Button className="min-h-11" onClick={handleCreateTicket} disabled={createMutation.isPending} data-testid="button-submit-ticket">
                  {createMutation.isPending ? "Sending…" : "Send request"}
                </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <Card data-testid="card-tickets-list">
        <CardContent className="p-0">
          {!tickets?.length ? <p className="p-4 text-sm text-muted-foreground" data-testid="text-no-tickets">You have no support requests. Use New request if you need help.</p> : (
            <ul className="divide-y">{tickets.map((ticket) => (
              <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm" data-testid={`row-ticket-${ticket.id}`}>
                <span className="min-w-0"><span className="block break-words font-medium" data-testid={`text-ticket-subject-${ticket.id}`}>{ticket.subject}</span>
                  <span className="text-muted-foreground" data-testid={`text-ticket-date-${ticket.id}`}>Sent {formatDate(ticket.createdAt)}</span></span>
                <span className="flex items-center gap-3"><Badge variant="secondary" data-testid={`badge-ticket-status-${ticket.id}`}>{TICKET_STATUS[ticket.status ?? "New Ticket"] ?? "Open"}</Badge><PortalConversation ticketId={ticket.id} merchant/></span>
              </li>))}</ul>
          )}
        </CardContent>
      </Card>
      <HelpCenter context="merchant" />
    </div>
  );
}
