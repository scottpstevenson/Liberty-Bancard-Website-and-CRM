import { useState } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { formatBusinessDate, formatMoney, formatPhone } from "@shared/crm-format";
import { COMMISSION_PAYMENT_LABELS, isPartnerType, PARTNER_STATUS_LABELS, PARTNER_TYPE_LABELS, partnerTypeLabel } from "@shared/partner-types";
import { formatOpenPipelineVolume, type PartnerOperatorRecord, type PartnerPipelineRecord } from "@shared/partner-response";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDetailDrawer } from "@/components/crm/CrmPresentation";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Facts } from "@/components/people/Facts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { errorStatus } from "@/lib/api-error";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { PartnerTermsDialog, type PartnerTerms } from "./PartnerTermsDialog";

/** Sales reps read the record itself; managers and administrators also get what its referrals became. */
export type PartnerRow = PartnerOperatorRecord & Partial<PartnerPipelineRecord>;
type PartnerReferral = { id: number; referredCompany: string | null; referredName: string | null; status: string | null; createdAt: string | null; convertedAt: string | null; commissionAmount: string | null; incentiveAmount: string | null };
type Staff = { id: string; name: string | null; email: string };

export const partnerName = (p: Pick<PartnerOperatorRecord, "companyName" | "contactName">) => p.companyName || p.contactName || "Partner";
export const partnerCommission = (p: Pick<PartnerOperatorRecord, "commissionPercent">) => p.commissionPercent == null ? "Not agreed yet" : `${p.commissionPercent}%`;
export const usePartnerOwners = () => {
  const staff = useCrmQuery<Staff[]>({ queryKey: ["/api/records/staff"], staleTime: 5 * 60_000 });
  return { staff: staff.data ?? [], ownerName: (email: string | null) => email ? staff.data?.find(p => p.email === email)?.name || email : "Nobody" };
};
const REFERRAL_STATUS: Record<string, string> = { pending: "New", contacted: "Contacted", qualified: "Qualified", converted: "Converted", paid: "Paid", lost: "Lost" };
const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/partners"] });
const selectClass = "block min-h-11 w-full rounded-md border bg-background px-3 text-base text-foreground md:text-sm";

