import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import DashboardErrorState from "@/components/DashboardErrorState";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { Line, RecordTable, type RecordColumn } from "@/components/crm/RecordTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { rememberReturnUrl } from "@/lib/crm-return-context";
import { recordedEmail } from "@/lib/record-text";
import { formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";

type RevenueLead = {
  id: number;
  companyName?: string | null;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  status?: string | null;
  stage?: string | null;
  ownerName?: string | null;
  assignedTo?: string | null;
  primaryDeal?: { id: number; stage?: string | null; owner?: string | null };
};
type LeadList = { data: RevenueLead[]; total: number };

const nameOf = (lead: RevenueLead) => lead.name || [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.companyName || "Name not recorded";
const stageOf = (lead: RevenueLead) => lead.primaryDeal?.stage || lead.status || lead.stage;

export default function Leads() {
  const limit = 50;
  const [offset, setOffset] = useState(0);
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["/api/revenue/leads", { limit, offset }],
    queryFn: async (): Promise<LeadList> => {
      const response = await fetch(`/api/revenue/leads?limit=${limit}&offset=${offset}`, { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch leads");
      const body = await response.json() as Partial<LeadList>;
      // A reply without a count is a failed read, not an empty list.
      if (!Array.isArray(body.data) || !Number.isFinite(body.total)) throw new Error("Leads reply was incomplete");
      return { data: body.data, total: Number(body.total) };
    },
  });
  const remember = () => rememberReturnUrl("people", user?.id, "/dashboard/contacts-leads?tab=leads");
  const open = (lead: RevenueLead) => { remember(); navigate(`/dashboard/contacts/${lead.id}`); };
  const columns: RecordColumn<RevenueLead>[] = [
    { key: "name", label: "Name", name: "Name", width: "26%", cell: (lead) => <><Link href={`/dashboard/contacts/${lead.id}`} title={nameOf(lead)} onClick={() => remember()} className="block truncate font-medium hover:underline max-md:whitespace-normal max-md:break-words">{nameOf(lead)}</Link>{lead.companyName && lead.companyName !== nameOf(lead) && <Line muted>{lead.companyName}</Line>}</> },
    { key: "phone", label: "Phone", name: "Phone", width: "15%", cell: (lead) => lead.phone ? <a className="block truncate hover:underline max-md:py-3" href={`tel:${lead.phone}`}>{formatPhone(lead.phone)}</a> : <Line className="text-muted-foreground">{NOT_RECORDED}</Line> },
    { key: "email", label: "Email", name: "Email", width: "25%", wideOnly: true, cell: (lead) => recordedEmail(lead.email) ? <a className="block truncate hover:underline max-md:py-3" title={lead.email!} href={`mailto:${lead.email}`}>{lead.email}</a> : <Line className="text-muted-foreground">{NOT_RECORDED}</Line> },
    { key: "stage", label: "Status", name: "Status", width: "17%", cell: (lead) => stageOf(lead) ? <Badge variant="outline" className="max-w-full"><span className="truncate" title={stageOf(lead)!}>{stageOf(lead)}</span></Badge> : <Line className="text-muted-foreground">{NOT_RECORDED}</Line> },
    { key: "owner", label: "Owner", name: "Owner", width: "17%", cell: (lead) => <Line>{lead.ownerName || (lead.primaryDeal?.owner || lead.assignedTo ? "Name not on file" : "No owner")}</Line> },
  ];

  return (
    <CrmPage className="space-y-3">
      <CrmPageHeader title={data ? `Leads (${data.total.toLocaleString("en-US")})` : "Leads"} />
      <div data-testid="revenue-leads-page" className="space-y-3">
        {isError ? <DashboardErrorState title="Leads could not be loaded" onRetry={() => refetch()} />
          : isPending ? <div role="status" className="space-y-2" data-testid="leads-loading"><span className="sr-only">Loading leads</span>{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
          : data.data.length === 0 ? <div role="status" className="rounded-lg border bg-card p-6 text-center" data-testid="text-no-revenue-leads"><p className="font-medium">{offset ? "No leads on this page" : "No open leads"}</p><p className="mt-1 text-sm text-muted-foreground">{offset ? "Go back to the previous page." : "A contact appears here while it has an open sales deal or a lead status, and you can open it."}</p></div>
          : <RecordTable caption="Leads" columns={columns} rows={data.data} onOpen={open} rowTestId={(lead) => `row-revenue-lead-${lead.id}`} testId="leads-list" />}
        {data && (data.total > limit || offset > 0) && <nav aria-label="Lead pages" className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">{(offset + 1).toLocaleString("en-US")} to {(offset + data.data.length).toLocaleString("en-US")} of {plural(data.total, "lead")}</span>
          <span className="flex gap-2">
            <Button variant="outline" className="min-h-11" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</Button>
            <Button variant="outline" className="min-h-11" disabled={offset + limit >= data.total} onClick={() => setOffset(offset + limit)}>Next</Button>
          </span>
        </nav>}
      </div>
    </CrmPage>
  );
}
