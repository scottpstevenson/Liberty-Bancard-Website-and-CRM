import { MerchantProgress } from "@/components/crm/MerchantProgress";
import { Badge } from "@/components/ui/badge";
import { getDealCardIdentity } from "@/lib/deal-identity";
import { formatAge, formatBusinessDate, plural } from "@shared/crm-format";
import { merchantProgress, showSetupChecklist, type MerchantProgress as Progress } from "@shared/merchant-progress";
import type { Contact, Deal } from "@shared/schema";

export interface OnboardingStatus {
  dealId: number;
  contactId: number | null;
  stage: string;
  /** The four shared steps, from every record the server holds. */
  merchantProgress?: Progress | null;
  pendingTasks: number;
  daysSinceSignup: number;
  /** When the deal moved into this stage. Null when that was before moves were recorded. */
  stageEnteredAt: string | null;
  docReadiness: { statement: boolean; voidedCheck: boolean; id: boolean; appCompleted: boolean; score: number };
  goLiveDate: string | null;
  updatedAt: string | null;
  createdAt: string | null;
}

export type OnboardingView = "list" | "board";
interface Props {
  stages: string[]; deals: Deal[]; contacts: Map<number, Contact>; statuses: OnboardingStatus[] | undefined; onOpen: (deal: Deal) => void;
}
const slug = (stage: string) => stage.replace(/[\s()\/]+/g, "-").toLowerCase();
const inStage = (deals: Deal[], stage: string) => deals.filter((deal) => (deal.stage || "No stage") === stage);
/** The server's answer when there is one. The deal alone is the fallback while it loads. */
export const dealProgress = (deal: Deal, status?: OnboardingStatus) => status?.merchantProgress ?? merchantProgress({ dealStage: deal.stage, boardingStatus: deal.boardingStatus, hasMerchantId: !!deal.mid });

/** What staff do next, from the step the merchant is really on. Approval is Liberty's own, never the processor's. */
function nextAction(deal: Deal, progress: Progress, missing: string) {
  if (progress.current === "application") return missing ? "Collect the missing documents" : "Send it to underwriting";
  if (progress.current === "underwriting") return "Approve or decline the merchant";
  if (progress.current === "boarding") return deal.stage === "Go-Live Scheduled" ? "Go live" : deal.stage === "Terminal Ordered" ? "Schedule the go-live" : "Order the terminal";
  return "Check the stage on the deal";
}

function facts(deal: Deal, status: OnboardingStatus | undefined) {
  const docs = status?.docReadiness;
  const progress = dealProgress(deal, status);
  const settingUp = showSetupChecklist(progress);
  const missing = settingUp && docs ? [!docs.statement && "statement", !docs.voidedCheck && "voided check", !docs.id && "ID", !docs.appCompleted && "application"].filter(Boolean).join(", ") : "";
  return {
    settingUp,
    missing,
    age: status?.stageEnteredAt ? formatAge(status.stageEnteredAt) : status ? "Not recorded" : "–",
    next: !status ? "–" : settingUp ? nextAction(deal, progress, missing) : "Nothing left to set up",
  };
}

