import { leadNextStep } from "@/lib/lead-next-step";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowRight, Mail, Pen, Settings } from "lucide-react";
import { formatRate } from "@shared/crm-format";
import { ReadAge } from "@/components/crm/ReadAge";
import { ScopedMetricStrip } from "@/components/crm/CrmPresentation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReadStatus } from "@/components/ui/data-state";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { describeReadError, humanErrorMessage } from "@/lib/api-error";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { OutreachSection, OutreachStatus } from "@/types/outreach-status";
export type { OutreachStatus } from "@/types/outreach-status";

const SIGNATURE_FIELDS: Record<string, string> = { name: "Name", title: "Job title", phone: "Phone", email: "Email", calendlyLink: "Booking link" };

interface SignatureData {
  signature: { name: string; title: string; phone: string; email: string; calendlyLink?: string };
  html: string;
}

/**
 * Outreach Command — narrowed to read-only pipeline visibility.
 *
 * Task #1963: import/Cordata import, enrichment/classification, GHL sync
 * (both directions), worker start/stop, daily-outreach execution, and
 * hot-lead bulk enrollment all moved out of this page. Each capability now
 * lives with its real owner:
 *   - Imports              → Lead Ops (Imports tab)
 *   - Enrichment/Promotion → Lead Ops (Businesses tab)
 *   - GHL sync             → GHL Integration
 * Signatures are kept here because campaign-engine.ts reads them on the
 * live "sales" send path.
 */
