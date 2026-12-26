import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Search, FileText, Mail, Calendar } from "lucide-react";
import { PageHeader, CrmPage } from "@/components/crm/CrmPresentation";
import { plural } from "@shared/crm-format";
import { ViewSelect } from "@/components/crm/ViewSelect";
import type { MerchantApplication } from "@shared/schema";
import { applicationStatuses } from "@/lib/crm-destination-state";
import { RecordClassBadge } from "@/components/crm/RecordClass";
import { useC4RetainedSelection } from "@/hooks/use-c4-retained-selection";
import { formatDate, getStatusLabel, getStatusVariant } from "@/components/applications/ApplicationDetail";
import { SelectedApplication } from "@/components/applications/SelectedApplication";
import { useSelectedApplication } from "@/components/applications/use-selected-application";

const STATUS_TABS = [
  { value: "all", label: "All" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under review" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" },
  { value: "draft", label: "Not submitted" },
  { value: "withdrawn", label: "Withdrawn" },
];

const LIST_PAGE_SIZE = 50;

export function MerchantApplicationsPanel({basePath="/dashboard/merchant-applications"}: {basePath?: string}) {
  const statusState=useC4RetainedSelection(basePath,"status",applicationStatuses,"all");
  // "In progress" is not a separate list: the server's Draft filter already covers saved drafts and applications still
  // being filled in, so a retained in_progress selection resolves to that one tab and its count.
  const statusFilter=statusState.value==="in_progress" ? "draft" : statusState.value;
  const [recordScope, setRecordScope] = useState<"production" | "all">("production");
  const setStatusFilter=(value:string)=>{if(applicationStatuses.includes(value as typeof statusFilter))statusState.setValue(value as typeof statusFilter);};
  const [search, setSearch] = useState("");
  const selection = useSelectedApplication();
  const [listPage, setListPage] = useState(0);
  useEffect(() => { setListPage(0); }, [statusFilter, search, recordScope]);

  const params = new URLSearchParams();
  if (statusFilter !== "all") params.set("status", statusFilter);
  if (search) params.set("search", search);
  params.set("limit", String(LIST_PAGE_SIZE));
  params.set("offset", String(listPage * LIST_PAGE_SIZE));
  params.set("recordScope", recordScope);

  const { data, isLoading, isError, error, refetch } = useQuery<{ applications: MerchantApplication[]; total: number; hiddenByRecordClass?: number }>({
    queryKey: ["/api/merchant-applications", statusFilter, search, listPage, recordScope],
    retry: false,
    queryFn: async () => {
      const res = await fetch(`/api/merchant-applications?${params.toString()}`, { credentials: "include" });
      if (res.status === 401 || res.status === 403) throw new Error("denied");
      if (!res.ok) throw new Error("unavailable");
      const body = await res.json();
      if (!Array.isArray(body?.applications) || !Number.isInteger(body?.total)) throw new Error("unavailable");
      return body;
    },
  });
  const denied = isError && (error as Error)?.message === "denied";

  const applications = isError ? [] : data?.applications || [];
  const total = isError ? 0 : data?.total || 0;
  const hiddenByClass = isError ? 0 : data?.hiddenByRecordClass ?? 0;

  if (selection.id !== null) return <SelectedApplication selection={selection} mode="application" />;

  return (
    <CrmPage className="space-y-4" data-testid="merchant-applications-list">
      <PageHeader
        title="Merchant applications"
        testId="text-merchant-applications-header"
        actions={
          <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="text-total-count">
            <FileText className="w-4 h-4" />
            {isLoading ? "Loading…" : isError ? "" : `${total.toLocaleString("en-US")} total`}
          </div>
        }
      />

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search by business name or email"
            aria-label="Search applications by business name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            data-testid="input-search-applications"
          />
        </div>
      </div>

      <ViewSelect label="Status" value={statusFilter} options={STATUS_TABS} onChange={setStatusFilter} />
      <Tabs value={statusFilter} onValueChange={setStatusFilter} data-testid="tabs-status-filter" className="hidden md:block">
        <TabsList>
          {STATUS_TABS.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              data-testid={`tab-status-${tab.value}`}
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {statusState.issues.map(issue=><p key={issue.key} role="status" className="text-sm text-destructive">{issue.reason}</p>)}
      {statusFilter === "draft" && (
        <p className="text-xs text-muted-foreground" data-testid="text-draft-filter-scope">
          Includes saved drafts and applications still being filled in.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground" data-testid="application-record-scope">
        <span>
          {recordScope === "production"
            ? hiddenByClass > 0 ? `${plural(hiddenByClass, "application")} hidden: a test, archived or unreviewed contact.` : "Test, archived and unreviewed contacts are hidden."
            : "Showing every application, including test, archived and unreviewed contacts."}
        </span>
        <Button variant="ghost" size="sm" className="min-h-11 px-2 text-sm text-primary underline underline-offset-4" onClick={() => setRecordScope(v => v === "production" ? "all" : "production")}
          data-testid="button-toggle-application-record-scope">
          {recordScope === "production" ? "Show them" : "Hide them"}
        </Button>
      </div>

      <Card data-testid="card-applications-table">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3" data-testid="applications-loading">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex gap-4 items-center">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-24" />
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center" role="alert" data-testid={denied ? "applications-denied" : "applications-unavailable"}>
              <FileText className="w-10 h-10 text-destructive" />
              <p className="text-sm font-medium">{denied ? "You do not have access to merchant applications" : "Merchant applications could not be loaded"}</p>
              <p className="text-xs text-muted-foreground">{denied ? "Ask an administrator if you need access." : "Check your connection and try again."}</p>
              {!denied && <Button variant="outline" className="min-h-11" onClick={() => refetch()} data-testid="button-retry-applications">Retry</Button>}
            </div>
          ) : applications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-16 gap-3 text-center text-muted-foreground" data-testid="empty-applications">
              <FileText className="w-10 h-10" />
              <p className="text-sm font-medium">No applications found</p>
              <p className="text-xs">
                {search || statusFilter !== "all"
                  ? "Change the search or status to see more."
                  : "An application appears here when a merchant starts one from the website or a link you sent."}
              </p>
            </div>
          ) : (
            <Table className="md:[&_td]:py-1.5">
              <TableHeader>
                <TableRow>
                  <TableHead>Business</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applications.map((app) => {
                  const businessName = app.legalBusinessName || app.dba || "Business name not recorded";
                  const contactName = [app.ownerFirstName, app.ownerLastName].filter(Boolean).join(" ") || "—";
                  const contactEmail = app.ownerEmail || app.businessEmail || "—";
                  return (
                    <TableRow
                      key={app.id}
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => selection.open(app)}
                      data-testid={`row-application-${app.id}`}
                    >
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="font-medium text-foreground" data-testid={`text-biz-name-${app.id}`}>{businessName}
                            <RecordClassBadge recordClass={(app as any).contactRecordClass} className="ml-2 align-middle" />
                          </p>
                          {app.vertical && (
                            <p className="text-xs text-muted-foreground">{app.vertical}</p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="text-sm" data-testid={`text-contact-name-${app.id}`}>{contactName}</p>
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <Mail className="w-3 h-3" />
                            {contactEmail}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(app.status)} data-testid={`badge-status-${app.id}`}>
                          {getStatusLabel(app.status)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm text-muted-foreground flex items-center gap-1" data-testid={`text-submitted-${app.id}`}>
                          <Calendar className="w-3 h-3" />
                          {app.submittedAt
                            ? formatDate(app.submittedAt)
                            : `Draft started ${formatDate(app.createdAt)}`}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="min-h-11"
                            aria-label={`Open the application from ${businessName}`}
                            onClick={(e) => { e.stopPropagation(); selection.open(app); }}
                            data-testid={`button-review-${app.id}`}
                          >
                            Open
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {!isError && total > LIST_PAGE_SIZE && (
            <div className="flex items-center justify-between gap-2 p-3" data-testid="pager-applications">
              <span className="text-xs text-muted-foreground">Page {listPage + 1} of {Math.ceil(total / LIST_PAGE_SIZE)}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="min-h-11" disabled={listPage <= 0} onClick={() => setListPage((p) => Math.max(0, p - 1))} data-testid="pager-applications-prev">Previous</Button>
                <Button variant="outline" size="sm" className="min-h-11" disabled={(listPage + 1) * LIST_PAGE_SIZE >= total} onClick={() => setListPage((p) => p + 1)} data-testid="pager-applications-next">Next</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </CrmPage>
  );
}

export default function MerchantApplicationsList() { return <MerchantApplicationsPanel />; }
