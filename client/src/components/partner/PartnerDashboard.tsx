import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, Circle, ExternalLink } from "lucide-react";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { formatPartnerTerms } from "@shared/partner-public-content";
import { usePortalTab } from "@/hooks/use-portal-tab";
import { recordedAmount } from "@/lib/recorded-amount";
import { SEO } from "@/components/SEO";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageTabs } from "@/components/crm/PageTabs";
import { PartnerOrganizationWorkspace } from "@/components/crm/PartnerOrganizationWorkspace";
import { useToast } from "@/hooks/use-toast";
import { partnerTypeLabel } from "@shared/partner-types";
import { OrganizationProposals } from "./OrganizationProposals";
import { OrganizationTeam } from "./OrganizationTeam";
import { PartnerIntroductionsTab } from "./PartnerIntroductionsTab";
import type { PortalSession } from "./portal";
import { SignedInPartnerHeader } from "./SignedInPartnerHeader";

export interface PartnerData {
  partner: { name: string; code: string | null; email: string | null; status: string; partnerType: string; commissionPercent: number | null };
  kpis: { totalMerchants: number; totalReferrals: number; pendingReferrals: number; totalClicks: number; totalCommissionLifetime: number };
  tier: { name: string | null; amount: string | null } | null;
  nextTier: { name: string | null; amount: string | null; minReferrals: number } | null;
  /** The latest 50. */
  merchants: Array<{ id: number; name: string; status: string | null; commissionEarned: number; createdAt: string | null }>;
  referralLink: string | null;
}
type Earnings = { months: Array<{ month: string; merchants: Array<{ name: string; volume: string | null; commission: string | null }>; totalCommission: number }>; totalLifetime: number };