/** The one partner record. Every staff page that names a partner opens this. */
export function PartnerRecord({ partner, role, onClose }: { partner: PartnerRow; role?: string; onClose: () => void }) {
  const { toast } = useToast(), { ownerName } = usePartnerOwners();
  const [editing, setEditing] = useState(false), [terms, setTerms] = useState<PartnerTerms | null>(null), [suspending, setSuspending] = useState(false);
  const admin = role === "admin", canEdit = admin || role === "manager", name = partnerName(partner);
  const suspend = useMutation({
    mutationFn: async () => { await apiRequest("PATCH", `/api/partners/${partner.id}`, { status: "suspended" }); },
    onSuccess: () => { void refresh(); setSuspending(false); toast({ title: `${name} is suspended` }); },
  });
  const copyLink = () => void navigator.clipboard.writeText(`${window.location.origin}?ref=${partner.affiliateCode}`)
    .then(() => toast({ title: "Referral link copied" }), () => toast({ title: "Link not copied", description: `The referral code is ${partner.affiliateCode}.`, variant: "destructive" }));
  const contact = [partner.contactName, partner.email && <a key="e" className="underline underline-offset-2" href={`mailto:${partner.email}`}>{partner.email}</a>, partner.phone && formatPhone(partner.phone)].filter(Boolean);
  return <>
    <CrmDetailDrawer open onOpenChange={open => { if (!open) onClose(); }} title={name} description={`${partnerTypeLabel(partner.partnerType)}, ${(PARTNER_STATUS_LABELS[partner.status ?? "pending"] ?? "status unknown").toLowerCase()}`}>
      <div className="space-y-6" data-testid="partner-record">
        {(canEdit || partner.affiliateCode) && <div className="flex flex-wrap gap-2">
          {admin && partner.status !== "active" && <Button className="min-h-11" onClick={() => setTerms({ partner, approve: true })} data-testid={`button-approve-${partner.id}`}>{partner.status === "pending" ? "Approve" : "Make active"}</Button>}
          {canEdit && <Button variant="outline" className="min-h-11" onClick={() => setEditing(true)} data-testid={`button-edit-partner-${partner.id}`}>Edit</Button>}
          {admin && <Button variant="outline" className="min-h-11" onClick={() => setTerms({ partner, approve: false })} data-testid={`button-commission-${partner.id}`}>Set commission</Button>}
          {partner.affiliateCode && <Button variant="outline" className="min-h-11" onClick={copyLink} data-testid={`button-copy-affiliate-${partner.id}`}>Copy referral link</Button>}
          {admin && partner.status === "active" && <Button variant="ghost" className="min-h-11 text-destructive" onClick={() => { suspend.reset(); setSuspending(true); }} data-testid={`button-suspend-${partner.id}`}>Suspend</Button>}
        </div>}
        <Facts items={[
          ["Contact", contact.length ? <span className="flex flex-col">{contact.map((line, i) => <span key={i} className="break-words">{line}</span>)}</span> : "Not recorded"],
          ["Commission", <span key="c" data-testid={`text-commission-${partner.id}`}>{partnerCommission(partner)}</span>],
          ["Commission payment", COMMISSION_PAYMENT_LABELS[partner.commissionStatus ?? "pending"] ?? "Not approved yet"],
          ["Paid out", partner.totalPayouts && Number(partner.totalPayouts) ? formatMoney(partner.totalPayouts) : "Nothing yet"],
          ["Agreement", formatBusinessDate(partner.agreementDate) || "Not recorded"],
          ["Link visits", partner.totalClicks ?? 0],
          ["Owner", ownerName(partner.referralOwner)],
          ["Last contact", partner.lastContactAt ? formatBusinessDate(partner.lastContactAt) : "Not recorded"],
          ...(partner.nextFollowupDue ? [["Owner's next task", formatBusinessDate(partner.nextFollowupDue)] as const] : []),
          ...(partner.openPipelineVolumeStatus ? [["Card volume, open deals", partner.openPipelineDealCount ? formatOpenPipelineVolume(partner as PartnerPipelineRecord, n => formatMoney(n)) : "No open deals"] as const] : []),
        ]} />
        {canEdit && <section className="space-y-1 text-sm">
          <h3 className="font-semibold">Organization</h3>
          {partner.organization ? <p>{admin ? <Link className="inline-flex min-h-11 items-center underline underline-offset-2" href={`/dashboard/partner-orgs?org=${partner.organization.id}`}>{partner.organization.name}</Link> : partner.organization.name}. Its team signs in to the partner portal and uses this commission.</p>
            : <p className="text-muted-foreground">No organization is connected.{admin && <> <Link className="underline underline-offset-2" href="/dashboard/partner-orgs">Connect one from Partner organizations</Link>.</>}</p>}
        </section>}
        <section className="space-y-1 text-sm"><h3 className="font-semibold">Notes</h3><p className="whitespace-pre-wrap break-words text-muted-foreground">{partner.notes || "No notes yet."}</p></section>
        <Referrals partnerId={partner.id} />
      </div>
    </CrmDetailDrawer>
    {editing && <PartnerEdit partner={partner} onClose={() => setEditing(false)} />}
    {terms && <PartnerTermsDialog terms={terms} onClose={() => setTerms(null)} />}
    <ConfirmDialog open={suspending} title={`Suspend ${name}?`} description="Their status changes to suspended and they cannot send new introductions. Their referrals stay as they are, and you can make them active again."
      confirmLabel="Suspend" destructive busy={suspend.isPending} problem={suspend.isError ? plainError(suspend.error) : undefined} onConfirm={() => suspend.mutate()} onClose={() => setSuspending(false)} testId="suspend-partner" />
  </>;
}

