import { useState } from "react";
import { Link } from "wouter";
import { formatBusinessDate, formatPhone, plural } from "@shared/crm-format";
import type { PartnerOrganization } from "@shared/schema";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useOperationsRequest, useOperationsScopeReset } from "@/hooks/use-operations-request";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-header";
import { OrganizationRecord } from "@/components/partner/OrganizationRecord";
import { CrmDataState } from "./CrmPresentation";
import { PartnerAssociationFields } from "./PartnerAssociationFields";
import { PartnerCommissionLedger, type OrganizationCommission } from "./PartnerCommissionLedger";

type Workspace = {
  org: { id: number; name: string; slug: string; commissionRate: number | null };
  people: Array<{ id: number; contactName: string | null; partnerLabel: string; agreementDate: string | null; companyId: number | null; companyName: string | null; portalVisible: boolean; version: number }>;
  applications: Array<{ id: string; partnerId: number; path: string; reviewStatus: string }>;
  contacts: Array<{ id: number; companyName: string | null; firstName: string; lastName: string }>;
  deals: Array<{ id: number; name: string; stage: string; companyName: string | null; companyId: number | null; contactId: number | null }>;
  recruitment: Array<{ id: number; name: string; stage: string }>;
  referrals: Array<{ id: number; merchantName: string; partnerName: string; status: string }>;
  commission: OrganizationCommission;
  portalAccess: Array<{ id: number; firstName: string; lastName: string; status: string; role: string }>;
};
const words = (value: string) => { const text = value.replaceAll("_", " "); return text.charAt(0).toUpperCase() + text.slice(1); };
const link = "underline underline-offset-2";