const LABELS = {
  home: "Home", merchants: "My referrals", introductions: "Introduce a business", workspace: "Merchants and applications", proposals: "Proposals",
  earnings: "Earnings", collateral: "Links to share", team: "Team", account: "Account",
} as const;
type Tab = keyof typeof LABELS;
/** One portal: an organization sees everything a partner sees, plus its merchants, proposals and team. */
function tabsFor({ partner, member }: PortalSession): Tab[] {
  return (Object.keys(LABELS) as Tab[]).filter(tab =>
    tab === "workspace" || tab === "proposals" ? !!member
    : tab === "team" ? member?.user.role === "admin"
    : tab === "home" || tab === "account" ? true
    : tab === "collateral" ? !!partner?.partner.code
    : !!partner);
}
const OLD_TABS: Record<string, Tab> = { pipeline: "merchants", quickstart: "home" }; // links from before the tabs were joined
const STATUS: Record<string, string> = { pending: "Received", contacted: "Contacted", qualified: "Qualified", converted: "Approved", paid: "Commission paid", lost: "Not going ahead" };
const PARTNER_STATUS: Record<string, string> = { active: "Active", pending: "Under review", suspended: "Suspended", inactive: "Inactive" };
const card = "rounded-lg border bg-card p-4";
const row = "flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm";

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { credentials: "include", signal });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}
const monthName = (month: string) => /^\d{4}-\d{2}/.test(month) ? new Date(`${month.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : month;

const FIRST_PAYMENT = "Your first payment appears after a business you referred is approved, starts taking cards, and Liberty Bancard records your commission for that month.";

function EarningsList({ onRefer }: { onRefer: () => void }) {
  const query = useQuery<Earnings>({ queryKey: ["/api/partner/earnings"], queryFn: ({ signal }) => read<Earnings>("/api/partner/earnings", signal), retry: false });
  const data = query.data;
  const refer = <Button className="min-h-11" onClick={onRefer} data-testid="button-earnings-refer">Refer a business</Button>;
  if (query.isError && ["401", "403"].includes(query.error.message)) return <div className={`${card} space-y-3 text-sm`}><p>{FIRST_PAYMENT} Monthly amounts are not listed here. Ask your Liberty Bancard representative for a statement.</p>{refer}</div>;
  if (query.isError) return <div role="alert" className={`${card} text-sm`}>Your earnings could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void query.refetch()}>Try again</Button></div>;
  if (!data) return <p role="status" className={`${card} text-sm`}>Loading your earnings…</p>;
  if (!data.months?.length) return <div className={`${card} space-y-3 text-sm`} data-testid="partner-earnings-empty"><p className="font-medium">No earnings yet</p><p>{FIRST_PAYMENT}</p>{refer}</div>;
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

const contact = <a href="mailto:partners@libertybancard.com" className="inline-flex min-h-11 items-center underline underline-offset-2" data-testid="button-contact-rep">partners@libertybancard.com</a>;

function LinkCard({ title, text, link, testId, copyLink }: { title: string; text?: string; link: string; testId: string; copyLink: (link: string) => void }) {
  return <div className={`${card} flex flex-wrap items-center gap-3`}>
    <div className="min-w-0 flex-1 basis-60"><p className="text-sm font-medium">{title}</p>{text && <p className="text-sm text-muted-foreground">{text}</p>}<p className="break-all text-sm text-muted-foreground" data-testid={`text-${testId}`}>{link}</p></div>
    <Button className="min-h-11" aria-label={`Copy ${title.toLowerCase()}`} onClick={() => copyLink(link)} data-testid={`button-copy-${testId}`}>Copy link</Button>
  </div>;
}

function Home({ session, copyLink, open }: { session: PortalSession; copyLink: (link: string) => void; open: (tab: Tab) => void }) {
  const { partner: data, member } = session, kpis = data?.kpis;
  const facts: Array<[string, string, string]> = kpis ? [
    ["Referrals", String(kpis.totalReferrals), "text-total-referrals"],
    ["In progress", String(kpis.pendingReferrals), "text-pending-referrals"],
    ["Approved", kpis.totalReferrals ? `${kpis.totalMerchants} of ${kpis.totalReferrals}` : "—", "text-total-merchants"],
    ["Link visits", String(kpis.totalClicks), "text-total-clicks"],
  ] : [];
  const steps = data && kpis ? [
    { done: data.partner.status === "active", title: "Get approved", text: "Your terms are confirmed in your written agreement." },
    { done: kpis.totalClicks > 0, title: "Share your link", text: "Send it to a business owner you know." },
    { done: kpis.totalReferrals > 0, title: "Make a first referral", text: "Introduce a business that agreed to hear from us, or send your application link." },
    { done: kpis.totalMerchants > 0, title: "First merchant approved", text: "We contact the business and handle the application." },
  ] : [];
  return <div className="space-y-4">
    {data?.partner.status === "pending" && <p role="status" className={`${card} text-sm`}>Your application is under review. We confirm your commission in a written agreement before your account is switched on.</p>}
    {data?.referralLink && <LinkCard title="Your referral link" link={data.referralLink} testId="referral-link" copyLink={copyLink} />}
    {member && <LinkCard title="Your organization's page" text="Requests sent from this page are credited to your organization." link={`${window.location.origin}/partner/${member.org.slug}`} testId="organization-link" copyLink={copyLink} />}
    {kpis && <dl className={`${card} grid grid-cols-2 gap-3 sm:grid-cols-4`}>{facts.map(([label, value, testId]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={testId}>{value}</dd></div>)}</dl>}
    <div className="flex flex-wrap gap-2">
      {data && <Button className="min-h-11" onClick={() => open("introductions")}>Introduce a business</Button>}
      {member && <Button variant={data ? "outline" : "default"} className="min-h-11" onClick={() => open("workspace")}>See merchants and applications</Button>}
    </div>
    {steps.some(s => !s.done) && <section aria-label="Getting started" className="space-y-2" data-testid="partner-getting-started"><h2 className="font-semibold">Getting started</h2>
      <ol className="divide-y rounded-lg border bg-card">{steps.map(s => <li key={s.title} className="flex items-start gap-3 px-4 py-3 text-sm">{s.done ? <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-label="Done" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-label="Not done yet" />}<span><span className="font-medium">{s.title}</span><span className="block text-muted-foreground">{s.text}</span></span></li>)}</ol></section>}
    <p className="text-sm text-muted-foreground">Earnings follow your written agreement and depend on each merchant being approved and processing. No earnings are guaranteed. Questions? Write to {contact}.</p>
  </div>;
}

function Referrals({ data, open }: { data: PartnerData; open: (tab: Tab) => void }) {
  const { merchants, kpis } = data;
  if (!merchants.length) return <div className={`${card} space-y-3 text-sm`}><p>No referrals yet. Share your link, or introduce a business that agreed to hear from us.</p><Button variant="outline" className="min-h-11" onClick={() => open("introductions")}>Introduce a business</Button></div>;
  return <div className="space-y-2">{kpis.totalReferrals > merchants.length && <p className="text-sm text-muted-foreground">Showing {merchants.length} of {kpis.totalReferrals}.</p>}<ul className="divide-y rounded-lg border bg-card" data-testid="partner-pipeline-tab">{merchants.map(r => (
    <li key={r.id} className={row} data-testid={`row-merchant-${r.id}`}><span className="min-w-0"><span className="break-words font-medium">{r.name}</span><span className="block text-muted-foreground">Referred {formatBusinessDate(r.createdAt)}{r.commissionEarned > 0 ? `. Commission ${formatMoney(r.commissionEarned)}` : ""}</span></span><Badge variant="outline">{STATUS[r.status ?? "pending"] ?? "In progress"}</Badge></li>))}</ul></div>;
}

function LinksToShare({ partnerCode, copyLink }: { partnerCode: string; copyLink: (link: string) => void }) {
  const [showCode, setShowCode] = useState(false), code = encodeURIComponent(partnerCode), origin = window.location.origin;
  const share = [
    { title: "Merchant application", text: "Carries your code, so the application is credited to you.", href: `/merchant-application?ref=${code}` },
    { title: "Free savings analysis", text: "Carries your code.", href: `/free-analysis?ref=${code}` },
    { title: "Upload a statement", text: "A merchant can send a processing statement for review.", href: `/upload-statement?ref=${code}` },
    { title: "Why Liberty Bancard", text: "A short overview to share.", href: "/why-liberty-bancard" },
    { title: "Compared with Square and Stripe", text: "Interchange-plus next to flat-rate pricing.", href: "/beat-square-stripe" },
    { title: "Dual pricing program", text: "How the cash discount program works.", href: "/0-percent-processing" },
    { title: "For restaurants", text: "", href: "/sales/restaurant" }, { title: "For medical and dental offices", text: "", href: "/sales/healthcare" },
  ];
  const embed = `<a href="${origin}/merchant-application?ref=${code}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1e3a5f;color:#fff;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;padding:12px 24px;border-radius:6px;text-decoration:none">Apply for payment processing</a>`;
  return <div className="space-y-4">
    <ul className="divide-y rounded-lg border bg-card">{share.map(item => (
      <li key={item.href} className="flex items-center justify-between gap-3 px-4 py-2 text-sm"><span className="min-w-0"><a href={item.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-2">{item.title}<ExternalLink className="h-4 w-4 shrink-0" aria-label="opens in a new tab" /></a>{item.text && <span className="block text-muted-foreground">{item.text}</span>}</span>
        <Button variant="outline" className="min-h-11 shrink-0" aria-label={`Copy the link to ${item.title}`} onClick={() => copyLink(origin + item.href)}>Copy link</Button></li>))}</ul>
    <div className={`${card} space-y-3 text-sm`} data-testid="card-embed-code"><p className="font-medium">Apply button for your website</p><p className="text-muted-foreground">Paste this code where you want the button. It carries your referral code.</p>
      {showCode && <pre className="whitespace-pre-wrap break-all rounded border bg-background p-3 text-xs" data-testid="text-embed-snippet">{embed}</pre>}
      <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" onClick={() => copyLink(embed)} data-testid="button-copy-embed">Copy code</Button><Button variant="ghost" className="min-h-11" aria-expanded={showCode} onClick={() => setShowCode(v => !v)}>{showCode ? "Hide code" : "Show code"}</Button></div></div>
  </div>;
}

function Account({ session }: { session: PortalSession }) {
  const { partner: data, member } = session, partner = data?.partner;
  const rows: Array<[string, string, string?]> = [];
  if (member) rows.push(["Signed in as", `${member.user.firstName} ${member.user.lastName ?? ""}`.trim()], ["Organization", member.org.name, "text-account-organization"]);
  if (partner) rows.push(
    ["Name", partner.name || "Not recorded", "text-account-name"], ["Email", partner.email || "Not recorded", "text-account-email"], ["Partner type", partnerTypeLabel(partner.partnerType)],
    ["Commission", partner.commissionPercent == null ? "Terms pending" : `${formatPartnerTerms(partner.commissionPercent)} of the gross residual on your merchants, before costs`, "text-partner-terms"],
    ["Referral code", partner.code || "Not set up yet", "text-referral-code"]);
  else if (member) rows.push(["Email", member.user.email, "text-account-email"]);
  if (data?.tier) rows.push(["Commission tier", `${data.tier.name || "Current tier"}${data.tier.amount ? `, ${formatMoney(data.tier.amount)} per referral` : ""}`, "text-tier-name"]);
  if (data?.nextTier) rows.push(["Next tier", `${data.nextTier.name || "Next tier"}, from ${plural(data.nextTier.minReferrals, "approved referral")}`]);
  return <dl className={`${card} grid gap-4 text-sm sm:grid-cols-2`}>
    {rows.map(([label, value, testId]) => <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium" data-testid={testId}>{value}</dd></div>)}
    <p className="text-muted-foreground sm:col-span-2">To change any of this, write to {contact}.</p>
  </dl>;
}

/** The signed-in portal, for partners and organizations alike. The link and numbers are on Home only, so every other tab starts at the top. */
export function PartnerDashboard({ session, onLogout, onAccessLost }: { session: PortalSession; onLogout: () => void; onAccessLost: () => void }) {
  const { toast } = useToast(), { partner: data, member } = session;
  const tabs = tabsFor(session);
  const [rawTab, setTab] = usePortalTab([...Object.keys(LABELS), ...Object.keys(OLD_TABS)], "home");
  const asked = (OLD_TABS[rawTab] ?? rawTab) as Tab, tab = tabs.includes(asked) ? asked : "home";
  const copyLink = (link: string) => void navigator.clipboard.writeText(link).then(
    () => toast({ title: "Copied" }),
    () => toast({ title: "Not copied", description: "Select the text and copy it yourself.", variant: "destructive" }),
  );
  return (
    <div className="crm-standalone flex min-h-screen flex-col overflow-x-hidden font-body">
      <SEO title="Partner portal | Liberty Bancard" description="Your Liberty Bancard partner portal" path="/partner-portal" noindex={true} />
      <SignedInPartnerHeader org={member?.org} onSignOut={onLogout} />
      <main className="mx-auto w-full max-w-5xl flex-grow space-y-4 px-4 py-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl font-bold sm:text-2xl" data-testid="text-portal-welcome">Welcome, {member?.user.firstName || data?.partner.name || "partner"}</h1>
          {data && <Badge variant={data.partner.status === "active" ? "secondary" : "outline"} data-testid="badge-partner-status">{PARTNER_STATUS[data.partner.status] ?? "Status unknown"}</Badge>}
        </div>
        <PageTabs label="Partner sections" value={tab} tabs={tabs.map(value => ({ value, label: LABELS[value], testId: `tab-${value}` }))} onChange={setTab}>
          {tab === "home" && <Home session={session} copyLink={copyLink} open={setTab} />}
          {tab === "merchants" && data && <Referrals data={data} open={setTab} />}
          {tab === "introductions" && data && <PartnerIntroductionsTab partnerCode={data.partner.code ?? ""} partnerActive={data.partner.status === "active"} />}
          {tab === "earnings" && <EarningsList onRefer={() => setTab("introductions")} />}
          {tab === "collateral" && data?.partner.code && <LinksToShare partnerCode={data.partner.code} copyLink={copyLink} />}
          {tab === "workspace" && member && <PartnerOrganizationWorkspace orgId={member.org.id} userId={member.user.id} onAccessLost={onAccessLost} />}
          {tab === "proposals" && member && <OrganizationProposals member={member} copyLink={copyLink} />}
          {tab === "team" && member && <OrganizationTeam member={member} />}
          {tab === "account" && <Account session={session} />}
        </PageTabs>
      </main>
    </div>
  );
}