export default function OutreachCommand() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("overview");
  const [editingSig, setEditingSig] = useState<string | null>(null);
  const [discardingSig, setDiscardingSig] = useState(false);
  const [sigForm, setSigForm] = useState({ name: "", title: "", phone: "", email: "", calendlyLink: "" });

  // The server answers with its last good counts and refreshes them behind the scenes; ask again soon only while a group is on its way.
  const { data: status, isPending: isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useCrmQuery<OutreachStatus>({
    queryKey: ["/api/outreach/status"],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => Object.values(query.state.data?.sections ?? {}).some((section) => section.status === "preparing" || section.status === "refreshing") ? 5_000 : false,
  });

  const { data: signatures, isLoading: signaturesLoading, isError: signaturesError, refetch: refetchSignatures } = useCrmQuery<Record<string, SignatureData>>({
    queryKey: ["/api/email-signatures"],
  });

  const saveSignatureMutation = useMutation({
    mutationFn: ({ type, data }: { type: string; data: any }) => apiRequest("PUT", `/api/email-signatures/${type}`, data),
    onSuccess: () => { toast({ title: "Signature saved" }); queryClient.invalidateQueries({ queryKey: ["/api/email-signatures"] }); setEditingSig(null); },
    onError: (err: Error) => toast({ title: "Signature not saved", description: `${humanErrorMessage(err)} The form is still open with your edits.`, variant: "destructive" }),
  });

  if (!status) {
    const readStatus = <ReadStatus query={{ data: status, isLoading, isError, refetch, isFetching, dataUpdatedAt }} source="Delivery pipeline" scope="Everything you can see" />;
    if (isLoading) {
      return (
        <div className="space-y-4">{readStatus}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        </div>
      );
    }
    const denied = describeReadError(error).kind === "no_access";
    return (
      <div className="space-y-3 rounded-lg border border-destructive/30 p-4" role="alert" data-testid="outreach-status-unavailable">
        <h2 className="font-semibold">{denied ? "Pipeline counts are not available for your role" : "Pipeline counts could not be loaded"}</h2>
        <p className="text-sm text-muted-foreground">
          {denied ? "Ask an administrator if you need these counts." : describeReadError(error, "Pipeline counts").message}
        </p>
        {!denied && readStatus}
      </div>
    );
  }

  const { entities, prospects, contacts, deals, sections } = status;
  const groups = Object.values(sections);

  return (
    <div className="space-y-4" data-testid="outreach-command-center">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">Pipeline counts</h2>
        <ReadAge testId="outreach-status-scope" asOf={status.asOf} failed={isError || groups.some((group) => group.status === "stale")}
          refreshing={isFetching || groups.some((group) => group.status === "refreshing" || group.status === "preparing")} onRefresh={() => void refetch()} />
      </div>

      <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-1 text-sm" aria-label="Where to manage the pipeline" data-testid="card-pipeline-owners">
        <span className="text-muted-foreground">Where to manage the pipeline</span>
        {([["/dashboard/lead-ops?tab=imports", "Imports", "link-owner-imports"],
          ["/dashboard/lead-ops?tab=businesses", "Enrichment and new contacts", "link-owner-enrichment"],
          ["/dashboard/ghl-integration", "GoHighLevel sync", "link-owner-ghl"]] as const).map(([href, label, testId]) => (
          <Link key={href} href={href} data-testid={testId} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline md:min-h-9">
            {label}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ))}
      </nav>

      <ScopedMetricStrip scopeId="crm-contacts-and-deals" sourceLabel="Contacts and deals count every unarchived record, for all owners. Totals on pages that show one kind of record will differ.">
        <StatCard value={contacts?.total} label="Contacts" testId="card-contacts" section={sections.contacts} />
        <StatCard value={deals?.openSalesProduction} label="Open sales deals" testId="card-open-deals" section={sections.deals} />
        <StatCard value={deals?.total} label="All deals" testId="card-deals" section={sections.deals} />
        <StatCard value={prospects?.total} label="Prospects" testId="card-prospects" section={sections.prospects} />
        <StatCard value={status.activeCampaigns} label="Active campaigns" testId="card-active-campaigns" section={sections.campaigns} />
      </ScopedMetricStrip>
      <ScopedMetricStrip scopeId="sunbiz-source-entities" sourceLabel="Florida registry businesses are imported leads. They become contacts only after someone reviews and adds them.">
        <StatCard value={entities?.total} label="Florida registry businesses" testId="card-total-entities" section={sections.registry} />
        <StatCard value={entities?.classified} label="With an industry" testId="card-classified" section={sections.registry} />
        <StatCard value={entities?.withEmail} label="With email" testId="card-with-email" section={sections.registry} />
        <StatCard value={entities?.withPhone} label="With phone" testId="card-with-phone" section={sections.registry} />
        <StatCard value={entities?.pendingPromotion} label="Ready to add to contacts" testId="card-ready-to-promote" section={sections.registry} />
      </ScopedMetricStrip>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <PageTabsRow label="Outreach counts view" value={activeTab} onChange={setActiveTab} tabs={[
          { value: "overview", label: "Pipeline", testId: "tab-overview" },
          { value: "outreach-sources", label: "Messages by source", testId: "tab-outreach-sources" },
          { value: "signatures", label: "Signatures", testId: "tab-signatures" },
        ]} />

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Group title="Florida registry" section={sections.registry} rows={[
              [leadNextStep("hot"), entities?.hot], [leadNextStep("warm"), entities?.warm], [leadNextStep("cold"), entities?.cold], [leadNextStep("unqualified"), entities?.unqualified],
              ["Enriched", entities?.enriched], ["Waiting for enrichment", entities?.pending]]} />
            <Group title="Prospects" section={sections.prospects} rows={[
              ["With email", prospects?.withEmail], ["Qualified (A or B)", prospects?.qualified], ["Converted to contacts", prospects?.converted]]} />
            <Group title="Contacts" section={sections.contacts} rows={[
              ["From the Florida registry", contacts?.fromSunbiz], ["New leads", contacts?.newLeads], ["In GoHighLevel", contacts?.syncedToGhl]]} />
            <Group title="Deals" section={sections.deals} rows={[
              ["From the Florida registry", deals?.fromSunbiz], ["New lead", deals?.newLead], ["Contacted", deals?.contacted], ["Qualified", deals?.qualified], ["Won", deals?.won]]} />
          </div>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Florida registry businesses by industry</CardTitle></CardHeader>
            <CardContent>
              {status.verticalBreakdown && Object.keys(status.verticalBreakdown).length === 0 ? <p className="text-sm text-muted-foreground">No registry business has an industry yet.</p> : status.verticalBreakdown ? (
                <ul className="flex flex-wrap gap-2">
                  {Object.entries(status.verticalBreakdown).sort((a, b) => b[1] - a[1]).map(([name, count]) => (
                    <li key={name} className="rounded-md border px-2 py-1 text-xs" data-testid={`badge-vertical-${name.toLowerCase().replace(/\s+/g, "-")}`}>{plainLabel(name)}: {count.toLocaleString()}</li>
                  ))}
                </ul>
              ) : <Missing section={sections.registry} />}
            </CardContent>
          </Card>

          <Card data-testid="card-source-breakdown">
            <CardHeader className="pb-2"><CardTitle className="text-sm">Contacts by source</CardTitle></CardHeader>
            <CardContent>
              {!status.sourceBreakdown ? <Missing section={sections.contacts} />
                : status.sourceBreakdown.length === 0 ? <p className="text-sm text-muted-foreground">No contacts yet.</p>
                : <CountTable heads={["Source", "Contacts", "Deals", "Contacts with a deal"]} rows={status.sourceBreakdown.map((row) => ({
                    key: row.source, testId: `source-row-${row.source}`,
                    cells: [plainLabel(row.source), countText(row.contactCount), countText(row.dealCount), formatRate(row.dealCount, row.contactCount)],
                  }))} />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="outreach-sources" className="space-y-4" data-testid="tab-content-outreach-sources">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Outgoing messages by source, last 90 days</CardTitle></CardHeader>
            <CardContent>
              {status.commEventsUnavailable ? <div data-testid="comm-events-unavailable"><Missing section={sections.messages} /></div>
                : !status.commEventSourceBreakdown?.length ? <p className="text-sm text-muted-foreground">No outgoing messages in the last 90 days.</p>
                : <CountTable heads={["Source", "Email", "Text", "Call", "Total"]} rows={status.commEventSourceBreakdown.map((row) => ({
                    key: row.source, testId: `comm-source-row-${row.source}`,
                    cells: [plainLabel(row.source), countText(row.emailCount), countText(row.smsCount), countText(row.callCount), countText(row.total)],
                  }))} />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="signatures" className="space-y-4">
          <Alert data-testid="alert-signatures-live">
            <Mail className="h-4 w-4" />
            <AlertDescription>
              This signature is added to the end of campaign emails. A change applies to emails sent after you save it. Saving sends nothing.
            </AlertDescription>
          </Alert>
          {signaturesLoading && <p className="text-sm text-muted-foreground" data-testid="signatures-loading">Loading signatures…</p>}
          {signaturesError && (
            <div role="alert" className="rounded-md border border-destructive/40 p-3 text-sm" data-testid="signatures-unavailable">
              <p className="font-medium">Signatures could not be loaded.</p>
              <p className="text-muted-foreground">The saved signatures are unchanged.</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => refetchSignatures()} data-testid="button-retry-signatures">Retry</Button>
            </div>
          )}
          {signatures && Object.entries(signatures).map(([type, data]) => (
            <Card key={type}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg flex items-center gap-2 capitalize"><Pen className="w-5 h-5" /> {type} signature</CardTitle>
                  <Button variant="outline" size="sm" className="min-h-11 gap-1 md:min-h-9" aria-label={`Edit ${type} signature`} onClick={() => { saveSignatureMutation.reset(); setEditingSig(type); setSigForm({ name: data.signature.name, title: data.signature.title, phone: data.signature.phone, email: data.signature.email, calendlyLink: data.signature.calendlyLink || "" }); }} data-testid={`button-edit-sig-${type}`}>
                    <Settings className="w-3 h-3" /> Edit
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="border rounded-lg p-4 bg-white dark:bg-gray-950" data-testid={`sig-preview-${type}`}>
                  <div dangerouslySetInnerHTML={{ __html: data.html }} />
                </div>
              </CardContent>
            </Card>
          ))}

          {editingSig && (
            <Dialog open={!!editingSig} onOpenChange={() => {
              const saved = signatures?.[editingSig]?.signature as Record<string, string> | undefined;
              if (saved && Object.entries(sigForm).some(([field, value]) => value !== (saved[field] ?? ""))) setDiscardingSig(true); else setEditingSig(null);
            }}>
              <DialogContent data-testid="dialog-edit-signature">
                <DialogHeader><DialogTitle>Edit {editingSig} signature</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  {["name", "title", "phone", "email", "calendlyLink"].map(field => (
                    <div key={field} className="space-y-1">
                      <Label htmlFor={`sig-${field}`}>{SIGNATURE_FIELDS[field]}</Label>
                      <Input id={`sig-${field}`} type={field === "email" ? "email" : field === "phone" ? "tel" : field === "calendlyLink" ? "url" : "text"} value={(sigForm as any)[field]} onChange={e => setSigForm(p => ({ ...p, [field]: e.target.value }))} data-testid={`input-sig-${field}`} />
                    </div>
                  ))}
                  <Button onClick={() => saveSignatureMutation.mutate({ type: editingSig, data: sigForm })} disabled={saveSignatureMutation.isPending} className="min-h-11 w-full" data-testid="button-save-signature">
                    {saveSignatureMutation.isPending ? "Saving…" : "Save signature"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
          <ConfirmDialog open={discardingSig} title="Discard your changes?" description="What you typed has not been saved." confirmLabel="Discard" cancelLabel="Keep editing" destructive
            onConfirm={() => { setDiscardingSig(false); setEditingSig(null); }} onClose={() => setDiscardingSig(false)} testId="dialog-discard-signature" />
        </TabsContent>
      </Tabs>
    </div>
  );
}

const missingText = (section: OutreachSection) => section.status === "unavailable" ? "Could not be read. Trying again." : "Counting now";
function Missing({ section }: { section: OutreachSection }) {
  return <p className="text-sm text-muted-foreground" role="status">{missingText(section)}</p>;
}

function StatCard({ value, label, testId, section }: { value: number | null | undefined; label: string; testId: string; section: OutreachSection }) {
  const known = typeof value === "number";
  return (
    <div className="rounded-lg border bg-card px-3 py-2" data-testid={testId}>
      <p className="text-xl font-semibold tabular-nums">{countText(value)}</p>
      <p className="text-xs text-muted-foreground">{label}{!known && <span className="block">{missingText(section)}</span>}</p>
    </div>
  );
}

function Group({ title, section, rows }: { title: string; section: OutreachSection; rows: Array<[string, number | null | undefined]> }) {
  const unread = rows.every(([, value]) => typeof value !== "number");
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent>
        {unread ? <Missing section={section} /> : (
          <dl className="space-y-1 text-sm">{rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums">{countText(value)}</dd></div>
          ))}</dl>
        )}
      </CardContent>
    </Card>
  );
}

function CountTable({ heads, rows }: { heads: string[]; rows: Array<{ key: string; testId: string; cells: string[] }> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-xs text-muted-foreground">{heads.map((head, i) => <th key={head} scope="col" className={`py-2 font-medium ${i ? "pl-3 text-right" : "text-left"}`}>{head}</th>)}</tr></thead>
        <tbody>{rows.map((row) => (
          <tr key={row.key} className="border-b last:border-0" data-testid={row.testId}>
            {row.cells.map((cell, i) => <td key={i} className={`py-2 ${i ? "pl-3 text-right tabular-nums" : "break-words"}`}>{cell}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