function Referrals({ partnerId }: { partnerId: number }) {
  const read = useCrmQuery<PartnerReferral[]>({ queryKey: ["/api/referrals", { partnerId }], queryFn: async ({ signal }) => (await apiRequest("GET", `/api/referrals?partnerId=${partnerId}`, undefined, undefined, signal)).json() });
  const amount = (r: PartnerReferral) => Number(r.commissionAmount || r.incentiveAmount || 0);
  return <section className="space-y-1 text-sm">
    <h3 className="font-semibold">Referrals{read.data?.length ? ` (${read.data.length})` : ""}</h3>
    {read.isError && !read.data ? errorStatus(read.error) === 403 ? <p role="status">You do not have access to these referrals.</p> : <p role="alert">Referrals could not be loaded. <button type="button" className="min-h-11 underline" onClick={() => void read.refetch()}>Try again</button></p>
      : !read.data ? <p role="status" className="text-muted-foreground">Loading…</p>
      : !read.data.length ? <p className="text-muted-foreground" data-testid="partner-referrals-empty">No referrals yet.</p>
      : <ul className="divide-y">{read.data.map(r => <li key={r.id} className="flex items-start justify-between gap-3 py-2">
        <span className="min-w-0"><span className="break-words font-medium">{r.referredCompany || r.referredName || "Name not recorded"}</span><span className="block text-muted-foreground">Referred {formatBusinessDate(r.createdAt)}{r.convertedAt ? `, converted ${formatBusinessDate(r.convertedAt)}` : ""}{amount(r) > 0 ? `. Commission ${formatMoney(amount(r))}` : ""}</span></span>
        <Badge variant="outline" className="shrink-0">{REFERRAL_STATUS[r.status ?? "pending"] ?? "New"}</Badge></li>)}</ul>}
  </section>;
}

function PartnerEdit({ partner, onClose }: { partner: PartnerRow; onClose: () => void }) {
  const { toast } = useToast(), { staff } = usePartnerOwners();
  const start = { partnerType: partner.partnerType || "referral", referralOwner: partner.referralOwner || "", commissionStatus: partner.commissionStatus || "pending", notes: partner.notes || "", contacted: false };
  const [form, setForm] = useState(start), affiliate = partner.partnerType === "affiliate";
  const set = (change: Partial<typeof start>) => setForm(now => ({ ...now, ...change }));
  const save = useMutation({
    mutationFn: async () => { await apiRequest("PATCH", `/api/partners/${partner.id}/tracking`, {
      ...(form.partnerType !== start.partnerType ? { partnerType: form.partnerType } : {}), referralOwner: form.referralOwner || null, commissionStatus: form.commissionStatus, notes: form.notes, ...(form.contacted ? { lastContactAt: new Date().toISOString() } : {}),
    }); },
    onSuccess: () => { void refresh(); toast({ title: "Partner saved" }); onClose(); },
    onError: error => toast({ title: "Partner not saved", description: plainError(error), variant: "destructive" }),
  });
  return <RecordEditDrawer open onOpenChange={open => { if (!open) onClose(); }} title={`Edit ${partnerName(partner)}`} dirty={JSON.stringify(form) !== JSON.stringify(start)} saving={save.isPending} submitLabel="Save" submitTestId="button-save-tracking" onSubmit={() => save.mutate()}>
    <div className="space-y-1"><Label htmlFor="partner-type">Type</Label>
      <select id="partner-type" className={selectClass} value={form.partnerType} disabled={affiliate} onChange={e => set({ partnerType: e.target.value })} data-testid="select-partner-category">
        {!isPartnerType(form.partnerType) && <option value={form.partnerType}>{partnerTypeLabel(form.partnerType)}</option>}
        {Object.entries(PARTNER_TYPE_LABELS).filter(([type]) => affiliate || type !== "affiliate").map(([type, label]) => <option key={type} value={type}>{label}</option>)}</select>
      {affiliate && <p className="text-sm text-muted-foreground">Affiliates have their own sign-in, so this type cannot be changed.</p>}</div>
    <div className="space-y-1"><Label htmlFor="partner-owner">Owner</Label>
      <select id="partner-owner" className={selectClass} value={form.referralOwner} onChange={e => set({ referralOwner: e.target.value })} data-testid="input-referral-owner"><option value="">Nobody</option>
        {form.referralOwner && !staff.some(p => p.email === form.referralOwner) && <option value={form.referralOwner}>{form.referralOwner}</option>}{staff.map(p => <option key={p.id} value={p.email}>{p.name || p.email}</option>)}</select></div>
    <div className="space-y-1"><Label htmlFor="partner-commission-payment">Commission payment</Label>
      <select id="partner-commission-payment" className={selectClass} value={form.commissionStatus} onChange={e => set({ commissionStatus: e.target.value })} data-testid="select-commission-status">{Object.entries(COMMISSION_PAYMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
    <div className="space-y-1"><Label htmlFor="partner-notes">Notes</Label><Textarea id="partner-notes" className="text-base md:text-sm" value={form.notes} onChange={e => set({ notes: e.target.value })} data-testid="input-partner-notes" /></div>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={form.contacted} onChange={e => set({ contacted: e.target.checked })} />I contacted this partner today</label>
  </RecordEditDrawer>;
}
