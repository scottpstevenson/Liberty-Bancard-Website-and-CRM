import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Loader2, Lock, MessageSquareText, Plus, Send, SlidersHorizontal, Sparkles } from "lucide-react";
import { formatAge, formatBusinessDate, formatBusinessDateTime, formatDurationMinutes, plural } from "@shared/crm-format";
import { serviceQueueFilterHref, type ServiceQueueFilterKey } from "@shared/service-queue-state";
import { SUPPORT_STAGES, TICKET_CATEGORIES, type Ticket, type TicketComment } from "@shared/schema";
import { useAuth } from "@/hooks/use-auth";
import { useAuthorizedSelectedRecord } from "@/hooks/use-authorized-selected-record";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { useOperationsScopeReset } from "@/hooks/use-operations-request";
import { useTicketCreateCommand } from "@/hooks/use-rfi-command";
import { useSavedViewLayout } from "@/hooks/use-saved-view-layout";
import { useTicketDraft } from "@/hooks/use-ticket-draft";
import { useToast } from "@/hooks/use-toast";
import { useUrlParam } from "@/hooks/use-url-param";
import { invalidateWorkFacts, useWorkCommands } from "@/hooks/use-work-commands";
import { buildTicketCohortHref, ticketCohortState } from "@/lib/crm-destination-state";
import { exportToCSV } from "@/lib/export-csv";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { ticketCohortLabel } from "@/lib/ticket-cohort";
import { canClaimUnassignedWork, claimConflictMessage, isUnassignedWork, UNASSIGNED_POLICY_NOTE, workOwner } from "@/lib/unassigned-work";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataState } from "@/components/ui/data-state";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import DashboardErrorState from "@/components/DashboardErrorState";
import SavedFilterBar from "@/components/SavedFilterBar";
import { CrmActionMenu, CrmDetailDrawer, PageHeader } from "@/components/crm/CrmPresentation";
import { directorySelectClass } from "@/components/crm/DirectoryTableTools";
import { LaunchDialog } from "@/components/crm/LaunchDialog";
import { MerchantMilestoneEditor } from "@/components/crm/MerchantMilestoneEditor";
import { PortalConversation } from "@/components/crm/PortalConversation";
import { RecordChangeActions } from "@/components/crm/RecordChangeActions";
import { ServiceBulkReview } from "@/components/crm/ServiceBulkReview";
import { managesService, NextActionDialog } from "@/components/crm/ServiceTicketActions";
import { StaffPicker } from "@/components/crm/StaffPicker";
import { StaffTable } from "@/components/crm/StaffTable";
import { WorkTrashAction } from "@/components/crm/WorkTrashPanel";
import { TaskPicker } from "@/components/work/TaskPicker";
import { FilterButtons } from "@/components/crm/FilterButtons";

/** A ticket as the queue returns it: the record plus the names a person needs to read it. */
type QueueTicket = Ticket & {
  ownerName?: string | null; companyName?: string | null; companyId?: number | null; contactName?: string | null; commentCount?: number | null;
  lastReplyAt?: string | null; nextAction?: string | null; actionVersion?: number | null; waitingOnMerchant?: boolean | null;
};

function getPriorityVariant(priority: string | null): "destructive" | "secondary" {
  return priority === "Urgent" ? "destructive" : "secondary";
}

function getStatusClasses(status: string | null): string {
  switch (status) {
    case "In Progress": return "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200";
    case "Waiting on Merchant": return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200";
    case "Resolved": return "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200";
    case "Closed": return "bg-muted text-muted-foreground";
    default: return "";
  }
}

/** Older records hold codes such as "in_progress". Show words. */
const inWords = (value: string | null | undefined, empty: string) => { const words = value?.replaceAll("_", " ").trim(); return words ? words[0].toUpperCase() + words.slice(1) : empty; };
const isClosed = (ticket: Pick<Ticket, "status">) => ["resolved", "closed"].includes((ticket.status ?? "").toLowerCase());
const isPastDeadline = (ticket: Ticket) => !!ticket.slaDeadline && !isClosed(ticket) && Date.now() > new Date(ticket.slaDeadline).getTime();

/** The deadline in words first, then the date. Past deadlines say so; colour is never the only signal. */
function TicketDeadline({ ticket }: { ticket: Ticket }) {
  if (!ticket.slaDeadline) return <span className="text-muted-foreground">No deadline</span>;
  const deadline = new Date(ticket.slaDeadline), date = formatBusinessDateTime(deadline);
  if (isClosed(ticket)) return <span className="whitespace-nowrap text-muted-foreground">{formatBusinessDate(deadline)}</span>;
  return <span className="block">
    {isPastDeadline(ticket)
      ? <strong className="block whitespace-nowrap font-semibold text-destructive" data-testid={`text-past-deadline-${ticket.id}`}>Past deadline by {formatAge(deadline).toLowerCase()}</strong>
      : <span className="block whitespace-nowrap" data-testid={`text-time-left-${ticket.id}`}>{formatDurationMinutes((deadline.getTime() - Date.now()) / 60_000)} left</span>}
    <span className="block whitespace-nowrap text-xs text-muted-foreground">{date}</span>
  </span>;
}

