import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { formatBusinessDate, NOT_RECORDED } from "@shared/crm-format";
import type { ReachFacts } from "@shared/contact-reach";
import { EmailLink, PhoneLink } from "@/components/crm/ReachLinks";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

// ─── Types ────────────────────────────────────────────────────────────────────
interface QueueContact extends ReachFacts {
  id: number;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  vertical: string | null;
  city: string | null;
  state: string | null;
  leadScore: number | null;
  scoreTier: "hot" | "warm" | "cold" | "unqualified";
  assignedTo: string | null;
  createdAt: string;
  lastScoredAt: string | null;
  emailStatus: string | null;
  primaryOfferPath: string | null;
  dataReadinessScore: number | null;
  decision: {
    qualified: boolean;
    channel: "email" | "manual_call" | "sms";
    sequenceId: number | null;
    policyVersion: number;
    expiresAt: string;
    reasonCodes: string[];
  };
}

interface QueuePage {
  data: QueueContact[];
  total: number | null;
  exactTotal: boolean;
  cursor: number;
  nextCursor: number | null;
  hasMore: boolean;
  limit: number;
  channel: "email" | "manual_call" | "sms";
  policyVersion: number;
  asOf: string;
  reasonBuckets: Record<string, number>;
}

const VERTICALS = [
  "Restaurant", "Retail", "Automotive", "Salon / Spa", "Med Spa", "Medical",
  "Dental", "Gym", "Hotel", "Landscaping", "Cleaning", "Construction", "Legal",
  "Professional Services", "Other",
];

const CHANNELS = { email: "Email", manual_call: "Phone call", sms: "Text message" } as const;
type Channel = keyof typeof CHANNELS;

const personName = (c: QueueContact) => [c.firstName, c.lastName].filter(Boolean).join(" ");
const rowTitle = (c: QueueContact) => c.companyName || personName(c) || `Contact #${c.id}`;
const rowPerson = (c: QueueContact) => (c.companyName ? personName(c) || "No contact name" : c.vertical ? plainLabel(c.vertical) : "");
const scoreText = (c: QueueContact) => c.leadScore == null ? "Not scored" : `${plainLabel(c.scoreTier)}, ${c.leadScore}`;

