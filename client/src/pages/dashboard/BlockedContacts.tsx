import { humanErrorMessage } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { ReadProblem } from "@/components/crm/ReadAge";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  Download, Loader2, ShieldX, Search,
} from "lucide-react";
import { Link } from "wouter";

// ── Types ────────────────────────────────────────────────────────────────────

interface BlockedContact {
  id: number;
  first_name: string | null;
  last_name: string | null;
  email: string;
  phone: string | null;
  email_status: string | null;
  sms_status: string | null;
  do_not_contact: boolean;
  do_not_auto_contact: boolean;
  dnc_reason: string | null;
  suppression_reason: string | null;
  created_at: string;
}

interface BlockedContactsResult {
  total: number;
  page: number;
  limit: number;
  data: BlockedContact[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function EmailStatusBadge({ status }: { status: string | null }) {
  if (!status) return <span className="text-xs text-muted-foreground">Not recorded</span>;
  if (status === "active") return <span className="text-xs text-muted-foreground">Working</span>;
  const map: Record<string, string> = {
    bounced: "Bounced",
    invalid: "Not a working address",
    unsafe: "Risky address",
    opted_out: "Opted out",
    unvalidated: "Not checked",
  };
  return (
    <Badge variant="outline" className="text-xs">
      {map[status] ?? plainLabel(status)}
    </Badge>
  );
}

const EMAIL_STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "bounced",   label: "Bounced" },
  { value: "invalid",   label: "Not a working address" },
  { value: "unsafe",    label: "Risky address" },
  { value: "opted_out", label: "Opted out" },
];

