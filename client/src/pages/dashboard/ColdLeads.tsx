import { readDeadline } from "@/lib/read-deadline";
import {ReadStatus} from "@/components/ui/data-state";
import { formatBusinessDate, formatPhone, plural } from "@shared/crm-format";
import { readableCode, recordedEmail } from "@/lib/record-text";
import { readSaveProblem } from "@/lib/record-save-error";
import { PageTitle } from "@/components/ui/page-header";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Line, RecordTable, type RecordColumn } from "@/components/crm/RecordTable";
import { RowMenu } from "@/components/crm/RowMenu";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Link, useLocation } from "wouter";
import { RefreshCw } from "lucide-react";

interface ColdLead {
  id: number;
  firstName: string;
  lastName: string;
  companyName?: string;
  email?: string;
  phone?: string;
  leadSource?: string;
  utmSource?: string;
  referralSource?: string;
  assignedTo?: string;
  daysDormant: number;
  lastActivityDate: string;
  tags?: string[];
}

interface ColdLeadsResult {
  data: ColdLead[];
  total: number;
  avgDaysDormant: number;
  page: number;
  pageSize: number;
}

function getLeadSourceLabel(lead: ColdLead) {
  const source = lead.leadSource || lead.utmSource || lead.referralSource;
  return source ? readableCode(source) : "Not recorded";
}