/** Every merchant in onboarding under the stage it is in. Only stages that hold someone are shown. */
export function OnboardingStageList({ stages, deals, contacts, statuses, onOpen }: Props) {
  return (
    <div className="space-y-5" data-testid="onboarding-list">
      {stages.map((stage) => {
        const rows = inStage(deals, stage);
        return rows.length > 0 && (
          <section key={stage} aria-label={stage} data-testid={`stage-group-${slug(stage)}`}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">{stage}<span className="font-normal text-muted-foreground" data-testid={`badge-count-${slug(stage)}`}>{rows.length}</span></h3>
            <div className="overflow-hidden rounded-lg border bg-card">
              <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.5fr)_7rem_minmax(0,1.3fr)_minmax(0,1.3fr)] gap-4 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
                <span>Merchant</span><span>In this stage</span><span>Next action</span><span>Missing</span>
              </div>
              <ul className="divide-y">
                {rows.map((deal) => {
                  const status = statuses?.find((row) => row.dealId === deal.id);
                  const identity = getDealCardIdentity(deal, contacts.get(deal.contactId ?? 0));
                  const { missing, age, next } = facts(deal, status);
                  return (
                    <li key={deal.id}>
                      <button type="button" onClick={() => onOpen(deal)} data-testid={`card-onboarding-deal-${deal.id}`}
                        className="grid w-full gap-x-4 gap-y-1 px-4 py-3 text-left text-sm hover:bg-muted/40 md:grid-cols-[minmax(0,1.5fr)_7rem_minmax(0,1.3fr)_minmax(0,1.3fr)] md:items-center">
                        <span className="min-w-0">
                          <span className="block break-words font-medium" data-testid={`text-onboarding-contact-${deal.id}`}>{identity.primary}</span>
                          {identity.secondary && <span className="block truncate text-xs text-muted-foreground" data-testid={`text-onboarding-company-${deal.id}`}>{identity.secondary}</span>}
                        </span>
                        <span data-testid={`text-days-in-stage-${deal.id}`}><span className="text-muted-foreground md:sr-only">In this stage: </span>{age}</span>
                        <span><span className="text-muted-foreground md:sr-only">Next action: </span>{next}
                          {!!status?.pendingTasks && <span className="block text-xs text-muted-foreground">{plural(status.pendingTasks, "open task")}</span>}</span>
                        <span className={missing ? "" : "text-muted-foreground max-md:hidden"} data-testid={`doc-readiness-${deal.id}`}><span className="text-muted-foreground md:sr-only">Missing: </span>{missing || (status ? "Nothing" : "–")}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** The same merchants as columns. Stages with nobody in them are named on one line instead of taking a column each. */
export function OnboardingStageBoard({ stages, deals, contacts, statuses, onOpen }: Props) {
  const empty = stages.filter((stage) => !inStage(deals, stage).length);
  return (
    <div className="space-y-3">
      <div className="md:overflow-x-auto" data-testid="onboarding-board" role="region" aria-label="Onboarding stages" tabIndex={0}>
        <div className="flex flex-col gap-4 md:w-max md:flex-row md:pb-4">
          {stages.filter((stage) => !empty.includes(stage)).map((stage) => {
            const rows = inStage(deals, stage);
            return (
              <section key={stage} aria-label={stage} className="md:w-[270px] md:flex-shrink-0" data-testid={`stage-column-${slug(stage)}`}>
                <h3 className="mb-3 flex items-center justify-between gap-2 border-b-2 border-primary pb-2 text-sm font-semibold">
                  <span className="truncate" title={stage}>{stage}</span>
                  <Badge variant="secondary" data-testid={`badge-count-${slug(stage)}`}>{rows.length}</Badge>
                </h3>
                <div className="space-y-3">
                  {rows.map((deal) => {
                    const status = statuses?.find((row) => row.dealId === deal.id);
                    const identity = getDealCardIdentity(deal, contacts.get(deal.contactId ?? 0));
                    const { missing, age, next, settingUp } = facts(deal, status);
                    return (
                      <button type="button" key={deal.id} onClick={() => onOpen(deal)} data-testid={`card-onboarding-deal-${deal.id}`}
                        className="block w-full space-y-1.5 rounded-lg border bg-card p-3 text-left text-sm hover:bg-muted/40">
                        <span className="block font-medium" data-testid={`text-onboarding-contact-${deal.id}`}>{identity.primary}</span>
                        {identity.secondary && <span className="block truncate text-xs text-muted-foreground" data-testid={`text-onboarding-company-${deal.id}`}>{identity.secondary}</span>}
                        <MerchantProgress progress={dealProgress(deal, status)} compact testId={`onboarding-progress-${deal.id}`} />
                        {status?.stageEnteredAt && <span className="block text-xs text-muted-foreground">In this stage {age.toLowerCase()}</span>}
                        {status && settingUp && <span className="block text-xs">Next: {next}</span>}
                        {missing && <span className="block text-xs text-amber-700 dark:text-amber-400" data-testid={`doc-readiness-${deal.id}`}>Missing {missing}</span>}
                        {deal.goLiveDate && settingUp && <span className="block text-xs text-muted-foreground" data-testid={`text-onboarding-golive-${deal.id}`}>Go-live {formatBusinessDate(deal.goLiveDate)}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      {empty.length > 0 && <p className="text-sm text-muted-foreground" data-testid="onboarding-empty-stages">Nobody in: {empty.join(", ")}.</p>}
    </div>
  );
}
