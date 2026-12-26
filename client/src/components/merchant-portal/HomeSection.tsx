import { ExternalLink } from "lucide-react";
import type { MerchantProfile } from "@shared/schema";
import { MERCHANT_PAYMENTS_PATH } from "@shared/merchant-access";
import { showSetupChecklist } from "@shared/merchant-progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MerchantServiceSummary, PortalConversation } from "@/components/crm/PortalConversation";
import { NoAccountYet } from "./AccountSection";
import { isAccountStopped, isSetupOver } from "./merchant-steps";
import { AccountStatusBanner } from "./AccountStatusBanner";
import { ProgressCard, RequestList } from "./OnboardingSection";
import { ProcessingActivity } from "./PaymentsSection";
import { formatDate } from "./portal-format";
import { useMerchantService, type PortalSection } from "./portal-nav";
import { TICKET_STATUS, usePortalTickets } from "./SupportSection";

type Navigate = (section: PortalSection) => void;

function OpenRequests({ contactId, onNavigate }: { contactId: number | null | undefined; onNavigate: Navigate }) {
  const tickets = usePortalTickets(contactId);
  const open = (tickets.data?.data ?? []).filter((ticket) => !["Resolved", "Closed"].includes(ticket.status ?? ""));
  return (
    <section className="rounded-lg border bg-card" aria-labelledby="merchant-open-requests" data-testid="home-open-requests">
      <div className="flex items-center justify-between gap-2 border-b py-1 pl-4 pr-2">
        <h2 id="merchant-open-requests" className="font-semibold">Open requests</h2>
        <Button variant="ghost" className="min-h-11" onClick={() => onNavigate("support")}>Get support</Button>
      </div>
      {tickets.isError ? <p role="alert" className="p-4 text-sm">Your requests could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void tickets.refetch()}>Try again</Button></p>
        : tickets.isLoading ? <div className="p-4"><Skeleton className="h-10 w-full" /></div>
        : !open.length ? <p className="p-4 text-sm text-muted-foreground">You have no open requests.</p>
        : <ul className="divide-y">{open.slice(0, 3).map((ticket) => (
          <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm" data-testid={`home-request-${ticket.id}`}>
            <span className="min-w-0"><span className="block break-words font-medium">{ticket.subject}</span><span className="text-muted-foreground">Sent {formatDate(ticket.createdAt)}</span></span>
            <span className="flex items-center gap-3"><Badge variant="secondary">{TICKET_STATUS[ticket.status ?? "New Ticket"] ?? "Open"}</Badge><PortalConversation ticketId={ticket.id} merchant /></span>
          </li>
        ))}</ul>}
      {open.length > 3 && <p className="border-t px-4 py-2 text-sm"><Button variant="ghost" className="min-h-11 px-0 underline" onClick={() => onNavigate("support")}>See all {open.length} open requests</Button></p>}
    </section>
  );
}

function DepositsAndStatements({ profile }: { profile: MerchantProfile }) {
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="merchant-deposits" data-testid="home-deposits">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="merchant-deposits" className="font-semibold">Deposits and statements</h2>
        <Button asChild variant="outline" className="min-h-11"><a href={MERCHANT_PAYMENTS_PATH} data-testid="home-open-payments">Open payments dashboard <ExternalLink className="size-4" aria-hidden="true" /></a></Button>
      </div>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div><dt className="text-muted-foreground">Last statement</dt><dd className="font-medium" data-testid="home-last-statement">{formatDate(profile.lastStatementDate)}</dd></div>
        <div><dt className="text-muted-foreground">Next statement</dt><dd className="font-medium" data-testid="home-next-statement">{formatDate(profile.nextStatementDate)}</dd></div>
      </dl>
      <p className="text-sm text-muted-foreground">Each deposit and full statement is in your payments dashboard, which has its own sign-in.</p>
    </section>
  );
}

/** A suspended or closed account keeps its history, and says plainly that payments have stopped. */
function StoppedNotice({ status, onNavigate }: { status: string | null | undefined; onNavigate: Navigate }) {
  const suspended = status?.trim().toLowerCase() === "suspended";
  return (
    <section role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4" data-testid="home-account-stopped">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-semibold">{suspended ? "Your account is suspended" : "Your account is closed"}</h2>
        <p className="text-sm text-muted-foreground">{suspended ? "Contact support to find out why and what to do next." : "Your past activity is still here. Contact support if you have questions."}</p>
      </div>
      <Button className="min-h-11" onClick={() => onNavigate("support")}>Contact support</Button>
    </section>
  );
}

/** Where a merchant lands: money and requests once live, steps and what we need from them until then. */
export function HomeSection({ profile, isLoading, onNavigate }: { profile: MerchantProfile | null | undefined; isLoading: boolean; onNavigate: Navigate }) {
  const service = useMerchantService();
  if (isLoading || (profile && service.isLoading)) return <div className="space-y-4" role="status" aria-label="Loading your account"><Skeleton className="h-16 w-full" /><Skeleton className="h-32 w-full" /></div>;
  if (!profile) return profile === null ? <NoAccountYet /> : null;
  const progress = service.data?.progress;
  const stopped = isAccountStopped(profile.accountStatus);
  const live = !stopped && (progress ? !showSetupChecklist(progress) : profile.accountStatus === "active");
  const setup = !stopped && !live && !isSetupOver(progress);
  const milestone = service.data?.milestone;
  // The team card appears once the team wrote something on it. The steps and the list below cover the rest.
  const note = milestone && [milestone.milestone, milestone.equipment, milestone.tracking, milestone.contactName].some(Boolean);
  return (
    <div className="space-y-4" data-testid="merchant-home" data-live={live}>
      <AccountStatusBanner profile={profile} isLoading={false} />
      {service.isError && <p role="alert" className="text-sm">Your next step could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void service.refetch()}>Try again</Button></p>}
      {stopped && <StoppedNotice status={profile.accountStatus} onNavigate={onNavigate} />}
      {(live || stopped) && <><ProcessingActivity /><DepositsAndStatements profile={profile} /></>}
      {!live && !stopped && service.data && <ProgressCard data={service.data} />}
      {note && !stopped && <MerchantServiceSummary data={service.data!} onNavigate={(tab) => onNavigate(tab as PortalSection)} />}
      {setup && <RequestList dealId={profile.dealId} onNavigate={onNavigate} />}
      <OpenRequests contactId={profile.contactId} onNavigate={onNavigate} />
    </div>
  );
}
