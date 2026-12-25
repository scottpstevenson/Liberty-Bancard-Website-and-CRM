import { useDeferredValue, useState } from "react";
import { Link } from "wouter";
import type { ConsentAuditLog } from "@shared/schema";
import { consentEventLabel } from "@shared/consent-event-label";
import { formatBusinessDateTime, NOT_RECORDED } from "@shared/crm-format";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { StaffTable } from "@/components/crm/StaffTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { countText, plainLabel } from "@/lib/plain-label";

type ConsentEntry = ConsentAuditLog & { contactName?: string | null };
type ConsentPage = { items: ConsentEntry[]; hasMore: boolean; totals: { optIns: number; optOuts: number; sms: number; email: number } };

const CHANNELS: Record<string, string> = { all: "All messages", sms: "Text message", email: "Email", phone: "Phone", voice: "Phone" };
const SOURCES: Record<string, string> = { manual_crm: "Recorded by staff in the CRM", campaign_unsubscribe: "Unsubscribe link in an email", website_form: "Website form", contactability_engine: "Checked before sending" };

export default function ConsentAudit() {
  const [channel, setChannel] = useState("all");
  const [action, setAction] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const contact = useDeferredValue(search.trim());
  const params = new URLSearchParams({ page: String(page), channel, action });
  if (contact) params.set("contact", contact);
  const { data, isLoading, isError, refetch } = useQuery<ConsentPage>({ queryKey: ["/api/consent-audit?" + params], staleTime: 0 });
  const items = data?.items ?? [];
  const filtered = channel !== "all" || action !== "all" || Boolean(contact);
  const reset = () => { setSearch(""); setChannel("all"); setAction("all"); setPage(0); };
  const totals: Array<[string, number | undefined, string, string]> = [
    ["Opt-ins", data?.totals.optIns, "text-total-opt-ins", "card-total-opt-ins"],
    ["Opt-outs", data?.totals.optOuts, "text-total-opt-outs", "card-total-opt-outs"],
    ["Text message opt-ins", data?.totals.sms, "text-sms-consents", "card-sms-consents"],
    ["Email opt-ins", data?.totals.email, "text-email-consents", "card-email-consents"],
  ];

  return (
    <div className="space-y-4" data-testid="consent-audit-page">
      <CrmPageHeader title="Consent history" titleTestId="text-page-title" description="Every time someone agreed to messages or asked for them to stop. Entries cannot be edited." />

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {totals.map(([label, value, testId, card]) => (
          <div key={testId} className="flex gap-1.5" data-testid={card}><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums" data-testid={testId}>{countText(value)}</dd></div>
        ))}
      </dl>

      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <div className="col-span-2 space-y-1 sm:w-64">
          <Label htmlFor="consent-contact">Contact</Label>
          <Input id="consent-contact" type="search" placeholder="Name, business or email" value={search} maxLength={100} onChange={(e) => { setPage(0); setSearch(e.target.value); }} className="min-h-11" data-testid="input-contact-search" />
        </div>
        <div className="min-w-0 space-y-1 sm:w-44">
          <Label htmlFor="consent-channel">Message type</Label>
          <Select value={channel} onValueChange={(v) => { setPage(0); setChannel(v); }}>
            <SelectTrigger id="consent-channel" className="min-h-11" data-testid="select-trigger-channel"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all" data-testid="select-item-channel-all">All types</SelectItem>
              <SelectItem value="sms" data-testid="select-item-channel-sms">Text message</SelectItem>
              <SelectItem value="email" data-testid="select-item-channel-email">Email</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1 sm:w-44">
          <Label htmlFor="consent-action">What happened</Label>
          <Select value={action} onValueChange={(v) => { setPage(0); setAction(v); }}>
            <SelectTrigger id="consent-action" className="min-h-11" data-testid="select-trigger-action"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all" data-testid="select-item-action-all">Everything</SelectItem>
              <SelectItem value="opt_in" data-testid="select-item-action-opt-in">Opt in</SelectItem>
              <SelectItem value="opt_out" data-testid="select-item-action-opt-out">Opt out</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {filtered && <Button variant="ghost" className="min-h-11" onClick={reset}>Clear filters</Button>}
      </div>

      {isLoading ? <div data-testid="consent-audit-loading"><CrmDataState state="loading" message="Loading consent history…" /></div>
        : isError ? <CrmDataState state="unavailable" message="Consent history could not be read. Do not assume anyone has or has not agreed. Try again." onRetry={() => void refetch()} />
        : items.length === 0 ? <div data-testid="text-no-results"><CrmDataState state={filtered ? "no-match" : "empty"} message={filtered ? "No entries match these filters. Clear them to see everything." : "Nothing recorded yet. An entry appears here when someone agrees to messages or opts out."} /></div>
        : <StaffTable data-testid="table-consent-audit" aria-label="Consent history">
          <TableHeader><TableRow>
            <TableHead>Contact</TableHead><TableHead>What happened</TableHead><TableHead>Message type</TableHead><TableHead>Where it came from</TableHead><TableHead>When</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {items.map((log) => (
              <TableRow key={log.id} data-testid={`row-consent-log-${log.id}`}>
                <TableCell data-testid={`text-contact-id-${log.id}`}>
                  {log.contactId ? <Link href={`/dashboard/contacts/${log.contactId}`} className="inline-flex min-h-6 items-center font-medium text-primary underline underline-offset-4 max-md:min-h-11">{log.contactName || "Open contact"}</Link> : NOT_RECORDED}
                </TableCell>
                <TableCell className="font-medium" data-testid={`badge-action-${log.id}`}>{consentEventLabel(log.action)}</TableCell>
                <TableCell data-testid={`badge-channel-${log.id}`}>{CHANNELS[log.channel] ?? plainLabel(log.channel)}</TableCell>
                <TableCell>
                  <span data-testid={`text-source-${log.id}`}>{SOURCES[log.source ?? ""] ?? plainLabel(log.source)}</span>
                  {(log.ipAddress || log.userAgent) && <details className="text-xs text-muted-foreground">
                    <summary className="flex min-h-6 cursor-pointer items-center underline underline-offset-4 max-md:min-h-11">Technical details</summary>
                    <p className="break-all" data-testid={`text-ip-${log.id}`}>Internet address: {log.ipAddress || NOT_RECORDED}</p>
                    <p className="break-all" data-testid={`text-ua-${log.id}`}>Browser: {log.userAgent || NOT_RECORDED}</p>
                  </details>}
                </TableCell>
                <TableCell data-testid={`text-datetime-${log.id}`}>{formatBusinessDateTime(log.createdAt, { empty: NOT_RECORDED })}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </StaffTable>}

      {!isError && (page > 0 || data?.hasMore) && <div className="flex items-center justify-between gap-2">
        <Button variant="outline" className="min-h-11" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
        <span role="status" className="text-sm text-muted-foreground">Page {page + 1}</span>
        <Button variant="outline" className="min-h-11" disabled={isLoading || !data?.hasMore} onClick={() => setPage(page + 1)}>Next</Button>
      </div>}
    </div>
  );
}