const QUICK_REPLIES = [
  {
    label: "Acknowledge & Investigating",
    category: "general",
    text: "Thanks for the additional details — that's really helpful. I'm looking into this now and will have an update for you shortly. If anything else comes to mind in the meantime, feel free to add it here.",
  },
  {
    label: "Request More Info",
    category: "general",
    text: "I want to make sure we get this right for you. Could you share a bit more detail? Specifically:\n\n- [What additional info is needed]\n\nOnce I have that, I can move this forward quickly. No rush — just reply here when you get a chance.",
  },
  {
    label: "Terminal Troubleshooting",
    category: "Terminal",
    text: "Let's try a quick fix first — these usually do the trick:\n\n1. Hold the power button for 10 seconds to do a full restart\n2. Make sure the charging cable is firmly connected\n3. Check that your Wi-Fi is working (try loading a webpage on your phone)\n\nIf it's still not cooperating after that, let me know and we'll look at getting you a replacement. We don't want you losing sales over a terminal issue.",
  },
  {
    label: "Deposit Timing Explanation",
    category: "Funding/Deposits",
    text: "I checked your account and here's what I'm seeing on the deposit side:\n\n- Your batch typically settles within [X] business days\n- The most recent batch was processed on [date]\n\nIf a specific deposit seems delayed or missing, send me the date and approximate amount and I'll trace it through the system. Sometimes it's just a bank processing delay, but I want to make sure everything's accounted for.",
  },
  {
    label: "Chargeback Next Steps",
    category: "Chargeback/Dispute",
    text: "I've pulled up the dispute details. Here's what we need to respond with before the deadline:\n\n1. A signed copy of the receipt or invoice\n2. Proof of delivery or service completion (tracking number, signed work order, etc.)\n3. Any communication with the cardholder (emails, texts, etc.)\n\nI know gathering docs is a pain, but the stronger our response the better our chances of winning this. Forward what you have to support@libertybancard.com and I'll put the response package together for you.",
  },
  {
    label: "PCI Compliance Guidance",
    category: "PCI",
    text: "I took a look at your PCI compliance status. Here's where things stand:\n\n- Your annual SAQ (Self-Assessment Questionnaire) is [due/overdue/current]\n- [Any specific compliance items]\n\nIf you need to complete or renew your SAQ, I can send you the direct link — it usually takes about 15-20 minutes. Staying current on this avoids the monthly non-compliance fee and keeps your account in good standing.\n\nLet me know if you'd like me to walk you through it.",
  },
  {
    label: "Escalation Notice",
    category: "general",
    text: "I want to make sure this gets the attention it deserves, so I've brought in our senior team to take a closer look. They'll be reviewing everything we've discussed and will reach out directly.\n\nYou should hear from them within the next few hours. In the meantime, if anything urgent comes up, our direct line is 954-266-8214.",
  },
  {
    label: "Follow-Up Check-In",
    category: "general",
    text: "Just checking in — wanted to make sure everything's been working smoothly since we last spoke. If the issue came back or if there's anything else on your mind, I'm here.\n\nOtherwise, I'll go ahead and close this out in a day or two. No action needed on your end if all is well.",
  },
];

