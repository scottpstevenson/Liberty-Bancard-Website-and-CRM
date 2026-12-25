import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, Circle, ExternalLink } from "lucide-react";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { formatPartnerTerms } from "@shared/partner-public-content";
import { usePortalTab } from "@/hooks/use-portal-tab";
import { recordedAmount } from "@/lib/recorded-amount";
import { SEO } from "@/components/SEO";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PartnerIntroductionsTab } from "./PartnerIntroductionsTab";
import { SignedInPartnerHeader } from "./SignedInPartnerHeader";

export interface PartnerData {
  partner: { name: string; code: string; email: string; status: string; partnerType: string; commissionPercent: number | null };
  kpis: { totalMerchants: number; totalReferrals: number; pendingReferrals: number; totalClicks: number; totalCommissionLifetime: number };
  tier: { name: string | null; amount: string | null } | null;
  nextTier: { name: string | null; amount: string | null; minReferrals: number } | null;
  /** The latest 50. */
  merchants: Array<{ id: number; name: string; status: string | null; commissionEarned: number; createdAt: string | null }>;
  referralLink: string;
}
type Earnings = { months: Array<{ month: string; merchants: Array<{ name: string; volume: string | null; commission: string | null }>; totalCommission: number }>; totalLifetime: number };

const TABS = [
  { value: "merchants", label: "My referrals" }, { value: "introductions", label: "Introduce a business" }, { value: "earnings", label: "Earnings" },
  { value: "collateral", label: "Links to share" }, { value: "quickstart", label: "Getting started" }, { value: "account", label: "Account" },
] as const;
type Tab = (typeof TABS)[number]["value"];
const STATUS: Record<string, string> = { pending: "Received", contacted: "Contacted", qualified: "Qualified", converted: "Approved", paid: "Commission paid", lost: "Not going ahead" };
const PARTNER_STATUS: Record<string, string> = { active: "Active", pending: "Under review", suspended: "Suspended", inactive: "Inactive" };
const TYPE: Record<string, string> = { iso_agent: "Sales agent", bank_partner: "Bank partner", referral: "Referral partner", affiliate: "Affiliate", strategic: "Strategic partner" };
const card = "rounded-lg border bg-card p-4";
const row = "flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm";

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { credentials: "include", signal });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}
const monthName = (month: string) => /^\d{4}-\d{2}/.test(month) ? new Date(`${month.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : month;

function EarningsList() {
  const query = useQuery<Earnings>({ queryKey: ["/api/partner/earnings"], queryFn: ({ signal }) => read<Earnings>("/api/partner/earnings", signal), retry: false });
  const data = query.data;
  if (query.isError && query.error.message === "403") return <p className={`${card} text-sm`}>Monthly earnings are not shown in the portal. Ask your Liberty Bancard representative for a statement.</p>;
  if (query.isError) return <div role="alert" className={`${card} text-sm`}>Your earnings could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void query.refetch()}>Try again</Button></div>;
  if (!data) return <p role="status" className={`${card} text-sm`}>Loading your earnings…</p>;
  if (!data.months?.length) return <p className={`${card} text-sm`}>No earnings recorded yet. Monthly amounts appear here once a merchant you referred is processing.</p>;
  return (
      <div className="space-y-3" data-testid="partner-earnings-tab">
        <p className="text-sm text-muted-foreground">Recorded over {plural(data.months.length, "month")}: <span className="font-medium text-foreground" data-testid="earnings-lifetime">{recordedAmount(data.totalLifetime)}</span>. The records do not say which currency was used. Your statement from Liberty Bancard is the final word.</p>
        {data.months.map((m, i) => (
          <details key={m.month} open={i === 0} className="rounded-lg border bg-card" data-testid={`earnings-month-${m.month}`}>
            <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 text-sm font-medium"><span>{monthName(m.month)}</span><span className="tabular-nums">{recordedAmount(m.totalCommission)}</span></summary>
            <ul className="divide-y border-t">{m.merchants.map((x, n) => <li key={n} className={row}><span className="min-w-0"><span className="break-words font-medium">{x.name}</span><span className="block text-muted-foreground">Card volume {recordedAmount(x.volume).toLowerCase()}</span></span><span className="tabular-nums">{recordedAmount(x.commission)}</span></li>)}</ul>
          </details>))}
      </div>
  );
}

/** The signed-in partner's own page. Sign-in, forgotten password and reset stay in PartnerPortal. */
export function PartnerDashboard({ data, onLogout, copyLink }: { data: PartnerData; onLogout: () => void; copyLink: (link: string) => void }) {
  const [rawTab, setTab] = usePortalTab([...TABS.map((t) => t.value), "pipeline"] as Array<Tab | "pipeline">, "merchants");
  const tab: Tab = rawTab === "pipeline" ? "merchants" : rawTab; // old links to the pipeline tab
  const [showCode, setShowCode] = useState(false);
  const { partner, kpis, merchants, referralLink } = data, active = partner.status === "active", code = encodeURIComponent(partner.code);
  const facts: Array<[string, string, string]> = [
    ["Referrals", String(kpis.totalReferrals), "text-total-referrals"],
    ["In progress", String(kpis.pendingReferrals), "text-pending-referrals"],
    ["Approved", kpis.totalReferrals ? `${kpis.totalMerchants} of ${kpis.totalReferrals}` : "—", "text-total-merchants"],
    ["Link visits", String(kpis.totalClicks), "text-total-clicks"],
  ];
  const share = [
    { title: "Merchant application", text: "Carries your code, so the application is credited to you.", href: `/merchant-application?ref=${code}` },
    { title: "Free savings analysis", text: "Carries your code.", href: `/free-analysis?ref=${code}` },
    { title: "Upload a statement", text: "A merchant can send a processing statement for review.", href: `/upload-statement?ref=${code}` },
    { title: "Why Liberty Bancard", text: "A short overview to share.", href: "/why-liberty-bancard" },
    { title: "Compared with Square and Stripe", text: "Interchange-plus next to flat-rate pricing.", href: "/beat-square-stripe" },
    { title: "Dual pricing program", text: "How the cash discount program works.", href: "/0-percent-processing" },
    { title: "For restaurants", text: "", href: "/sales/restaurant" }, { title: "For medical and dental offices", text: "", href: "/sales/healthcare" },
  ];
  const steps = [
    { done: active, title: "Get approved", text: "Your terms are confirmed in your written agreement." },
    { done: kpis.totalClicks > 0, title: "Share your link", text: "Send it to a business owner you know." },
    { done: kpis.totalReferrals > 0, title: "Make a first referral", text: "Introduce a business that agreed to hear from us, or send your application link." },
    { done: kpis.totalMerchants > 0, title: "First merchant approved", text: "We contact the business and handle the application." },
  ];
  const origin = typeof window === "undefined" ? "https://libertybancard.com" : window.location.origin;
  const embed = `<a href="${origin}/merchant-application?ref=${code}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1e3a5f;color:#fff;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;padding:12px 24px;border-radius:6px;text-decoration:none">Apply for payment processing</a>`;
  const contact = <a href="mailto:partners@libertybancard.com" className="inline-flex min-h-11 items-center underline underline-offset-2" data-testid="button-contact-rep">partners@libertybancard.com</a>;

  return (
    <div className="crm-standalone flex min-h-screen flex-col overflow-x-hidden font-body">
      <SEO title="Partner Dashboard | Liberty Bancard" description="Your Liberty Bancard partner dashboard" path="/partner-portal" noindex={true} />
      <SignedInPartnerHeader />
      <main className="mx-auto w-full max-w-5xl flex-grow space-y-4 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h1 className="text-2xl font-bold" data-testid="text-portal-welcome">Welcome, {partner.name || "partner"}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Badge variant={active ? "secondary" : "outline"} data-testid="badge-partner-status">{PARTNER_STATUS[partner.status] ?? "Status unknown"}</Badge>{TYPE[partner.partnerType] ?? "Partner"}</div></div>
          <Button variant="outline" className="min-h-11" onClick={onLogout} data-testid="button-logout">Sign out</Button>
        </div>
        {partner.status === "pending" && <p role="status" className={`${card} text-sm`}>Your application is under review. We confirm your commission in a written agreement before your account is switched on.</p>}
        <div className={`${card} flex flex-wrap items-center gap-3`}>
          <div className="min-w-0 flex-1 basis-60"><p className="text-sm text-muted-foreground">Your referral link</p><p className="break-all text-sm font-medium" data-testid="text-referral-link">{referralLink}</p></div>
          <Button className="min-h-11" onClick={() => copyLink(referralLink)} data-testid="button-copy-link">Copy link</Button>
        </div>
        <dl className={`${card} grid grid-cols-2 gap-3 sm:grid-cols-4`}>{facts.map(([label, value, testId]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={testId}>{value}</dd></div>)}</dl>

        <ViewSelect label="Section" value={tab} options={TABS} onChange={(value) => setTab(value as Tab)} />
        <div className="hidden md:block"><Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}><TabsList aria-label="Partner sections">{TABS.map((t) => <TabsTrigger key={t.value} value={t.value} data-testid={`tab-${t.value}`}>{t.label}</TabsTrigger>)}</TabsList></Tabs></div>

        {tab === "merchants" && (!merchants.length ? (
          <div className={`${card} space-y-3 text-sm`}><p>No referrals yet. Share your link, or introduce a business that agreed to hear from us.</p><Button variant="outline" className="min-h-11" onClick={() => setTab("introductions")}>Introduce a business</Button></div>
        ) : <div className="space-y-2">{kpis.totalReferrals > merchants.length && <p className="text-sm text-muted-foreground">Showing {merchants.length} of {kpis.totalReferrals}.</p>}<ul className="divide-y rounded-lg border bg-card" data-testid="partner-pipeline-tab">{merchants.map((r) => (
          <li key={r.id} className={row} data-testid={`row-merchant-${r.id}`}><span className="min-w-0"><span className="break-words font-medium">{r.name}</span><span className="block text-muted-foreground">Referred {formatBusinessDate(r.createdAt)}{r.commissionEarned > 0 ? `. Commission ${formatMoney(r.commissionEarned)}` : ""}</span></span><Badge variant="outline">{STATUS[r.status ?? "pending"] ?? "In progress"}</Badge></li>))}</ul></div>)}

        {tab === "introductions" && <PartnerIntroductionsTab partnerCode={partner.code} partnerActive={active} />}
        {tab === "earnings" && <EarningsList />}

        {tab === "collateral" && <div className="space-y-4">
          <ul className="divide-y rounded-lg border bg-card">{share.map((item) => (
            <li key={item.href} className="flex items-center justify-between gap-3 px-4 py-2 text-sm"><span className="min-w-0"><a href={item.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-2">{item.title}<ExternalLink className="h-4 w-4 shrink-0" aria-label="opens in a new tab" /></a>{item.text && <span className="block text-muted-foreground">{item.text}</span>}</span>
              <Button variant="outline" className="min-h-11 shrink-0" aria-label={`Copy the link to ${item.title}`} onClick={() => copyLink(origin + item.href)}>Copy link</Button></li>))}</ul>
          <div className={`${card} space-y-3 text-sm`} data-testid="card-embed-code"><p className="font-medium">Apply button for your website</p><p className="text-muted-foreground">Paste this code where you want the button. It carries your referral code.</p>
            {showCode && <pre className="whitespace-pre-wrap break-all rounded border bg-background p-3 text-xs" data-testid="text-embed-snippet">{embed}</pre>}
            <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" onClick={() => copyLink(embed)} data-testid="button-copy-embed">Copy code</Button><Button variant="ghost" className="min-h-11" aria-expanded={showCode} onClick={() => setShowCode((v) => !v)}>{showCode ? "Hide code" : "Show code"}</Button></div></div>
        </div>}

        {tab === "quickstart" && <div className="space-y-4">
          <ol className="divide-y rounded-lg border bg-card">{steps.map((s) => <li key={s.title} className="flex items-start gap-3 px-4 py-3 text-sm">{s.done ? <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-label="Done" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-label="Not done yet" />}<span><span className="font-medium">{s.title}</span><span className="block text-muted-foreground">{s.text}</span></span></li>)}</ol>
          <p className="text-sm text-muted-foreground">Earnings follow your written agreement and depend on each merchant being approved and processing. No earnings are guaranteed. Questions? Write to {contact}.</p>
        </div>}

        {tab === "account" && <dl className={`${card} grid gap-4 text-sm sm:grid-cols-2`}>
          {([["Name", partner.name || "Not recorded", "text-account-name"], ["Email", partner.email, "text-account-email"], ["Partner type", TYPE[partner.partnerType] ?? "Partner", undefined], ["Commission", partner.commissionPercent == null ? "Terms pending" : `${formatPartnerTerms(partner.commissionPercent)} of net processing revenue`, "text-partner-terms"],
            ["Referral code", partner.code, "text-referral-code"], ...(data.tier ? [["Commission tier", `${data.tier.name || "Current tier"}${data.tier.amount ? `, ${formatMoney(data.tier.amount)} per referral` : ""}`, "text-tier-name"] as const] : []), ...(data.nextTier ? [["Next tier", `${data.nextTier.name || "Next tier"}, from ${plural(data.nextTier.minReferrals, "approved referral")}`, undefined] as const] : [])] as const)
            .map(([label, value, testId]) => <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium" data-testid={testId}>{value}</dd></div>)}
          <p className="text-muted-foreground sm:col-span-2">To change any of this, write to {contact}.</p>
        </dl>}
      </main>
    </div>
  );
}
