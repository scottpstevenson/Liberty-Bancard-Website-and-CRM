import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatBusinessDate, formatBusinessDateTime } from "@shared/crm-format";
import type { Ticket as TicketType } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { useStaffNames } from "@/hooks/use-staff-names";
import { useToast } from "@/hooks/use-toast";
import { invalidateWorkFacts, useWorkCommands } from "@/hooks/use-work-commands";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { Chip, EmptyPanel, Panel, sectionButton, words } from "./shared";

const closed = (ticket: TicketType) => /^(closed|resolved)$/i.test(ticket.status ?? "");

export function TicketsTab({ tickets, contactId }: { tickets: TicketType[]; contactId?: number }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [escalatingId, setEscalatingId] = useState<number | null>(null);
  const commands = useWorkCommands("ticket"), nameOf = useStaffNames();

  // #401 — Escalate ticket to admin (set priority = "Urgent")
  const escalateMutation = useMutation({
    mutationFn: async (ticketId: number) => {
      const ticket = tickets.find(t => t.id === ticketId);
      if (!ticket) throw new Error("This ticket is no longer on the page. Reload and try again.");
      await apiRequest("PUT", `/api/tickets/${ticketId}`, commands.edit(ticket, { priority: "Urgent" }));
    },
    onSuccess: () => {
      toast({ title: "Ticket marked urgent" });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "tickets"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tickets"] });
      invalidateWorkFacts();
      setEscalatingId(null);
    },
    onError: (error: Error) => {
      toast({ title: "Ticket not changed", description: humanErrorMessage(error), variant: "destructive" });
      setEscalatingId(null);
    },
  });

  if (tickets.length === 0) return <EmptyPanel title="No support tickets">To open one, choose Create ticket under More actions at the top of the page.</EmptyPanel>;

  const row = (ticket: TicketType) => {
    const urgent = ticket.priority?.toLowerCase() === "urgent", deadline = ticket.slaDeadline && !closed(ticket) ? new Date(ticket.slaDeadline) : null;
    return (
      <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-3 text-sm" data-testid={`card-ticket-${ticket.id}`}>
        <div className="min-w-0 flex-1 basis-60 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link href={`/dashboard/tickets?id=${ticket.id}`} className="-my-3 inline-block break-words py-3 font-medium underline-offset-4 hover:underline" data-testid={`text-ticket-subject-${ticket.id}`}>{ticket.subject}</Link>
            <Chip tone={closed(ticket) ? "good" : "plain"} testId={`badge-ticket-status-${ticket.id}`}>{words(ticket.status) ?? "Status not recorded"}</Chip>
            {ticket.priority && <Chip tone={urgent ? "bad" : ticket.priority.toLowerCase() === "high" ? "warn" : "plain"} testId={`badge-ticket-priority-${ticket.id}`}>{words(ticket.priority)} priority</Chip>}
          </div>
          {ticket.description && <p className="line-clamp-2 max-w-[70ch] break-words">{ticket.description}</p>}
          <p className="text-muted-foreground">
            {ticket.category && <><span data-testid={`badge-ticket-category-${ticket.id}`}>{words(ticket.category)}</span>, </>}opened {formatBusinessDate(ticket.createdAt)}, {nameOf(ticket.assignedTo)}
          </p>
          {deadline && <p className={deadline.getTime() < Date.now() ? "font-medium text-destructive" : "text-muted-foreground"}>{deadline.getTime() < Date.now() ? "Overdue since" : "Due"} {formatBusinessDateTime(deadline)}</p>}
        </div>
        {!urgent && !closed(ticket) && <Button variant="outline" size="sm" className={sectionButton} disabled={escalatingId === ticket.id || escalateMutation.isPending} aria-label={`Mark urgent: ${ticket.subject}`}
          onClick={() => { setEscalatingId(ticket.id); escalateMutation.mutate(ticket.id); }} data-testid={`button-escalate-ticket-${ticket.id}`}>{escalatingId === ticket.id ? "Saving…" : "Mark urgent"}</Button>}
      </li>
    );
  };
  const open = tickets.filter(ticket => !closed(ticket)), done = tickets.filter(closed);
  return (
    <div className="space-y-4">
      <Panel title="Open tickets">{open.length ? <ul className="divide-y">{open.map(row)}</ul> : <p className="text-sm text-muted-foreground">Every ticket for this contact is closed.</p>}</Panel>
      {done.length > 0 && <Panel title="Closed tickets"><ul className="divide-y">{done.map(row)}</ul></Panel>}
    </div>
  );
}