export default function ColdLeads() {
  const [page, setPage] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const { data, isLoading, isError, refetch,dataUpdatedAt,isFetching } = useQuery<ColdLeadsResult>({
    queryKey: ["/api/contacts/cold-leads", page],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/contacts/cold-leads?page=${page}`, { credentials: "include",signal:readDeadline(signal, 10000) });
      if (!res.ok) throw new Error("Failed to load cold leads");
      return res.json();
    },
  });

  const leads = data?.data ?? [];
  const total = data?.total ?? 0;
  const avgDaysDormant = data?.avgDaysDormant ?? 0;
  const totalPages = Math.ceil(total / (data?.pageSize ?? 100));

  const reEngageMutation = useMutation({
    mutationFn: async (contactId: number) => {
      const res = await apiRequest("POST", `/api/contacts/${contactId}/re-engage`, {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Nothing was sent", description: "The request was recorded for review. This contact was not added to a sequence." });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts/cold-leads"] });
    },
    onError: (err: any) => {
      toast({ title: "Request not recorded", description: readSaveProblem(err, "contact").message, variant: "destructive" });
    },
  });

  const bulkReEngageMutation = useMutation({
    mutationFn: async (contactIds: number[]) => {
      const res = await apiRequest("POST", "/api/contacts/bulk-re-engage", { contactIds });
      return res.json();
    },
    onSuccess: (result) => {
      setSelectedIds(new Set());
      toast({
        title: "Nothing was sent",
        description: `${plural(result.enrolled, "contact")} added to a sequence, ${result.skipped} held for review, ${result.errors} not recorded.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts/cold-leads"] });
    },
    onError: (err: any) => {
      toast({ title: "Requests not recorded", description: readSaveProblem(err, "contact").message, variant: "destructive" });
    },
  });

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === leads.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(leads.map(l => l.id)));
    }
  };

  const handleBulkReEngage = () => {
    if (selectedIds.size === 0) return;
    bulkReEngageMutation.mutate(Array.from(selectedIds));
  };

  const nameOf = (lead: ColdLead) => [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.companyName || "Name not recorded";
  const missing = (text = "Not recorded") => <Line className="text-muted-foreground">{text}</Line>;
  const columns: RecordColumn<ColdLead>[] = [
    { key: "name", label: "Name", name: "Name", width: "24%", cell: (lead) => <><Link href={`/dashboard/contacts/${lead.id}`} title={nameOf(lead)} className="block truncate font-medium hover:underline max-md:whitespace-normal" data-testid={`text-cold-lead-name-${lead.id}`}>{nameOf(lead)}</Link>
      {lead.companyName && lead.companyName !== nameOf(lead) && <span title={lead.companyName} className="block truncate text-xs font-normal text-muted-foreground max-md:text-sm" data-testid={`text-cold-lead-company-${lead.id}`}>{lead.companyName}</span>}</> },
    { key: "dormant", label: "No activity for", name: "No activity for", width: "13%", cell: (lead) => <span data-testid={`text-days-dormant-${lead.id}`}><Line title={`Last activity ${formatBusinessDate(lead.lastActivityDate)}`}>{plural(lead.daysDormant, "day")}</Line></span> },
    { key: "phone", label: "Phone", name: "Phone", width: "15%", cell: (lead) => (lead.phone ? <Line>{formatPhone(lead.phone)}</Line> : missing()) },
    { key: "email", label: "Email", name: "Email", width: "22%", cell: (lead) => { const email = recordedEmail(lead.email); return email ? <Line title={email}>{email}</Line> : missing(); } },
    { key: "source", label: "Source", name: "Source", width: "13%", wideOnly: true, cell: (lead) => <Line>{getLeadSourceLabel(lead)}</Line> },
    { key: "owner", label: "Owner", name: "Owner", width: "13%", cell: (lead) => (lead.assignedTo ? <Line>{lead.assignedTo}</Line> : missing("No owner")) },
  ];

  return (
    <div className="space-y-4">
      <ReadStatus query={{data,isLoading,isError,refetch,dataUpdatedAt,isFetching}} source="Cold-lead audience" scope={`Contacts you can open, page ${page+1}`}/>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <PageTitle className="text-xl font-semibold tracking-tight">Cold leads</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            <span data-testid="text-cold-leads-total">{isLoading ? "Counting…" : isError ? "Unavailable" : total}</span>
            {!isLoading && !isError && <> with no activity for 45 days or more and no open deal{total > 0 && <>, <span data-testid="text-avg-days-dormant">{avgDaysDormant}</span> days on average</>}.</>}
          </p>
          <p className="mt-1 text-sm text-muted-foreground" data-testid="re-engage-info-banner">A re-engagement request is recorded for review and sends nothing. Being listed here is not consent or permission to contact someone.</p>
        </div>
        <Button variant="outline" className="h-11 w-11 shrink-0 p-0" onClick={() => refetch()} aria-label="Refresh cold leads" data-testid="button-refresh-cold-leads">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {selectedIds.size > 0 && (
        <div className="flex min-h-11 flex-wrap items-center gap-2" data-testid="bulk-re-engage-toolbar" role="region" aria-label="Ticked cold leads">
          <span className="mr-1 text-sm font-medium" data-testid="text-selected-count">{selectedIds.size} ticked</span>
          <Button className="min-h-11" onClick={handleBulkReEngage} disabled={bulkReEngageMutation.isPending} data-testid="button-toolbar-bulk-re-engage">
            {bulkReEngageMutation.isPending ? "Recording…" : "Request re-engagement"}
          </Button>
          <Button variant="ghost" className="min-h-11" onClick={() => setSelectedIds(new Set())} data-testid="button-clear-selection">Clear</Button>
        </div>
      )}

      {isLoading ? <div role="status" className="space-y-2"><span className="sr-only">Loading cold leads</span>{[1, 2, 3, 4, 5].map((n) => <Skeleton key={n} className="h-14 w-full" />)}</div>
        : isError ? <p role="alert" className="rounded-lg border p-4 text-sm">Cold leads could not be loaded. Refresh to try again.</p>
        : !leads.length ? <div className="rounded-lg border p-6 text-center text-sm" data-testid="empty-cold-leads"><p className="font-medium">{page ? "There is nothing on this page" : "No cold leads"}</p><p className="mt-1 text-muted-foreground">A contact appears here after 45 days without activity and with no open deal.</p></div>
        : <RecordTable caption="Cold leads" columns={columns} rows={leads} onOpen={(lead) => setLocation(`/dashboard/contacts/${lead.id}`)} rowTestId={(lead) => `cold-lead-row-${lead.id}`}
            selection={{ selected: (lead) => selectedIds.has(lead.id), onToggle: (lead) => toggleSelect(lead.id), allSelected: selectedIds.size === leads.length, onToggleAll: toggleSelectAll, label: nameOf, testId: (lead) => `checkbox-cold-lead-${lead.id}`, allTestId: "checkbox-select-all-cold" }}
            actions={(lead) => <RowMenu label={`Actions for ${nameOf(lead)}`} testId={`button-actions-cold-${lead.id}`}>
              <DropdownMenuItem onSelect={() => setLocation(`/dashboard/contacts/${lead.id}`)} data-testid={`button-view-cold-lead-${lead.id}`}>Open</DropdownMenuItem>
              <DropdownMenuItem disabled={reEngageMutation.isPending} onSelect={() => reEngageMutation.mutate(lead.id)} data-testid={`button-re-engage-${lead.id}`}>Request re-engagement</DropdownMenuItem>
            </RowMenu>} />}

      {totalPages > 1 && (
        <nav aria-label="Cold lead pages" className="flex flex-wrap items-center justify-between gap-2" data-testid="cold-leads-pagination">
          <span className="text-sm text-muted-foreground">Page {page + 1} of {totalPages}</span>
          <div className="flex gap-2">
            <Button variant="outline" className="min-h-11" disabled={page === 0} onClick={() => setPage(p => p - 1)} data-testid="button-cold-leads-prev">Previous</Button>
            <Button variant="outline" className="min-h-11" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)} data-testid="button-cold-leads-next">Next</Button>
          </div>
        </nav>
      )}
    </div>
  );
}
