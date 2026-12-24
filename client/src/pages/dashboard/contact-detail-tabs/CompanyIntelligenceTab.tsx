import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import type { Contact } from "@shared/schema";
import { plural } from "@shared/crm-format";
import { OwnershipHistory } from "@/components/crm/OwnershipHistory";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOwnedToast } from "@/hooks/use-owned-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { recordedEmail } from "@/lib/record-text";
import { Chip, LoadProblem, Panel, SectionLoading, type Tone, words } from "./shared";

interface EmailHealth {
  total: number; active: number; bounced: number; invalid: number; optedOut: number; roleBased: number;
  contacts: Array<{ id: number; email: string | null; emailStatus: string | null; firstName: string | null; lastName: string | null; companyName: string | null }>;
}

const BUYERS = { unified: "One buyer for every location", per_location: "Each location decides", unknown: "Not recorded" };
function WhoBuys({ contact }: { contact: Contact }) {
  const { toast } = useOwnedToast(), qc = useQueryClient();
  const stored = (contact as Contact & { managementType?: string | null }).managementType, value = stored && stored in BUYERS ? stored : "unknown";
  const save = useMutation({
    mutationFn: (managementType: string) => apiRequest("PATCH", `/api/contacts/${contact.id}/management-type`, { managementType }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["/api/contacts", contact.id] }); toast({ title: "Saved who buys" }); },
    onError: (error) => toast({ title: "Not saved", description: humanErrorMessage(error), variant: "destructive" }),
  });
  return (
    <Panel title="Who buys" note="Whether one person decides for every location, or each location decides for itself." testId="card-management-type">
      <Label htmlFor="contact-buyer" className="sr-only">Who buys</Label>
      <Select value={value} onValueChange={(next) => save.mutate(next)} disabled={save.isPending}>
        <SelectTrigger id="contact-buyer" className="h-11 w-full max-w-sm" data-testid="select-mgmt-type"><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(BUYERS).map(([option, label]) => <SelectItem key={option} value={option}>{label}</SelectItem>)}</SelectContent>
      </Select>
    </Panel>
  );
}

const EMAIL: Record<string, [string, Tone]> = { active: ["Works", "good"], bounced: ["Bounced", "bad"], invalid: ["Does not work", "bad"], "opted-out": ["Unsubscribed", "warn"], opted_out: ["Unsubscribed", "warn"], unsubscribed: ["Unsubscribed", "warn"], "role-based": ["Shared mailbox", "plain"], unvalidated: ["Not checked", "plain"], unknown: ["Not checked", "plain"] };
/** An address nobody has checked is "Not checked", never "works". */
const emailWords = (status: string | null): [string, Tone] => EMAIL[status ?? "unknown"] ?? [words(status) ?? "Not checked", "plain"];

function EmailByLocation({ contactId }: { contactId: number }) {
  const { data, isLoading, isError, refetch } = useQuery<EmailHealth>({ queryKey: [`/api/contacts/${contactId}/email-health`] });
  if (isLoading) return <SectionLoading label="Loading email addresses" />;
  if (isError || !data) return <LoadProblem what="Email addresses for these locations" onRetry={() => void refetch()} />;
  const counts = ([["active", data.active, "working"], ["bounced", data.bounced, "bounced"], ["invalid", data.invalid, "not working"], ["optedOut", data.optedOut, "unsubscribed"], ["roleBased", data.roleBased, "shared mailbox"]] as const).filter(([, count]) => count > 0);
  return (
    <Panel title="Email at each location" testId="card-email-health" note={counts.length ? <>{plural(data.contacts.length, "address", "addresses")}: {counts.map(([key, count, label], index) => <span key={key} data-testid={`email-health-${key}`}>{index ? ", " : ""}{count.toLocaleString("en-US")} {label}</span>)}</> : undefined}>
      {!data.contacts.length ? <p className="text-sm text-muted-foreground">No locations are linked to this contact.</p>
        : <ul className="divide-y text-sm">{data.contacts.map(person => {
          const [label, tone] = emailWords(person.emailStatus), email = recordedEmail(person.email);
          return <li key={person.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5" data-testid={`location-row-${person.id}`}>
            <div className="min-w-0"><Link href={`/dashboard/contacts/${person.id}`} className="-my-3 inline-block break-words py-3 font-medium underline-offset-4 hover:underline">{person.companyName || [person.firstName, person.lastName].filter(Boolean).join(" ") || "Name not recorded"}</Link>
              <p className="break-all text-muted-foreground">{email ?? "No email address recorded"}</p></div>
            {email && <span data-testid={`location-email-status-${person.id}`}><Chip tone={tone}>{label}</Chip></span>}
          </li>;
        })}</ul>}
    </Panel>
  );
}

export function CompanyIntelligenceTab({ contact }: { contact: Contact }) {
  return (
    <div className="space-y-4" data-testid="company-intelligence-content">
      <WhoBuys contact={contact} />
      <EmailByLocation contactId={contact.id} />
      <OwnershipHistory entity="contact" entityId={contact.id} />
    </div>
  );
}
