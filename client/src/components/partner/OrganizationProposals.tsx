import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";
import { mayDiscard } from "@/lib/discard-changes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Problem } from "./PartnerAuth";
import { PortalError, portalRequest, type PortalMember } from "./portal";

type Proposal = { id: number; merchantName: string; merchantEmail: string | null; merchantMonthlyVolume: string | null; merchantEffectiveRate: string | null; viewCount: number; viewedAt: string | null; acceptedAt: string | null; deliveredAt: string | null; createdAt: string | null; viewerUrl: string };
const EMPTY = { merchantName: "", merchantEmail: "", merchantMonthlyVolume: "", merchantEffectiveRate: "", pricingPlan: "interchangePlus", customMessage: "" };
const PLANS = { interchangePlus: "Interchange plus", cashDiscount: "Cash discount", flatRate: "Flat rate", tieredReduction: "Tiered reduction" };
const progress = (p: Proposal) => p.acceptedAt ? "Accepted" : p.viewCount > 0 ? "Viewed" : p.deliveredAt ? "Sent" : "Draft";

function mistakeIn(form: typeof EMPTY, volume: string, rate: string) {
  if (!form.merchantName.trim()) return "Enter the business name.";
  if (form.merchantEmail.trim() && !/^\S+@\S+\.\S+$/.test(form.merchantEmail.trim())) return "Check the business email. It should look like name@business.com.";
  if (volume && !(Number(volume) > 0)) return "Enter the monthly card volume as a number such as 50000, or leave it empty.";
  if (rate && !(Number(rate) > 0 && Number(rate) < 100)) return "Enter the current rate as a percentage such as 3.2, or leave it empty.";
  return "";
}