function TicketConversation({ ticket, draftToInsert, onDraftInserted }: {
  ticket: Ticket;
  draftToInsert?: { text: string; nonce: number } | null;
  onDraftInserted?: () => void;
}) {
  const { toast } = useToast();
  const { replyContent, setReplyContent, discard, clearAfterSend } = useTicketDraft(ticket.id, draftToInsert, onDraftInserted);
  const [isInternal, setIsInternal] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => { if (draftToInsert?.text) setIsInternal(false); }, [draftToInsert?.nonce]);

  const comments = useQuery<TicketComment[]>({
    queryKey: ["/api/tickets", ticket.id, "comments"],
    queryFn: async () => {
      const res = await fetch(`/api/tickets/${ticket.id}/comments`, { credentials: "include" });
      if (!res.ok) throw new Error("The replies could not be loaded.");
      return res.json();
    },
  });
  const addReply = useMutation({
    mutationFn: async (data: { content: string; isInternal: boolean }) => (await apiRequest("POST", `/api/tickets/${ticket.id}/comments`, data)).json(),
    onMutate: () => setProblem(""),
    onSuccess: (_saved, sent) => {
      queryClient.invalidateQueries({ queryKey: ["/api/tickets"] });
      clearAfterSend();
      toast({ title: sent.isInternal ? "Note saved" : "Reply saved" });
    },
    onError: error => setProblem(requestProblem(error, "This was not saved. Your text is still here; try again.")),
  });
  const rows = comments.data ?? [], templates = QUICK_REPLIES.filter(reply => reply.category === "general" || reply.category === ticket.category);

  return (
    <section className="space-y-3" aria-labelledby="ticket-conversation-heading" data-testid="ticket-conversation">
      <h3 id="ticket-conversation-heading" className="text-sm font-semibold">Replies and notes{comments.data && <span className="font-normal text-muted-foreground" data-testid="badge-comment-count"> ({rows.length})</span>}</h3>
      <div className="space-y-3" data-testid="conversation-thread">
        {comments.isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading replies…</p>
          : comments.isError ? <p role="alert" className="text-sm">The replies could not be loaded. <Button type="button" variant="outline" size="sm" onClick={() => void comments.refetch()}>Try again</Button></p>
          : !rows.length ? <p className="text-sm text-muted-foreground" data-testid="text-no-comments">No replies yet.</p>
          : <ol className="divide-y rounded-md border">{rows.map(comment => (
            <li key={comment.id} className="space-y-1 p-3" data-testid={`comment-${comment.id}`}>
              <p className="flex flex-wrap items-center gap-x-2 text-sm">
                <strong className="font-medium" data-testid={`text-comment-author-${comment.id}`}>{comment.authorName || "Name not recorded"}</strong>
                <span className="text-xs text-muted-foreground" data-testid={`text-comment-time-${comment.id}`}>{formatBusinessDateTime(comment.createdAt)}</span>
                {comment.isInternal && <span className="inline-flex items-center gap-1 text-xs font-medium" data-testid={`badge-internal-${comment.id}`}><Lock className="h-3 w-3" aria-hidden="true" />Internal note</span>}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm" data-testid={`text-comment-content-${comment.id}`}>{comment.content}</p>
            </li>))}</ol>}
      </div>

      <div className="space-y-3" data-testid="reply-form">
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">What are you adding?</legend>
          {([["Reply", false], ["Internal note", true]] as const).map(([text, internal]) => (
            <label key={text} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm ${isInternal === internal ? "border-primary bg-primary/10 font-medium" : ""}`}>
              <input type="radio" name={`reply-kind-${ticket.id}`} checked={isInternal === internal} onChange={() => setIsInternal(internal)} data-testid={internal ? "radio-internal-note" : "radio-reply"} />{text}
            </label>))}
        </fieldset>
        {!isInternal && <label className="block space-y-1.5 text-sm"><span>Start from a saved reply</span>
          <select className={directorySelectClass + " block w-full"} value="" onChange={event => { const chosen = templates[Number(event.target.value)]; if (chosen) setReplyContent(chosen.text); }} disabled={addReply.isPending} data-testid="select-quick-reply">
            <option value="">Choose a saved reply</option>
            {templates.map((reply, index) => <option key={reply.label} value={index}>{reply.label}</option>)}
          </select>
        </label>}
        <Textarea value={replyContent} onChange={event => setReplyContent(event.target.value)} rows={5} disabled={addReply.isPending}
          aria-label={isInternal ? "Internal ticket note" : "Ticket reply"} placeholder={isInternal ? "Write a note for staff" : "Write a reply"} data-testid="input-reply-content" />
        <p className="text-xs text-muted-foreground">
          {isInternal ? "Only staff can read this." : ticket.producer === "merchant_portal" ? "Saved on this ticket for staff. To answer the merchant in their portal, use Support conversation in the Actions menu." : "Saved on this ticket. Liberty does not email it to the merchant."}
          {replyContent.trim() && <span data-testid="text-draft-saved-indicator"> Your draft is kept on this device.</span>}
        </p>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {replyContent.trim() && <Button type="button" variant="ghost" className="min-h-11" onClick={discard} disabled={addReply.isPending} data-testid="button-discard-draft">Discard draft</Button>}
          <Button type="button" className="min-h-11 gap-2" disabled={!replyContent.trim() || addReply.isPending} onClick={() => addReply.mutate({ content: replyContent.trim(), isInternal })} data-testid="button-submit-reply">
            {addReply.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}{addReply.isPending ? "Saving…" : isInternal ? "Save note" : "Save reply"}
          </Button>
        </div>
      </div>
    </section>
  );
}

const emptyTicket = { contactId: "", subject: "", description: "", category: "Other", priority: "Normal" };
const serviceViews = [["all", "All"], ["breached", "Overdue"], ["due_today", "Due today"], ["unassigned", "Unassigned"], ["urgent", "Urgent"], ["waiting", "Waiting on merchant"]] as const;
type ServiceView = typeof serviceViews[number][0];
type TicketAction = { kind: "next" | "conversation" | "milestone" | "trash"; ticket: QueueTicket; nonce: number };
type Suggestion = { category: string; priority: string; suggestedResponse: string; tags?: string[]; estimatedResolutionHours?: number };

/** Columns a saved view may choose. Selection, ticket and actions always stay. */
const ticketColumns: Record<string, { label: string; width: number; cell: (ticket: QueueTicket) => React.ReactNode }> = {
  status: { label: "Status", width: 140, cell: ticket => <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${getStatusClasses(ticket.status)}`} data-testid={`badge-status-${ticket.id}`}>{inWords(ticket.status, "New Ticket")}</span> },
  priority: { label: "Priority", width: 96, cell: ticket => <Badge variant={getPriorityVariant(ticket.priority)} data-testid={`badge-priority-${ticket.id}`}>{inWords(ticket.priority, "Normal")}</Badge> },
  category: { label: "Category", width: 150, cell: ticket => inWords(ticket.category, "Not recorded") },
  dueDate: { label: "Deadline", width: 190, cell: ticket => <TicketDeadline ticket={ticket} /> },
  owner: { label: "Assigned to", width: 160, cell: ticket => <span className={isUnassignedWork(ticket) ? "font-medium" : undefined} data-testid={`text-ticket-assignee-${ticket.id}`}>{isUnassignedWork(ticket) ? "Unassigned" : ticket.ownerName || "Former owner"}</span> },
  comments: { label: "Replies", width: 90, cell: ticket => String(ticket.commentCount ?? 0) },
  createdAt: { label: "Created", width: 124, cell: ticket => <span className="whitespace-nowrap">{formatBusinessDate(ticket.createdAt)}</span> },
};
const defaultTicketColumns = ["status", "priority", "dueDate", "owner", "createdAt"];
const aboutTicket = (ticket: QueueTicket) => [`#${ticket.id}`, ticket.companyName || ticket.contactName, inWords(ticket.category, ""), ticket.commentCount ? plural(ticket.commentCount, "reply", "replies") : null, ticket.nextAction ? `Next: ${ticket.nextAction}` : null].filter(Boolean).join(" · ");

export default function Tickets({ embedded = false }: { embedded?: boolean } = {}) {
  const pageTitle = embedded ? "Tickets" : "Support tickets";
  const { toast } = useToast();
  const { user } = useAuth();
  const mobile = useIsMobile(), cards = useIsMobile(1100);
  const manages = managesService(user?.role), canClaim = canClaimUnassignedWork(user?.role);
  const [createOpen, setCreateOpen] = useState(false), [createProblem, setCreateProblem] = useState("");
  const [newTicket, setNewTicket] = useState(emptyTicket);
  const [selectedTicket, setSelectedTicket] = useState<QueueTicket | null>(null), [detailOpen, setDetailOpen] = useState(false);
  const [editStatus, setEditStatus] = useState(""), [editAssignedTo, setEditAssignedTo] = useState(""), [editProblem, setEditProblem] = useState("");
  const [action, setAction] = useState<TicketAction | null>(null);
  useOperationsScopeReset(() => { setAction(null); setDetailOpen(false); setSelectedTicket(null); });
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [draftToInsert, setDraftToInsert] = useState<{ text: string; nonce: number } | null>(null);

  // Filters live in the address, so reload, Back and a shared link show the same list.
  function setServiceParam(key: ServiceQueueFilterKey, value: string) {
    const target = serviceQueueFilterHref(window.location.href, key, value);
    if (target !== window.location.pathname + window.location.search + window.location.hash) window.history.pushState(window.history.state, "", target);
    window.dispatchEvent(new Event("liberty:urlparamchange"));
  }
  const [statusFilter] = useUrlParam("service_status", "", v => v.length <= 100 ? v : undefined);
  const [searchTerm] = useUrlParam("service_q", "", v => v.length <= 250 ? v : undefined);
  const [ownerView] = useUrlParam("service_owner", "any", v => ["any", "mine", "unassigned"].includes(v) ? v : undefined);
  const [serviceView] = useUrlParam("service_view", "all", v => serviceViews.some(([key]) => key === v) ? v : undefined);
  // Other pages link to unassigned tickets through the owner filter; both open the same button here.
  const quickView = serviceView !== "all" ? serviceView : ownerView === "unassigned" ? "unassigned" : "all";
  function setQuickView(value: string) {
    const url = new URL(window.location.origin + serviceQueueFilterHref(window.location.href, "service_view", value));
    const target = ownerView === "unassigned" || value === "unassigned" ? serviceQueueFilterHref(url.href, "service_owner", "any") : url.pathname + url.search + url.hash;
    if (target !== window.location.pathname + window.location.search + window.location.hash) window.history.pushState(window.history.state, "", target);
    window.dispatchEvent(new Event("liberty:urlparamchange"));
  }
  const assignedToMe = ownerView === "mine", unassignedOnly = ownerView === "unassigned";
  // The group a Reports figure opened (`ticketState`, `ticketSla`): same rule as the figure, read from the address.
  const search = useSearch();
  const [, navigate] = useLocation();
  const cohort = ticketCohortState(search);
  const cohortActive = cohort.state !== "all" || cohort.sla !== "all";
  const filtered = cohortActive || !!statusFilter || !!searchTerm || ownerView !== "any" || serviceView !== "all";

  const [selectedTicketIds, setSelectedTicketIds] = useState<Set<number>>(new Set());
  const toggleTicketSelect = (id: number) => setSelectedTicketIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const layout = useSavedViewLayout("ticket");
  const [pageParam, setPageParam] = useUrlParam("service_page", 1, v => /^[1-9]\d{0,4}$/.test(v) ? Number(v) : undefined);
  const filters = new URLSearchParams({state:cohort.state,sla:cohort.sla,view:serviceView,owner:ownerView,q:searchTerm,status:statusFilter,sorts:JSON.stringify(layout.sorts)});
  const filterKey = JSON.stringify([user?.id, filters.toString()]);
  const effectivePage = pageParam;
  filters.set('page',String(effectivePage));
  useEffect(() => { setSelectedTicketIds(new Set()); }, [filterKey, effectivePage]);
  const { data: ticketsResult, isLoading, isError, refetch } = useCrmQuery<{ data: QueueTicket[]; total: number; next: number | null; views?: Record<ServiceView, number> }>({
    queryKey: ["/api/tickets", filters.toString()],
    queryFn: async ({ signal }) => {
      const res = await fetch('/api/operations/tickets/queue?' + filters, { credentials: "include", signal });
      if (!res.ok) throw new Error("The ticket list could not be loaded.");
      return res.json();
    },
  });
  const tickets = ticketsResult?.data ?? [];
  // Names, next action and versions for the open ticket, under the same visibility rule as the list.
  const factsQuery = useCrmQuery<{ data: QueueTicket[] }>({
    queryKey: ["/api/tickets", "facts", selectedTicket?.id ?? 0], enabled: detailOpen && !!selectedTicket,
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/operations/tickets/queue?id=${selectedTicket!.id}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("The ticket details could not be loaded.");
      return res.json();
    },
  });
  const detail = selectedTicket ? factsQuery.data?.data.find(row => row.id === selectedTicket.id) ?? selectedTicket : null;

  const workCommands = useWorkCommands("ticket", selectedTicketIds, tickets);
  const ticketCreation = useTicketCreateCommand();
  const unconfirmed = ticketCreation.uncertain.includes("create");
  useEffect(() => { setCreateOpen(false); setNewTicket(emptyTicket); setCreateProblem(""); }, [ticketCreation.context]);
  function acceptTicketCreation(result: any) {
    void invalidateWorkFacts();
    setCreateOpen(false); setNewTicket(emptyTicket); setCreateProblem("");
    toast({ title: result.command.reused ? "This ticket already exists" : "Ticket created", description: result.command.reused ? "The open ticket with the same subject was kept." : undefined });
  }
  const createTicket = useMutation({
    mutationFn: (data: Record<string, unknown>) => ticketCreation.execute(data),
    onMutate: () => setCreateProblem(""),
    onSuccess: acceptTicketCreation,
    onError: error => setCreateProblem(requestProblem(error, "We could not confirm that the ticket was saved. Close this window and choose Check again.")),
  });
  const submitTicket = () => createTicket.mutate({
    subject: newTicket.subject.trim(), description: newTicket.description.trim(), category: newTicket.category, priority: newTicket.priority,
    ...(newTicket.contactId ? { contactId: Number(newTicket.contactId) } : {}),
  });

  const updateTicket = useMutation({
    mutationFn: async ({ id, ...data }: { id: number } & Record<string, unknown>) => (await apiRequest("PUT", `/api/tickets/${id}`, data)).json(),
    onMutate: () => setEditProblem(""),
    onSuccess: saved => {
      setSelectedTicket(saved); setEditStatus(saved.status ?? "New Ticket"); setEditAssignedTo(workOwner(saved) ?? "");
      void invalidateWorkFacts();
      queryClient.invalidateQueries({ queryKey: ["/api/tickets"] });
      toast({ title: "Ticket saved" });
    },
    onError: error => setEditProblem(requestProblem(error, "The ticket was not saved. Try again.")),
  });
  // One ticket at a time, through the same versioned edit as the ticket itself.
  const claimTicket = useMutation({
    mutationFn: async (ticket: Ticket) => {
      if (!user?.email) throw new Error("Your account email is unavailable. Reload and try again.");
      return (await apiRequest("PUT", `/api/tickets/${ticket.id}`, workCommands.edit(ticket, { assignedTo: user.email }))).json();
    },
    onSettled: () => { void invalidateWorkFacts(); queryClient.invalidateQueries({ queryKey: ["/api/tickets"] }); },
    onSuccess: (_saved, ticket) => toast({ title: "Ticket assigned to you", description: ticket.subject }),
    onError: (error: Error, ticket) => toast({ title: `Ticket #${ticket.id} was not assigned`, description: requestProblem(error, claimConflictMessage(null)), variant: "destructive" }),
  });
  const classify = useMutation({
    mutationFn: async (ticketId: number) => (await apiRequest("POST", "/api/ai/classify-ticket", { ticketId })).json(),
    onSuccess: data => {
      if (data?.error) { toast({ title: "No suggestion available", description: "The assistant is not available right now. You can still work on this ticket.", variant: "destructive" }); return; }
      setSuggestion(data);
    },
    onError: error => toast({ title: "No suggestion available", description: requestProblem(error, "The assistant is not available right now. You can still work on this ticket."), variant: "destructive" }),
  });

  const changes: Record<string, unknown> = {};
  if (selectedTicket) {
    if (editStatus !== (selectedTicket.status ?? "New Ticket")) changes.status = editStatus;
    if (editAssignedTo.trim().toLowerCase() !== (workOwner(selectedTicket) ?? "").toLowerCase()) changes.assignedTo = editAssignedTo || null;
  }
  const dirty = Object.keys(changes).length > 0;
  const saveTicket = () => { if (selectedTicket && dirty) updateTicket.mutate({ id: selectedTicket.id, ...workCommands.edit(selectedTicket, changes) }); };

  const openTicketDetail = (ticket: QueueTicket) => {
    setSelectedTicket(ticket); setEditStatus(ticket.status || "New Ticket"); setEditAssignedTo(workOwner(ticket) || "");
    setEditProblem(""); setSuggestion(null); setDraftToInsert(null); setDetailOpen(true);
  };
  const selectedRecord = useAuthorizedSelectedRecord<QueueTicket>("/api/tickets", search);
  const openedFromLink = useRef<number | null>(null);
  useEffect(() => {
    if (selectedRecord.id === null) { openedFromLink.current = null; return; }
    if (selectedRecord.data && openedFromLink.current !== selectedRecord.id) { openedFromLink.current = selectedRecord.id; openTicketDetail(selectedRecord.data); }
  }, [selectedRecord.id, selectedRecord.data]);
  useEffect(() => { if (selectedRecord.isError || selectedRecord.invalid) { setDetailOpen(false); setSelectedTicket(null); } }, [selectedRecord.isError, selectedRecord.invalid]);
  const closeDetail = () => {
    setDetailOpen(false);
    const url = new URL(window.location.href);
    if (url.searchParams.has("id")) { url.searchParams.delete("id"); navigate(url.pathname + url.search + url.hash, { replace: true }); }
  };

  const run = (kind: TicketAction["kind"], ticket: QueueTicket) => { closeDetail(); setAction({ kind, ticket, nonce: Date.now() }); };
  /** Everything that can be done to one ticket, shared by its row and its open panel. */
  const actionsFor = (ticket: QueueTicket, inPanel = false) => {
    const blocked = inPanel && dirty, reason = blocked ? "Save or cancel your changes first." : undefined;
    return [
      ...(inPanel ? [] : [{ label: "Open ticket", allowed: true, onSelect: () => openTicketDetail(ticket) }]),
      ...(!inPanel && canClaim && isUnassignedWork(ticket) && !isClosed(ticket) ? [{ label: "Assign to me", allowed: true, pending: claimTicket.isPending, onSelect: () => claimTicket.mutate(ticket) }] : []),
      ...(manages ? [{ label: "Next action", allowed: !blocked, reason, onSelect: () => run("next", ticket) }] : []),
      ...(ticket.producer === "merchant_portal" ? [{ label: "Support conversation", allowed: !blocked, reason, onSelect: () => run("conversation", ticket) }] : []),
      ...(manages && ticket.contactId ? [{ label: "Merchant milestone", allowed: !blocked, reason, onSelect: () => run("milestone", ticket) }] : []),
      { label: "Delete to Trash", allowed: !blocked, reason, destructive: true, onSelect: () => run("trash", ticket) },
    ];
  };

  const columns = (layout.columns.length ? layout.columns : defaultTicketColumns).filter(key => ticketColumns[key]);
  const tableWidth = 52 + 220 + 104 + columns.reduce((sum, key) => sum + ticketColumns[key].width, 0);
  const sorted = (key: string) => layout.sorts[0]?.field === key ? (layout.sorts[0].direction === "asc" ? "ascending" as const : "descending" as const) : undefined;
  const exportPage = () => exportToCSV(tickets.map(ticket => ({
    subject: ticket.subject, status: ticket.status || "", priority: ticket.priority || "", category: ticket.category || "",
    assignedTo: isUnassignedWork(ticket) ? "Unassigned" : ticket.ownerName || "Former owner", deadline: ticket.slaDeadline ? formatBusinessDateTime(ticket.slaDeadline) : "", createdAt: ticket.createdAt ? formatBusinessDate(ticket.createdAt) : "",
  })), "tickets", [
    { key: "subject", label: "Subject" }, { key: "status", label: "Status" }, { key: "priority", label: "Priority" }, { key: "category", label: "Category" },
    { key: "assignedTo", label: "Assigned to" }, { key: "deadline", label: "Deadline" }, { key: "createdAt", label: "Created" },
  ]);

  const exportButton = <Button variant="outline" className="min-h-11 gap-2" disabled={!tickets.length} onClick={exportPage} data-testid="button-export-tickets"><Download className="h-4 w-4" aria-hidden="true" />Export page</Button>;
  const statusControl = <select aria-label="Ticket status filter" className={directorySelectClass} value={statusFilter} onChange={e => setServiceParam("service_status", e.target.value)} data-testid="select-ticket-status-filter">
    <option value="">All statuses</option>
    {statusFilter && !(SUPPORT_STAGES as readonly string[]).includes(statusFilter) && <option value={statusFilter}>{inWords(statusFilter, "")}</option>}
    {SUPPORT_STAGES.map(status => <option key={status} value={status}>{status}</option>)}
  </select>;
  const mineControl = <Button type="button" variant={assignedToMe ? "default" : "outline"} aria-pressed={assignedToMe} className="min-h-11" onClick={() => setServiceParam("service_owner", assignedToMe ? "any" : "mine")} data-testid="chip-assigned-to-me-tickets">Assigned to me</Button>;
  const quickOptions = serviceViews.map(([value, label]) => ({ value, label, count: ticketsResult?.views?.[value], testId: `button-ticket-view-${value}` }));
  const lessUsed = (value: string) => value === "urgent" || value === "waiting";
  const hiddenFilters = mobile ? Number(!!statusFilter) + Number(assignedToMe) + Number(lessUsed(quickView)) : 0;
  const selectControl = (ticket: QueueTicket) => <Checkbox checked={selectedTicketIds.has(ticket.id)} onCheckedChange={() => toggleTicketSelect(ticket.id)} aria-label={`Select ticket #${ticket.id}`} data-testid={`checkbox-ticket-${ticket.id}`} />;
  const openControl = (ticket: QueueTicket) => <button type="button" className="block max-w-full text-left font-medium hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 max-md:min-h-11 max-md:break-words md:!min-h-0 md:truncate" title={ticket.subject} aria-label={`Open support ticket #${ticket.id}: ${ticket.subject}`} data-testid={`button-open-ticket-${ticket.id}`} onClick={e => { e.stopPropagation(); openTicketDetail(ticket); }}>{ticket.subject}</button>;

  if (isError) return <DashboardErrorState title="Failed to load tickets" message="The ticket list is unavailable right now. Nothing was changed." onRetry={() => void refetch()} />;

  return (
    <div className="space-y-4" data-testid="tickets-page">
      {unconfirmed && <div role="alert" data-testid="ticket-create-unconfirmed" className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm">
        <p className="min-w-0 flex-1">We could not confirm that your last ticket was saved. Checking again will not create a second one.</p>
        <Button data-testid="button-retry-ticket-create" onClick={() => void ticketCreation.retry("create").then(acceptTicketCreation).catch(error => toast({ title: "Still not confirmed", description: requestProblem(error, "Check your connection, then try again."), variant: "destructive" }))}>Check again</Button>
      </div>}
      {(selectedRecord.isError || selectedRecord.invalid) && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm">
        <p className="min-w-0 flex-1">That ticket is not available. It may be in Trash, or you may not have access to it.</p>
        {!selectedRecord.invalid && <Button variant="outline" onClick={() => void selectedRecord.refetch()}>Try again</Button>}
      </div>}
      {/* Inside Support the page title and the selected tab already say this. */}
      <div className={embedded ? "sr-only" : undefined}><PageHeader title={pageTitle} testId="text-tickets-title" /></div>
      <FilterButtons label="Show tickets" value={quickView} onChange={setQuickView} options={mobile ? quickOptions.filter(option => !lessUsed(option.value)) : quickOptions} testId="ticket-quick-views" />
      {quickView === "unassigned" && <p className="text-sm text-muted-foreground" data-testid="text-unassigned-policy-ticket">{UNASSIGNED_POLICY_NOTE}{canClaim ? "" : " Ask a manager to assign it."}</p>}

      <div className="flex flex-wrap items-center gap-2" aria-label="Ticket filters" role="group">
        <Input type="search" className="min-h-11 w-full text-base sm:w-52 sm:text-sm" placeholder="Search tickets" value={searchTerm} maxLength={250} onChange={e => setServiceParam("service_q", e.target.value)} aria-label="Search support tickets" data-testid="input-ticket-search" />
        {!mobile && statusControl}{!mobile && mineControl}
        <details className="relative" onKeyDown={e => { if (e.key === "Escape") { e.currentTarget.open = false; (e.currentTarget.firstElementChild as HTMLElement).focus(); } }}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border px-3 text-sm font-medium [&::-webkit-details-marker]:hidden"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filters{hiddenFilters > 0 && ` (${hiddenFilters})`}</summary>
          <div className="absolute right-0 z-20 mt-1 w-[min(22rem,calc(100vw-1.5rem))] space-y-4 rounded-md border bg-popover p-4 text-sm text-popover-foreground shadow-md">
            {mobile && <div className="grid gap-2"><FilterButtons label="Show tickets that are" value={quickView} onChange={setQuickView} options={quickOptions.filter(option => lessUsed(option.value))} />{statusControl}{mineControl}</div>}
            <div className="space-y-2"><p className="font-medium">Saved views</p><p className="text-xs text-muted-foreground">Keep the current filters, columns and order under a name.</p>
            <SavedFilterBar
              entityType="ticket"
              currentFilters={{ searchTerm, statusFilter, assignedToMe, unassignedOnly, state: cohort.state, sla: cohort.sla }}
              onApplyFilter={saved => {
                setSelectedTicketIds(new Set());
                const target = new URL(buildTicketCohortHref({ state: saved.state === "open" || saved.state === "resolved" ? saved.state : "all", sla: saved.sla === "breached" ? "breached" : "all" }), window.location.origin);
                target.searchParams.set("service_q", String(saved.searchTerm ?? "")); target.searchParams.set("service_status", String(saved.statusFilter ?? ""));
                target.searchParams.set("service_owner", saved.assignedToMe === true ? "mine" : saved.unassignedOnly === true ? "unassigned" : "any");
                navigate(target.pathname + target.search);
              }}
            />
            </div>
            {exportButton}
          </div>
        </details>
        {filtered && <Button type="button" variant="ghost" className="min-h-11" onClick={() => navigate(buildTicketCohortHref({ state: "all" }))} data-testid="button-clear-ticket-filters">Clear filters</Button>}
        <Button className="min-h-11 gap-2 max-sm:order-first max-sm:w-full sm:ml-auto" onClick={() => setCreateOpen(true)} data-testid="button-new-ticket"><Plus className="h-4 w-4" aria-hidden="true" />New ticket</Button>
      </div>

      {cohortActive && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm" role="status" data-testid="ticket-cohort-banner">
        <span data-testid="text-ticket-cohort">Showing: {ticketCohortLabel(cohort)}.</span>
        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => navigate(buildTicketCohortHref({ state: "all" }))} data-testid="button-clear-ticket-cohort">Show all tickets</Button>
      </div>}

      {selectedTicketIds.size > 0 && <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm" data-testid="bulk-ticket-bar">
        <span className="font-medium">{selectedTicketIds.size} selected on this page</span>
        <ServiceBulkReview selectionKey={[...selectedTicketIds].sort((a, b) => a - b).join(",")} selection={() => workCommands.bulk(Array.from(selectedTicketIds))} canAssign={manages} onComplete={() => { void invalidateWorkFacts(); setSelectedTicketIds(new Set()); }} />
        <RecordChangeActions kind="ticket" ids={Array.from(selectedTicketIds)} onChanged={() => setSelectedTicketIds(new Set())} />
        <WorkTrashAction kind="ticket" label="Delete to Trash" items={() => workCommands.bulk(Array.from(selectedTicketIds)).items.map(i => ({ id: i.id, authorityFence: i.expectedFence }))} onComplete={() => setSelectedTicketIds(new Set())} />
        <Button size="sm" variant="ghost" className="min-h-11 md:min-h-9" onClick={() => setSelectedTicketIds(new Set())} data-testid="button-clear-ticket-selection">Clear selection</Button>
      </div>}

      <div className="crm-dense-worklist rounded-lg border bg-card max-md:border-0 max-md:bg-transparent" data-testid="table-tickets-scroll">
        {isLoading || !tickets.length ? <DataState
          query={{ isLoading, isError, data: tickets, refetch }} testId="tickets" source="Tickets" scope="Tickets you can see"
          emptyTitle={filtered ? "No tickets match these filters" : "No tickets yet"}
          emptyMessage={filtered ? "Clear the filters to see every ticket you can open." : "Requests from merchants and tickets created by staff appear here."}
          emptyAction={filtered ? undefined : <Button className="min-h-11 gap-2" onClick={() => setCreateOpen(true)} data-testid="button-empty-create-ticket"><Plus className="h-4 w-4" aria-hidden="true" />New ticket</Button>}
          loadingFallback={<div className="space-y-2 p-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>}
        >{null}</DataState> : cards ? <ul className="space-y-3" aria-label="Support tickets" data-testid="table-tickets">
          {tickets.map(ticket => <li key={ticket.id} className="space-y-2 rounded-lg border bg-card p-3" onClick={() => openTicketDetail(ticket)} data-testid={`row-ticket-${ticket.id}`}>
            <div className="flex items-start gap-1">
              <span className="grid min-h-11 w-10 shrink-0 place-items-center" onClick={e => e.stopPropagation()}>{selectControl(ticket)}</span>
              <div className="min-w-0 flex-1">{openControl(ticket)}<p className="break-words text-xs text-muted-foreground">{aboutTicket(ticket)}</p></div>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-3">{columns.map(key => <div key={key} className="min-w-0"><dt className="text-xs text-muted-foreground">{ticketColumns[key].label}</dt><dd>{ticketColumns[key].cell(ticket)}</dd></div>)}
              <div className="flex items-end justify-end" onClick={e => e.stopPropagation()}><CrmActionMenu label={`Actions for ticket #${ticket.id}`} actions={actionsFor(ticket)} /></div></dl>
          </li>)}
        </ul> : <StaffTable singleAction className="table-fixed [&_:is(td,th)]:!py-1" style={{ minWidth: tableWidth, width: "100%" }} data-testid="table-tickets" aria-label="Support tickets">
          <TableHeader>
            <TableRow>
              <TableHead style={{ width: 52 }}><Checkbox checked={selectedTicketIds.size === tickets.length} onCheckedChange={v => setSelectedTicketIds(v ? new Set(tickets.map(t => t.id)) : new Set())} aria-label="Select all tickets on this page" data-testid="checkbox-select-all-tickets" /></TableHead>
              <TableHead aria-sort={sorted("subject")}>Ticket</TableHead>
              {columns.map(key => <TableHead key={key} style={{ width: ticketColumns[key].width }} aria-sort={sorted(key)}>{ticketColumns[key].label}</TableHead>)}
              <TableHead style={{ width: 104 }}>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tickets.map(ticket => {
              const about = aboutTicket(ticket);
              return <TableRow key={ticket.id} className="cursor-pointer" onClick={() => openTicketDetail(ticket)} data-testid={`row-ticket-${ticket.id}`}>
                <TableCell onClick={e => e.stopPropagation()}><span className="flex items-center">{selectControl(ticket)}</span></TableCell>
                <TableCell data-testid={`text-ticket-subject-${ticket.id}`}>
                  <div className="min-w-0">
                    {openControl(ticket)}
                    <span className="block truncate text-xs text-muted-foreground" title={about}>{about}</span>
                  </div>
                </TableCell>
                {columns.map(key => <TableCell key={key}>{ticketColumns[key].cell(ticket)}</TableCell>)}
                <TableCell onClick={e => e.stopPropagation()}><CrmActionMenu label={`Actions for ticket #${ticket.id}`} actions={actionsFor(ticket)} /></TableCell>
              </TableRow>;
            })}
          </TableBody>
        </StaffTable>}
      </div>

      <nav data-single-page={effectivePage === 1 && !ticketsResult?.next} aria-label="Ticket pages" className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span aria-live="polite">Page {effectivePage} · {ticketsResult ? `${ticketsResult.total} matching ${ticketsResult.total === 1 ? "ticket" : "tickets"}` : "Loading…"} · {layout.sorts.length ? "Sort applies to all matches" : "Open tickets with the soonest deadline first"}</span>
        {(effectivePage > 1 || ticketsResult?.next) && <div className="flex gap-2">
          <Button variant="outline" className="min-h-11" disabled={effectivePage <= 1} onClick={() => setPageParam(effectivePage - 1)}>Previous page</Button>
          <Button variant="outline" className="min-h-11" disabled={!ticketsResult?.next} onClick={() => ticketsResult?.next && setPageParam(ticketsResult.next)}>Next page</Button>
        </div>}
      </nav>

      <Dialog open={createOpen} onOpenChange={next => { if (!createTicket.isPending) setCreateOpen(next); }}>
        <DialogContent data-testid="dialog-create-ticket" aria-busy={createTicket.isPending}>
          <DialogHeader>
            <DialogTitle>New ticket</DialogTitle>
            <DialogDescription>For staff to work on. Nothing is sent to the merchant.</DialogDescription>
          </DialogHeader>
          <form id="new-ticket-form" className="space-y-4" onSubmit={e => { e.preventDefault(); submitTicket(); }}>
            <TaskPicker label={manages ? "Contact (optional)" : "Contact"} kind="contact" value={newTicket.contactId} choose={contactId => setNewTicket(prev => ({ ...prev, contactId }))} />
            <div className="space-y-1.5"><Label htmlFor="new-ticket-subject">Subject</Label><Input id="new-ticket-subject" required maxLength={250} className="min-h-11 text-base sm:text-sm" value={newTicket.subject} onChange={e => setNewTicket(prev => ({ ...prev, subject: e.target.value }))} data-testid="input-ticket-subject" /></div>
            <div className="space-y-1.5"><Label htmlFor="new-ticket-description">What does the merchant need?</Label><Textarea id="new-ticket-description" required rows={4} value={newTicket.description} onChange={e => setNewTicket(prev => ({ ...prev, description: e.target.value }))} data-testid="input-ticket-description" /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 text-sm font-medium"><span>Category</span><select className={directorySelectClass + " block w-full font-normal"} value={newTicket.category} onChange={e => setNewTicket(prev => ({ ...prev, category: e.target.value }))} data-testid="select-ticket-category">{TICKET_CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></label>
              <label className="block space-y-1.5 text-sm font-medium"><span>Priority</span><select className={directorySelectClass + " block w-full font-normal"} value={newTicket.priority} onChange={e => setNewTicket(prev => ({ ...prev, priority: e.target.value }))} data-testid="select-ticket-priority"><option>Normal</option><option>Urgent</option></select></label>
            </div>
            {createProblem && <p role="alert" className="text-sm text-destructive" data-testid="text-ticket-create-problem">{createProblem}</p>}
          </form>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button type="button" variant="outline" className="min-h-11" disabled={createTicket.isPending} onClick={() => setCreateOpen(false)} data-testid="button-cancel-ticket">Cancel</Button>
            <Button type="submit" form="new-ticket-form" className="min-h-11" disabled={createTicket.isPending || unconfirmed || !newTicket.subject.trim() || !newTicket.description.trim() || (!manages && !newTicket.contactId)} data-testid="button-submit-ticket">{createTicket.isPending ? "Creating…" : "Create ticket"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CrmDetailDrawer open={detailOpen && !!detail} onOpenChange={next => { if (!next) closeDetail(); }} title={detail ? `Ticket #${detail.id}` : "Ticket"} description={detail?.subject} dirty={dirty} saving={updateTicket.isPending}
        footer={<>
          <Button type="button" variant="outline" className="min-h-11" disabled={updateTicket.isPending} onClick={() => { if (dirty && selectedTicket) { setEditStatus(selectedTicket.status || "New Ticket"); setEditAssignedTo(workOwner(selectedTicket) || ""); setEditProblem(""); } else closeDetail(); }} data-testid="button-cancel-ticket-edit">{dirty ? "Cancel" : "Close"}</Button>
          <Button type="button" className="min-h-11" disabled={!dirty || updateTicket.isPending} onClick={saveTicket} data-testid="button-save-ticket">{updateTicket.isPending ? "Saving…" : "Save changes"}</Button>
        </>}>
        {detail && <div className="relative space-y-5" data-testid="dialog-ticket-detail">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 text-sm" data-testid="ticket-detail-contact">
              {detail.companyId ? <Link className="font-medium underline underline-offset-4" href={`/dashboard/companies/${detail.companyId}`}>{detail.companyName || "Company"}</Link>
                : detail.contactId ? <Link className="font-medium underline underline-offset-4" href={`/dashboard/contacts/${detail.contactId}`}>{detail.companyName || detail.contactName || "Linked contact"}</Link>
                : <span className="text-muted-foreground">No linked company</span>}
              {detail.contactId && detail.contactName && detail.companyName && <Link className="block text-muted-foreground hover:underline" href={`/dashboard/contacts/${detail.contactId}`}>{detail.contactName}</Link>}
            </div>
            <CrmActionMenu label="Ticket actions" actions={actionsFor(detail, true)} />
          </div>
          <h3 className="sr-only" data-testid="text-detail-subject">{detail.subject}</h3>
          <p className="whitespace-pre-wrap break-words text-sm" data-testid="text-detail-description">{detail.description}</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div><dt className="text-xs text-muted-foreground">Deadline</dt><dd data-testid="text-detail-deadline"><TicketDeadline ticket={detail} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">Priority</dt><dd data-testid="badge-detail-priority">{inWords(detail.priority, "Normal")}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Category</dt><dd data-testid="text-detail-category">{inWords(detail.category, "Not recorded")}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Created</dt><dd>{formatBusinessDate(detail.createdAt)}</dd></div>
            <div className="col-span-2"><dt className="text-xs text-muted-foreground">Next action</dt><dd className="break-words">{detail.nextAction || "Not recorded"}{detail.waitingOnMerchant && " (waiting on the merchant)"}</dd></div>
          </dl>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5"><Label htmlFor="ticket-status">Status</Label><select id="ticket-status" className={directorySelectClass + " block w-full"} disabled={updateTicket.isPending} value={editStatus} onChange={e => setEditStatus(e.target.value)} data-testid="select-edit-status">
              {!(SUPPORT_STAGES as readonly string[]).includes(editStatus) && <option value={editStatus}>{inWords(editStatus, "Not recorded")}</option>}
              {SUPPORT_STAGES.map(status => <option key={status} value={status}>{status}</option>)}
            </select></div>
            <StaffPicker value={editAssignedTo} onChange={setEditAssignedTo} contactId={detail.contactId} disabled={updateTicket.isPending} testId="input-edit-assigned-to" />
          </div>
          {editProblem && <p role="alert" className="text-sm text-destructive" data-testid="text-ticket-edit-problem">{editProblem}</p>}

          <TicketConversation key={detail.id} ticket={detail} draftToInsert={draftToInsert} onDraftInserted={() => setDraftToInsert(null)} />

          <section className="space-y-3 border-t pt-4" aria-label="Suggestion">
            <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => classify.mutate(detail.id)} disabled={classify.isPending} data-testid="button-ai-classify-ticket">
              {classify.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}Suggest a category and reply
            </Button>
            {suggestion && <div className="space-y-2 rounded-md border p-3 text-sm">
              <p>Suggested: {suggestion.category}, {suggestion.priority} priority.</p>
              <p className="whitespace-pre-wrap break-words text-muted-foreground" data-testid="text-ai-suggested-response">{suggestion.suggestedResponse}</p>
              <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => setDraftToInsert({ text: suggestion.suggestedResponse, nonce: Date.now() })} data-testid="button-insert-ai-response"><MessageSquareText className="h-4 w-4" aria-hidden="true" />Use as a draft reply</Button>
              <p className="text-xs text-muted-foreground">Written by AI. Check it before you save it.</p>
            </div>}
          </section>
        </div>}
      </CrmDetailDrawer>

      {action?.kind === "next" && <NextActionDialog key={action.nonce} ticket={action.ticket} open onClose={() => setAction(null)} />}
      {action?.kind === "conversation" && <LaunchDialog key={action.nonce}><PortalConversation ticketId={action.ticket.id} /></LaunchDialog>}
      {action?.kind === "milestone" && action.ticket.contactId && <LaunchDialog key={action.nonce}><MerchantMilestoneEditor contactId={action.ticket.contactId} /></LaunchDialog>}
      {action?.kind === "trash" && <LaunchDialog key={action.nonce}><WorkTrashAction kind="ticket" items={() => [action.ticket]} /></LaunchDialog>}
    </div>
  );
}