/** People who pass every rule for a channel. Nothing starts from here: a reviewed group is released under Outbound Readiness. */
export default function OutreachQueue() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const isAdmin = user?.role === "admin" || user?.role === "manager";

  const [page, setPage] = useState(1);
  const [cursor, setCursor] = useState(0);
  const LIMIT = 50;
  const [filterScore, setFilterScore] = useState("all");
  const [filterVertical, setFilterVertical] = useState("all");
  const [filterAssigned, setFilterAssigned] = useState("all");
  const [channel, setChannel] = useState<Channel>("email");
  const refilter = (apply: () => void) => { apply(); setPage(1); setCursor(0); };

  const queueParams = new URLSearchParams({
    page: String(page),
    limit: String(LIMIT),
    ...(cursor ? { cursor: String(cursor) } : {}),
    ...(filterScore !== "all" ? { score: filterScore } : {}),
    ...(filterVertical !== "all" ? { vertical: filterVertical } : {}),
    ...(filterAssigned !== "all" && isAdmin ? { assignedTo: filterAssigned } : {}),
    channel,
  });
  const queueQuery = useQuery<QueuePage>({
    queryKey: ["/api/outreach-queue", cursor, filterScore, filterVertical, filterAssigned, channel],
    queryFn: async () => {
      const r = await fetch(`/api/outreach-queue?${queueParams}`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
  });
  // Every rep with a lead here, not only those on this page.
  const assigneesQuery = useQuery<{ assignees: (string | null)[] }>({
    queryKey: ["/api/outreach-queue/assignees", channel],
    queryFn: async () => {
      const r = await fetch(`/api/outreach-queue/assignees?channel=${channel}`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    enabled: isAdmin,
    staleTime: 5 * 60 * 1000,
  });
  const contacts = queueQuery.data?.data ?? [];
  const repList = (assigneesQuery.data?.assignees ?? []).filter((a): a is string => !!a);
  const hasMore = Boolean(queueQuery.data?.hasMore && queueQuery.data.nextCursor != null);

  const skipMutation = useMutation({
    mutationFn: async (contactId: number) => (await apiRequest("POST", `/api/outreach-queue/${contactId}/skip`, {})).json(),
    onSuccess: () => {
      toast({ title: "Lead skipped", description: "It comes back if new information is added." });
      queryClient.invalidateQueries({ queryKey: ["/api/outreach-queue"] });
    },
    onError: (e: Error) => toast({ title: "The lead was not skipped", description: humanErrorMessage(e), variant: "destructive" }),
  });

  const actions = (contact: QueueContact) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11 md:h-9 md:w-9" aria-label={`Actions for ${rowTitle(contact)}`} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => navigate(`/dashboard/contacts/${contact.id}`)}>Open contact</DropdownMenuItem>
        <DropdownMenuItem disabled={skipMutation.isPending} onSelect={() => skipMutation.mutate(contact.id)}>Skip this lead</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const phoneLink = (c: QueueContact, cls = "") => c.phone && <span className="block min-w-0" onClick={(e) => e.stopPropagation()}><PhoneLink phone={c.phone} person={c} className={cls} /></span>;
  const emailLink = (c: QueueContact, cls = "") => c.email && <span className="block min-w-0" onClick={(e) => e.stopPropagation()}><EmailLink email={c.email} person={c} className={cls} /></span>;

  const trigger = "h-11 md:h-9";
  return (
    <CrmPage className="space-y-4 pb-12">
      <CrmPageHeader title="Ready for Outreach" description="Leads that pass every contact rule for the chosen channel." />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={channel} onValueChange={(value) => refilter(() => setChannel(value as Channel))}>
          <SelectTrigger className={`${trigger} w-40`} aria-label="Channel"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(CHANNELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={filterScore} onValueChange={(v) => refilter(() => setFilterScore(v))}>
          <SelectTrigger className={`${trigger} w-44`} aria-label="Score"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All scores</SelectItem>
            <SelectItem value="hot">Hot, 70 or more</SelectItem>
            <SelectItem value="warm">Warm, 45 to 69</SelectItem>
            <SelectItem value="cold">Cold, 20 to 44</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterVertical} onValueChange={(v) => refilter(() => setFilterVertical(v))}>
          <SelectTrigger className={`${trigger} w-48`} aria-label="Industry"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All industries</SelectItem>
            {VERTICALS.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        {isAdmin && (
          <Select value={filterAssigned} onValueChange={(v) => refilter(() => setFilterAssigned(v))}>
            <SelectTrigger className={`${trigger} w-52`} aria-label="Owner"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All owners</SelectItem>
              <SelectItem value="unassigned">No owner</SelectItem>
              {repList.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {queueQuery.data && <ReadAge className="sm:ml-auto" asOf={queueQuery.data.asOf} refreshing={queueQuery.isFetching} failed={queueQuery.isError} onRefresh={() => void queueQuery.refetch()} />}
      </div>

      {queueQuery.isError && !queueQuery.data && <ReadProblem error={queueQuery.error} subject="The list" onRetry={() => void queueQuery.refetch()} retrying={queueQuery.isFetching} testId="outreach-queue-problem" />}
      {queueQuery.isLoading && (
        <div role="status" className="space-y-2">
          <p className="text-sm text-muted-foreground">Checking each lead against the contact rules. This can take a few seconds.</p>
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
        </div>
      )}

      {queueQuery.data && contacts.length === 0 && (
        <Card className="space-y-2 p-6 text-sm">
          <p className="font-medium">{hasMore ? "None of the leads checked so far are ready" : "No leads are ready for this channel"}</p>
          <p className="text-muted-foreground" data-testid="text-queue-empty-scope">{hasMore
            ? "Choose Next to check more leads."
            : "No lead with an owner passes every contact rule right now. This list does not include people already held for the South Florida program."}</p>
          {!hasMore && (
            <p className="text-muted-foreground">
              See those in{" "}
              <Link href="/dashboard/lead-ops?tab=sfp" className="underline" data-testid="link-queue-empty-sfp">South Florida Prospecting</Link>
              . An admin releases them under{" "}
              <Link href="/dashboard/outbound-readiness" className="underline" data-testid="link-queue-empty-readiness">Outbound Readiness</Link>.
            </p>
          )}
        </Card>
      )}

      {contacts.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">Outreach is not started from this list. An admin reviews and releases a group under <Link href="/dashboard/outbound-readiness" className="underline">Outbound Readiness</Link>.</p>
          <ul className="space-y-2 md:hidden" aria-label="Ready leads">
            {contacts.map((c) => (
              <li key={c.id} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/dashboard/contacts/${c.id}`} className="min-w-0 flex-1 py-1">
                    <span className="block font-medium">{rowTitle(c)}</span>
                    <span className="block text-muted-foreground">{rowPerson(c)}</span>
                  </Link>
                  {actions(c)}
                </div>
                <p className="text-muted-foreground">{scoreText(c)}. {[c.city, c.state].filter(Boolean).join(", ") || "Location not recorded"}</p>
                {phoneLink(c, "flex min-h-11 items-center")}
                {emailLink(c, "flex min-h-11 items-center break-all")}
              </li>
            ))}
          </ul>
          <Card className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Company</TableHead>
                  <TableHead>Contact details</TableHead>
                  <TableHead>Industry</TableHead>
                  <TableHead>Score</TableHead>
                  {isAdmin && <TableHead>Owner</TableHead>}
                  <TableHead>Added</TableHead>
                  <TableHead className="w-14"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((c) => (
                  <TableRow key={c.id} className="h-14 cursor-pointer" onClick={() => navigate(`/dashboard/contacts/${c.id}`)}>
                    <TableCell className="py-1.5">
                      <div className="w-52 max-w-full">
                        <Link href={`/dashboard/contacts/${c.id}`} onClick={(e) => e.stopPropagation()} className="block truncate text-sm font-medium hover:underline" title={rowTitle(c)}>{rowTitle(c)}</Link>
                        <span className="block truncate text-xs text-muted-foreground">{rowPerson(c)}</span>
                      </div>
                    </TableCell>
                    <TableCell className="py-1.5 text-sm"><div className="max-w-56">{emailLink(c, "block truncate")}{phoneLink(c, "block")}{!c.email && !c.phone && NOT_RECORDED}</div></TableCell>
                    <TableCell className="py-1.5 text-sm"><div className="max-w-36 truncate">{plainLabel(c.vertical)}</div><div className="max-w-36 truncate text-xs text-muted-foreground">{[c.city, c.state].filter(Boolean).join(", ")}</div></TableCell>
                    <TableCell className="py-1.5 text-sm">{scoreText(c)}</TableCell>
                    {isAdmin && <TableCell className="py-1.5 text-sm"><div className="max-w-40 truncate" title={c.assignedTo ?? undefined}>{c.assignedTo ?? "No owner"}</div></TableCell>}
                    <TableCell className="whitespace-nowrap py-1.5 text-sm text-muted-foreground">{formatBusinessDate(c.createdAt)}</TableCell>
                    <TableCell className="py-1.5">{actions(c)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}

      {(page > 1 || hasMore) && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <Button variant="outline" className="min-h-11 gap-1.5 md:min-h-9" onClick={() => { setPage(1); setCursor(0); }} disabled={page <= 1}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> First page
          </Button>
          <span>Page {page}</span>
          <Button variant="outline" className="min-h-11 gap-1.5 md:min-h-9" disabled={!hasMore || queueQuery.isFetching}
            onClick={() => { setCursor(queueQuery.data!.nextCursor!); setPage((p) => p + 1); }}>
            Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}
    </CrmPage>
  );
}
