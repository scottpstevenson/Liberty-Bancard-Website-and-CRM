import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { holdsCommission, partnerTypeLabel } from "@shared/partner-types";
import type { PartnerOrganization } from "@shared/schema";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { partnerCommission, partnerName, type PartnerRow } from "./PartnerRecord";

type Change = { partnerId: number | "new" | null; commissionPercent?: number };
/** The server's answer when the two records disagree on the commission. */
function commissionChoice(error: unknown): { partner: number | null; organization: number | null } | null {
  try { const body = JSON.parse((error as Error).message.replace(/^\d{3}:\s*/, "")); return body.code === "CHOOSE_COMMISSION" ? body : null; } catch { return null; }
}
const select = "min-h-11 w-full rounded-md border bg-background px-3 text-sm";

/**
 * Which partner record this organization belongs to. Staff choose it; nothing is matched by email address. Once connected,
 * the record holds the only commission, and the organization's people see that partner's referrals and earnings in the portal.
 */
export function OrganizationRecord({ org }: { org: PartnerOrganization }) {
  const { toast } = useToast();
  const partners = useCrmQuery<PartnerRow[]>({ queryKey: ["/api/partners", "referral-pipeline"] });
  const [choice, setChoice] = useState(""), [commission, setCommission] = useState(""), [disconnecting, setDisconnecting] = useState(false);
  const save = useMutation({
    mutationFn: async (change: Change) => (await apiRequest("PUT", `/api/partner-orgs/${org.id}/partner-record`, change)).json(),
    onSuccess: (_, change) => {
      toast({ title: change.partnerId === null ? "Disconnected" : "Partner record connected" });
      setChoice(""); setCommission(""); setDisconnecting(false);
      void queryClient.invalidateQueries({ predicate: q => /^\/api\/(partner|operations\/partners)/.test(String(q.queryKey[0])) });
    },
  });
  const connected = org.partnerId ? partners.data?.find(p => p.id === org.partnerId) : undefined;
  const archived = !!org.archivedAt;
  if (org.partnerId) return <section className="space-y-2 rounded-lg border bg-card p-4 text-sm" data-testid="organization-partner-record">
    <h2 className="text-base font-semibold">Partner record</h2>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p><Link className="font-medium underline underline-offset-2" href={`/dashboard/referral-program?partner=${org.partnerId}`}>{connected ? partnerName(connected) : "Open the partner record"}</Link>
        {connected && <span className="block text-muted-foreground">{partnerTypeLabel(connected.partnerType)}, commission {partnerCommission(connected)}{connected.commissionPercent == null ? "" : " of the gross residual on its merchants, before costs"}. Change either on the partner record.</span>}</p>
      {!archived && <Button variant="outline" className="min-h-11" onClick={() => { save.reset(); setDisconnecting(true); }}>Disconnect</Button>}
    </div>
    <ConfirmDialog open={disconnecting} title="Disconnect this partner record?" description={`People who sign in for ${org.name} stop seeing this partner's referrals and earnings. The agreed commission stays the same on both records.`}
      confirmLabel="Disconnect" busy={save.isPending} problem={save.isError ? plainError(save.error) : undefined} onConfirm={() => save.mutate({ partnerId: null })} onClose={() => setDisconnecting(false)} testId="disconnect-partner-record" />
  </section>;
  if (archived) return null;
  // A partner record holds whole percents only. Rounding would change what was agreed, so this organization stays on its own rate.
  if (org.commissionRate != null && !holdsCommission(org.commissionRate)) return <section className="space-y-2 rounded-lg border bg-card p-4 text-sm" data-testid="organization-partner-record">
    <h2 className="text-base font-semibold">Partner record</h2>
    <p data-testid="text-rate-not-whole">Not connected. This organization's commission is {org.commissionRate}%, and a partner record can hold only whole percents from 1 to 100. It keeps its own rate, and nothing about its pay changes.</p>
    <p className="text-muted-foreground">If the signed agreement gives a whole percent, press Edit, correct the commission, then connect it here.</p>
  </section>;

  const options = (partners.data ?? []).filter(p => p.partnerType !== "affiliate" && !p.organization).sort((a, b) => partnerName(a).localeCompare(partnerName(b)));
  const choosing = save.isError ? commissionChoice(save.error) : null;
  const needsCommission = choice === "new" || !!choosing;
  const pick = (value: string) => { save.reset(); setChoice(value); setCommission(value === "new" && org.commissionRate ? String(org.commissionRate) : ""); };
  return <section className="space-y-3 rounded-lg border bg-card p-4 text-sm" data-testid="organization-partner-record">
    <div><h2 className="text-base font-semibold">Partner record</h2><p className="text-muted-foreground">Not connected. Connect the partner this organization belongs to, so there is one commission and its people see their referrals and earnings in the portal.</p></div>
    {partners.isError ? <p role="alert">Partners could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void partners.refetch()}>Try again</Button></p> :
    <form noValidate className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (choice) save.mutate({ partnerId: choice === "new" ? "new" : Number(choice), ...(needsCommission ? { commissionPercent: Number(commission) } : {}) }); }}>
      <div className="min-w-0 flex-1 basis-60 space-y-1"><Label htmlFor="org-partner">Partner</Label>
        <select id="org-partner" className={select} value={choice} onChange={e => pick(e.target.value)} data-testid="select-org-partner"><option value="">{partners.data ? "Choose a partner" : "Loading partners…"}</option><option value="new">Create a new partner record</option>{options.map(p => <option key={p.id} value={p.id}>{partnerName(p)} ({partnerTypeLabel(p.partnerType)})</option>)}</select></div>
      {needsCommission && <div className="w-40 space-y-1"><Label htmlFor="org-partner-commission">Agreed commission, %</Label><Input id="org-partner-commission" inputMode="numeric" className="min-h-11" value={commission} onChange={e => setCommission(e.target.value)} data-testid="input-org-partner-commission" /></div>}
      <Button type="submit" className="min-h-11" disabled={!choice || save.isPending || (needsCommission && !/^\d{1,3}$/.test(commission.trim()))} data-testid="button-connect-partner">{save.isPending ? "Connecting…" : "Connect"}</Button>
    </form>}
    {needsCommission && <p className="text-muted-foreground" data-testid="text-commission-basis">Enter a whole percent from 1 to 100. Each residual import pays this organization that percent of the gross residual on its merchants, before costs are taken off.</p>}
    {choosing ? <p role="alert">The partner record says {choosing.partner == null ? "no commission yet" : `${choosing.partner}%`} and this organization says {choosing.organization == null ? "none" : `${choosing.organization}%`}. Enter the percent in the signed agreement, then connect.</p>
      : save.isError && <p role="alert" className="text-destructive">{plainError(save.error)}</p>}
  </section>;
}