function Section({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">{title}{count > 0 && <span className="ml-2 font-normal text-muted-foreground">{count}</span>}</h2>
      {count ? <ul className="divide-y text-sm">{children}</ul> : <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}
const row = "flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2";

/** One partner organization as a page: /dashboard/partner-orgs?org=<id>. `actions` are the administrator's controls. */
export function PartnerWorkspace({ org, actions }: { org: PartnerOrganization; actions: React.ReactNode }) {
  const id = org.id, { toast } = useToast(), request = useOperationsRequest();
  const [before, setBefore] = useState<number | null>(null), [busy, setBusy] = useState(false);
  useOperationsScopeReset(() => { setBusy(false); setBefore(null); });
  const path = `/api/operations/partners/${id}/workspace` + (before ? `?commissionBefore=${before}` : "");
  const query = useCrmQuery<Workspace>({ queryKey: [path] }), data = query.data;

  async function run(work: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true);
    try { await work(); await queryClient.invalidateQueries({ queryKey: [path] }); toast({ title: done }); return true; }
    catch (error) { toast({ title: failed, description: plainError(error), variant: "destructive" }); return false; }
    finally { setBusy(false); }
  }
  const person = (partnerId: number) => { const p = data?.people.find((x) => x.id === partnerId); return p?.contactName || p?.partnerLabel || "Partner"; };

  return (
    <div className="space-y-4" data-testid="partner-workspace">
      <Link href="/dashboard/partner-orgs" className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">All partner organizations</Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><PageTitle className="text-2xl font-bold" data-testid="text-page-title">{org.name}</PageTitle>
          <p className="text-sm text-muted-foreground">{[org.contactName, org.email, org.phone && formatPhone(org.phone)].filter(Boolean).join(", ") || "No contact details recorded"}</p></div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </header>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 text-sm lg:grid-cols-4">
        <div><dt className="text-muted-foreground">Status</dt><dd className="font-medium">{words(org.status ?? "active")}</dd></div>
        <div><dt className="text-muted-foreground">Agreed commission</dt><dd className="font-medium">{org.commissionRate == null ? "Not recorded" : `${org.commissionRate}%`}</dd></div>
        <div><dt className="text-muted-foreground">Partner portal</dt><dd><a className={link} href={`/partner-login?org=${encodeURIComponent(org.slug)}`} target="_blank" rel="noopener noreferrer">Open sign-in page</a></dd></div>
        <div><dt className="text-muted-foreground">Public page</dt><dd><a className={link} href={`/partner/${encodeURIComponent(org.slug)}`} target="_blank" rel="noopener noreferrer" data-testid={`link-portal-${id}`}>Open public page</a></dd></div>
      </dl>
      <OrganizationRecord org={org} />
      {query.isError ? <CrmDataState state="unavailable" message="This partner's records could not be loaded." onRetry={() => void query.refetch()} />
        : !data ? <CrmDataState state="loading" message="Loading this partner's records…" /> : <>
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Section title="Merchant deals" count={data.deals.length} empty="No merchant deals are linked to this partner.">
            {data.deals.map((d) => <li key={d.id} className={row}><Link className={link} href={`/dashboard/pipeline?id=${d.id}`}>{d.companyName || data.contacts.find((c) => c.id === d.contactId)?.companyName || d.name}</Link><span className="text-muted-foreground">{d.stage}</span></li>)}
          </Section>
          <Section title="Referred contacts" count={data.contacts.length} empty="No contacts are linked to this partner.">
            {data.contacts.map((c) => <li key={c.id} className={row}><Link className={link} href={`/dashboard/contacts/${c.id}`}>{c.companyName || `${c.firstName} ${c.lastName}`.trim()}</Link><span className="text-muted-foreground">{c.companyName ? `${c.firstName} ${c.lastName}`.trim() : ""}</span></li>)}
          </Section>
          <Section title="Referrals" count={data.referrals.length} empty="No referrals from this partner's people.">
            {data.referrals.map((r) => <li key={r.id} className={row}><span>{r.merchantName}<span className="block text-muted-foreground">From {r.partnerName || "a partner contact"}</span></span><span className="text-muted-foreground">{words(r.status)}</span></li>)}
          </Section>
          <Section title="Partner recruitment" count={data.recruitment.length} empty="No recruitment records are linked to this partner.">
            {data.recruitment.map((d) => <li key={d.id} className={row}><Link className={link} href={`/dashboard/partner-recruitment?opportunityId=${d.id}`} data-testid={`link-recruitment-${d.id}`}>{d.name}</Link><span className="text-muted-foreground">{d.stage}</span></li>)}
          </Section>
        </div>
        <PartnerCommissionLedger data={data.commission} onOlder={setBefore} onLatest={() => setBefore(null)} older={!!before} />
        <Section title="People" count={data.people.length} empty="No people are linked to this organization yet. Sharing an email address does not link them.">
          {data.people.map((p) => <li key={p.id} className={row}>
            <span><span className="font-medium">{p.contactName || p.partnerLabel}</span><span className="block text-muted-foreground">{p.companyName ? `${p.companyName}. ` : ""}Agreement {p.agreementDate ? formatBusinessDate(p.agreementDate) : "date not recorded"}. {p.portalVisible ? "Shown in the partner portal." : "Seen by staff only."}</span></span>
            <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void run(() => request("PATCH", `/api/operations/partners/${id}/people/${p.id}/visibility`, { expectedVersion: p.version, portalVisible: !p.portalVisible }), p.portalVisible ? "Hidden from the portal" : "Shown in the portal", "Sharing not changed")}>{p.portalVisible ? "Hide from portal" : "Show in portal"}</Button>
          </li>)}
        </Section>
        <details className="rounded-lg border bg-card p-4 text-sm"><summary className="flex min-h-11 cursor-pointer items-center font-medium">Link a person to this organization</summary>
          <form className="mt-3 grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget, f = new FormData(form); void run(() => request("POST", `/api/operations/partners/${id}/people`, { partnerId: Number(f.get("partnerId")), companyId: f.get("companyId") ? Number(f.get("companyId")) : null, portalVisible: f.get("portalVisible") === "on" }), "Person linked", "Person not linked").then((ok) => { if (ok) form.reset(); }); }}>
            <PartnerAssociationFields orgId={id} />
            <label className="flex min-h-11 items-center gap-2 sm:col-span-2"><input name="portalVisible" type="checkbox" className="h-5 w-5" />Show their name, agreement date and application status in the partner portal</label>
            <div className="sm:col-span-2"><Button className="min-h-11" disabled={busy}>Link person</Button><p className="mt-2 text-xs text-muted-foreground">This does not give them a sign-in or change any commission.</p></div>
          </form>
        </details>
        {data.applications.length > 0 && <Section title="Applications" count={data.applications.length} empty="">
          {data.applications.map((a) => <li key={a.id} className={row}><span>{person(a.partnerId)}</span><span className="text-muted-foreground">{words(a.path)}, {words(a.reviewStatus).toLowerCase()}</span></li>)}
        </Section>}
        <Section title="Portal sign-ins" count={data.portalAccess.length} empty="Nobody can sign in to the partner portal yet.">
          {data.portalAccess.map((p) => <li key={p.id} className={row}><span>{`${p.firstName} ${p.lastName ?? ""}`.trim()}<span className="text-muted-foreground">, {p.role === "admin" ? "manages the team" : "team member"}</span></span><Badge variant={p.status === "active" ? "secondary" : "outline"}>{words(p.status)}</Badge></li>)}
        </Section>
        <p className="text-xs text-muted-foreground">{plural(data.contacts.length, "contact")} and {plural(data.deals.length, "deal")}. Test and archived records are left out.</p>
      </>}
    </div>
  );
}