const DNC_OPTIONS = [
  { value: "all",   label: "All" },
  { value: "true",  label: "Marked do not contact" },
  { value: "false", label: "Blocked for another reason" },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function BlockedContacts() {
  const { user } = useAuth();
  const { toast } = useToast();

  const isAdminOrManager = user?.role === "admin" || user?.role === "manager";

  const [emailStatus, setEmailStatus] = useState<string>("all");
  const [doNotContact, setDoNotContact] = useState<string>("all");
  const [reason, setReason] = useState<string>("");
  const [reasonInput, setReasonInput] = useState<string>("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const params = new URLSearchParams();
  if (emailStatus !== "all") params.set("emailStatus", emailStatus);
  if (doNotContact !== "all") params.set("doNotContact", doNotContact);
  if (reason) params.set("reason", reason);
  params.set("page", String(page));
  params.set("limit", "50");

  const { data, isLoading, isError, error, refetch } = useQuery<BlockedContactsResult>({
    queryKey: ["/api/contacts/blocked", emailStatus, doNotContact, reason, page],
    queryFn: () =>
      apiRequest("GET", `/api/contacts/blocked?${params.toString()}`).then((r) => r.json()),
  });

  const totalPages = data ? Math.ceil(data.total / data.limit) : 1;

  function applyReasonSearch() {
    setReason(reasonInput.trim());
    setPage(1);
  }

  async function handleExport() {
    if (!isAdminOrManager) return;
    setExporting(true);
    try {
      const exportParams = new URLSearchParams();
      if (emailStatus !== "all") exportParams.set("emailStatus", emailStatus);
      if (doNotContact !== "all") exportParams.set("doNotContact", doNotContact);
      if (reason) exportParams.set("reason", reason);

      const res = await fetch(`/api/contacts/blocked/export-csv?${exportParams.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Export failed" }));
        throw new Error(err.message || "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const date = new Date().toISOString().split("T")[0];
      const a = document.createElement("a");
      a.href = url;
      a.download = `blocked-contacts-${date}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "File downloaded", description: "Check your downloads folder." });
    } catch (err: any) {
      toast({ title: "File not downloaded", description: humanErrorMessage(err), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
      <PageHeader
        title="Blocked Contacts"
        subtitle="People outreach never contacts, and why."
      />

      {/* ── Filters ── */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 items-end gap-3 sm:flex sm:flex-wrap">
            {/* Email status filter */}
            <div className="space-y-1">
              <Label htmlFor="blocked-email-status">Email address</Label>
              <Select
                value={emailStatus}
                onValueChange={(v) => { setEmailStatus(v); setPage(1); }}
              >
                <SelectTrigger id="blocked-email-status" className="w-full sm:w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMAIL_STATUS_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* DNC filter */}
            <div className="space-y-1">
              <Label htmlFor="blocked-dnc">Do not contact</Label>
              <Select
                value={doNotContact}
                onValueChange={(v) => { setDoNotContact(v); setPage(1); }}
              >
                <SelectTrigger id="blocked-dnc" className="w-full sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DNC_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Reason search */}
            <div className="space-y-1">
              <Label htmlFor="blocked-reason">Reason</Label>
              <div className="flex items-center gap-1">
                <Input
                  id="blocked-reason"
                  className="w-full sm:w-52"
                  placeholder="For example, asked to stop"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && applyReasonSearch()}
                />
                <Button variant="outline" onClick={applyReasonSearch}>
                  <Search className="mr-1 h-4 w-4" aria-hidden />Search
                </Button>
              </div>
            </div>

            {/* Export button — admin/manager only */}
            {isAdminOrManager && (
              <div className="sm:ml-auto">
                <Button
                  variant="outline"
                  className="w-full gap-2 sm:w-auto"
                  onClick={handleExport}
                  disabled={exporting}
                  data-testid="button-export-blocked-contacts"
                >
                  {exporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Download list
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Results table ── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <ShieldX className="h-4 w-4 text-muted-foreground" aria-hidden />
            {data ? plural(data.total, "blocked contact") : isLoading ? "Loading…" : "Blocked contacts"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center gap-2 py-8 text-muted-foreground text-sm justify-center">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : isError || !data ? (
            <ReadProblem error={error} subject="The blocked contacts" onRetry={() => void refetch()} testId="blocked-contacts-problem" />
          ) : data.data.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              {emailStatus !== "all" || doNotContact !== "all" || reason ? "Nobody matches these filters. Clear one to see more." : "Nobody is blocked. People who opt out or whose email bounces show here."}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-muted-foreground text-xs">
                      <th className="text-left py-2 pr-3 font-medium">Contact</th>
                      <th className="text-left py-2 pr-3 font-medium">Email</th>
                      <th className="text-left py-2 pr-3 font-medium">Email address is</th>
                      <th className="text-left py-2 pr-3 font-medium">Do not contact</th>
                      <th className="text-left py-2 pr-3 font-medium">Reason</th>
                      <th className="text-left py-2 font-medium">Added</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.data.map((c) => {
                      const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || "Name not recorded";
                      const code = c.dnc_reason || c.suppression_reason;
                      // Stored reasons are either a short code or a sentence someone typed; only codes need rewording.
                      const blockedReason = !code ? "Not recorded" : /\s/.test(code) ? code : plainLabel(code);
                      return (
                        <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2 pr-3">
                            <Link href={`/dashboard/contacts/${c.id}`} className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline lg:min-h-0">
                              {name}
                            </Link>
                          </td>
                          <td className="py-2 pr-3 break-all">
                            {c.email}
                          </td>
                          <td className="py-2 pr-3">
                            <EmailStatusBadge status={c.email_status} />
                          </td>
                          <td className="py-2 pr-3">
                            {c.do_not_contact ? (
                              <Badge variant="destructive" className="text-xs">Do not contact</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">No</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-muted-foreground">
                            {blockedReason}
                          </td>
                          <td className="py-2 text-xs text-muted-foreground">
                            {c.created_at
                              ? formatBusinessDate(c.created_at)
                              : "Not recorded"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 text-sm text-muted-foreground">
                <div className="flex items-center gap-1 text-xs">
                  Outreach never contacts these people.
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                  >
                    Previous
                  </Button>
                  <span>Page {page} of {totalPages}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