/** The proposals an organization makes for merchants, with its own logo and contact details on them. */
export function OrganizationProposals({ member, copyLink }: { member: PortalMember; copyLink: (link: string) => void }) {
  const { toast } = useToast();
  const list = useQuery<Proposal[], PortalError>({ queryKey: ["/api/partner-org/proposals", member.org.id, member.user.id], queryFn: ({ signal }) => portalRequest<Proposal[]>("GET", "/api/partner-org/proposals", undefined, signal), retry: false });
  const [form, setForm] = useState<typeof EMPTY | null>(null), [problem, setProblem] = useState("");
  const [asking, setAsking] = useState<{ what: "send" | "delete"; proposal: Proposal } | null>(null);
  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) => { const { value } = e.target; setForm(f => f && { ...f, [key]: value }); };
  const create = useMutation<unknown, PortalError, typeof EMPTY>({
    mutationFn: values => portalRequest("POST", "/api/partner-org/proposals", values),
    onSuccess: () => { toast({ title: "Proposal created", description: "Copy its link or email it from the list." }); setForm(null); void list.refetch(); },
    onError: error => setProblem(error.message),
  });
  const act = useMutation<unknown, PortalError, NonNullable<typeof asking>>({
    mutationFn: ({ what, proposal }) => what === "send" ? portalRequest("POST", `/api/partner-org/proposals/${proposal.id}/send`, {}) : portalRequest("DELETE", `/api/partner-org/proposals/${proposal.id}`),
    onSuccess: (_, { what }) => { toast({ title: what === "send" ? "Proposal sent" : "Proposal deleted" }); setAsking(null); void list.refetch(); },
  });
  const ask = (what: "send" | "delete", proposal: Proposal) => { act.reset(); setAsking({ what, proposal }); };
  const close = () => { if (mayDiscard(!!form && Object.entries(form).some(([key, value]) => key !== "pricingPlan" && value.trim()))) { setForm(null); setProblem(""); } };
  return <section className="space-y-4" aria-label="Proposals">
    {!form && <Button className="min-h-11" onClick={() => setForm(EMPTY)} data-testid="button-new-proposal">New proposal</Button>}
    {form && <form noValidate className="space-y-4 rounded-lg border bg-card p-4" onSubmit={e => {
      e.preventDefault();
      const volume = form.merchantMonthlyVolume.replace(/[$,\s]/g, ""), rate = form.merchantEffectiveRate.replace(/[%\s]/g, ""), mistake = mistakeIn(form, volume, rate);
      setProblem(mistake);
      if (!mistake) create.mutate({ ...form, merchantMonthlyVolume: volume, merchantEffectiveRate: rate });
    }}>
      <h2 className="font-semibold">New proposal</h2>
      <Problem>{problem}</Problem>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="prop-merchant">Business name</Label><Input id="prop-merchant" className="min-h-11" maxLength={200} value={form.merchantName} onChange={set("merchantName")} data-testid="input-proposal-merchant" /></div>
        <div className="space-y-1"><Label htmlFor="prop-email">Business email (optional)</Label><Input id="prop-email" type="email" className="min-h-11" value={form.merchantEmail} onChange={set("merchantEmail")} data-testid="input-proposal-email" /></div>
        <div className="space-y-1"><Label htmlFor="prop-plan">Pricing plan</Label><select id="prop-plan" className="min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={form.pricingPlan} onChange={set("pricingPlan")} data-testid="select-proposal-plan">{Object.entries(PLANS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="prop-volume">Monthly card volume in dollars (optional)</Label><Input id="prop-volume" inputMode="decimal" className="min-h-11" value={form.merchantMonthlyVolume} onChange={set("merchantMonthlyVolume")} data-testid="input-proposal-volume" /></div>
        <div className="space-y-1"><Label htmlFor="prop-rate">Current rate in percent (optional)</Label><Input id="prop-rate" inputMode="decimal" className="min-h-11" value={form.merchantEffectiveRate} onChange={set("merchantEffectiveRate")} data-testid="input-proposal-rate" /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="prop-message">Message (optional)</Label><Textarea id="prop-message" maxLength={2000} rows={3} value={form.customMessage} onChange={set("customMessage")} data-testid="input-proposal-message" /></div>
      </div>
      <div className="flex flex-wrap gap-2"><Button type="submit" className="min-h-11" disabled={create.isPending} data-testid="button-create-proposal">{create.isPending ? "Creating…" : "Create proposal"}</Button><Button type="button" variant="outline" className="min-h-11" disabled={create.isPending} onClick={close} data-testid="button-cancel-proposal">Cancel</Button></div>
    </form>}
    {list.isError ? <div role="alert" className="text-sm">Proposals could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void list.refetch()}>Try again</Button></div>
      : !list.data ? <p role="status" className="text-sm">Loading proposals…</p>
      : !list.data.length ? <p className="rounded-lg border bg-card p-4 text-sm">No proposals yet. A proposal shows a business what it could save, with your logo and contact details on it.</p>
      : <ul className="divide-y rounded-lg border bg-card">{list.data.map(p => <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm" data-testid={`card-proposal-${p.id}`}>
        <div className="min-w-0 space-y-0.5"><p className="flex flex-wrap items-center gap-2"><span className="break-words font-medium" data-testid={`text-proposal-merchant-${p.id}`}>{p.merchantName}</span><Badge variant="outline">{progress(p)}</Badge></p>
          <p className="break-words text-muted-foreground">{[p.merchantEmail, p.merchantMonthlyVolume && `${formatMoney(p.merchantMonthlyVolume)} a month`, p.merchantEffectiveRate && `pays ${p.merchantEffectiveRate.replace(/%/g, "")}% now`].filter(Boolean).join(", ")}</p>
          <p className="text-muted-foreground">Created {formatBusinessDate(p.createdAt)}{p.viewCount > 0 ? `. Viewed ${plural(p.viewCount, "time")}${p.viewedAt ? `, last on ${formatBusinessDate(p.viewedAt)}` : ""}` : ""}{p.acceptedAt ? `. Accepted ${formatBusinessDate(p.acceptedAt)}` : ""}</p></div>
        <div className="flex flex-wrap gap-2">
          {p.merchantEmail && <Button className="min-h-11" onClick={() => ask("send", p)} data-testid={`button-send-proposal-${p.id}`}>Email it</Button>}
          <Button variant="outline" className="min-h-11" onClick={() => copyLink(p.viewerUrl)} data-testid={`button-copy-proposal-${p.id}`}>Copy link</Button>
          <Button variant="outline" className="min-h-11" asChild><a href={p.viewerUrl} target="_blank" rel="noopener noreferrer" data-testid={`button-view-proposal-${p.id}`}>Preview</a></Button>
          <Button variant="ghost" className="min-h-11 text-destructive" aria-label={`Delete the proposal for ${p.merchantName}`} onClick={() => ask("delete", p)} data-testid={`button-delete-proposal-${p.id}`}>Delete</Button>
        </div></li>)}</ul>}
    <ConfirmDialog open={!!asking} title={asking?.what === "delete" ? "Delete this proposal?" : "Email this proposal?"} testId="proposal-action"
      description={asking?.what === "delete" ? `The proposal for ${asking.proposal.merchantName} and its link stop working. This cannot be undone.` : `It goes to ${asking?.proposal.merchantName} at ${asking?.proposal.merchantEmail}.`}
      confirmLabel={asking?.what === "delete" ? "Delete" : "Send"} destructive={asking?.what === "delete"} busy={act.isPending} problem={act.error?.message}
      onConfirm={() => asking && act.mutate(asking)} onClose={() => setAsking(null)} />
  </section>;
}
