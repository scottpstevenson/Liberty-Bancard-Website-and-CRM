import { CheckCircle2, Circle } from "lucide-react";
import type { OnboardingStep } from "@shared/schema";
import { plural } from "@shared/crm-format";
import { showSetupChecklist } from "@shared/merchant-progress";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MerchantProgress } from "@/components/crm/MerchantProgress";
import type { MerchantServiceData } from "@/components/crm/PortalConversation";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { ApplicationStatusCard } from "./ApplicationStatusCard";
import { formatDate } from "./portal-format";
import { isAccountStopped, isSetupOver, isStepDone, merchantRequest } from "./merchant-steps";
import { useMerchantService, type PortalSection } from "./portal-nav";

type PortalTask = { id: number; title: string; status: string | null; isKycUploadTask?: boolean; dueDate: string | null; completedAt: string | null };
type Request = { id: string; title: string; action: string; upload: boolean; done: boolean; doneAt: string | Date | null; due: string | null };

/** What the merchant still has to do, from the setup steps and the identity document tasks on their deal. */
export function useMerchantRequests(dealId: number | null | undefined, enabled = true) {
  const steps = useCrmQuery<OnboardingStep[]>({ queryKey: [`/api/onboarding-steps/deal/${dealId}`], enabled: enabled && !!dealId });
  const tasks = useCrmQuery<PortalTask[]>({ queryKey: [`/api/merchant-portal/onboarding-tasks?dealId=${dealId}`], enabled: enabled && !!dealId });
  const requests: Request[] = [
    ...[...(steps.data ?? [])].sort((a, b) => a.stepOrder - b.stepOrder).flatMap((step) => {
      const ask = merchantRequest(step.stepName);
      return ask ? [{ id: `step-${step.id}`, ...ask, done: isStepDone(step), doneAt: step.completedAt, due: null }] : [];
    }),
    ...(tasks.data ?? []).filter((task) => task.isKycUploadTask).map((task) => ({
      id: `task-${task.id}`, title: task.title, action: "Upload the document under Documents.", upload: true,
      done: task.status === "completed" || task.status === "done", doneAt: task.completedAt, due: task.dueDate,
    })),
  ];
  return { requests, isLoading: steps.isLoading || tasks.isLoading, isError: steps.isError || tasks.isError, refetch: () => { void steps.refetch(); void tasks.refetch(); } };
}

export function RequestList({ dealId, onNavigate }: { dealId: number | null | undefined; onNavigate: (section: PortalSection) => void }) {
  const { requests, isLoading, isError, refetch } = useMerchantRequests(dealId);
  const open = requests.filter((request) => !request.done).length;
  return (
    <section className="rounded-lg border bg-card" aria-labelledby="merchant-requests" data-testid="merchant-requests">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
        <h2 id="merchant-requests" className="font-semibold">What we need from you</h2>
        {requests.length > 0 && <span className="text-sm text-muted-foreground" data-testid="merchant-requests-open">{open ? `${plural(open, "item")} left` : "All done"}</span>}
      </div>
      {isError ? <p role="alert" className="p-4 text-sm">Your list could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={refetch}>Try again</Button></p>
        : isLoading ? <div className="p-4"><Skeleton className="h-12 w-full" /></div>
        : !requests.length ? <p className="p-4 text-sm text-muted-foreground" data-testid="merchant-requests-empty">Nothing right now. We will list anything we need here.</p>
        : <ul className="divide-y">{requests.map((request) => {
          const late = !request.done && !!request.due && new Date(request.due) < new Date();
          return (
            <li key={request.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm" data-testid={`merchant-request-${request.id}`} data-done={request.done}>
              {request.done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-green-700 dark:text-green-500" aria-hidden="true" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <span className="min-w-0 flex-1 basis-40">
                <span className="block font-medium">{request.title}<span className="sr-only">, {request.done ? "done" : "not done"}</span></span>
                <span className={`block ${late ? "text-destructive" : "text-muted-foreground"}`}>
                  {request.done ? (request.doneAt ? `Done ${formatDate(request.doneAt)}` : "Done") : `${request.action}${request.due ? ` ${late ? "Was due" : "Due"} ${formatDate(request.due)}.` : ""}`}
                </span>
              </span>
              {!request.done && request.upload && <Button variant="outline" className="min-h-11" onClick={() => onNavigate("documents")}>Upload</Button>}
            </li>
          );
        })}</ul>}
    </section>
  );
}

/** The four steps and what is happening now. */
export function ProgressCard({ data }: { data: MerchantServiceData }) {
  if (!data.progress) return null;
  return (
    <section className="space-y-4 rounded-lg border bg-card p-4" aria-label="Your progress" data-testid="merchant-progress-card">
      <MerchantProgress progress={data.progress} />
      <p className="text-sm"><span className="font-medium">{data.nextAction.title}.</span> <span className="text-muted-foreground">{data.nextAction.detail}</span></p>
    </section>
  );
}

export function OnboardingSection({ dealId, accountStatus, onNavigate }: { dealId: number | null | undefined; accountStatus?: string | null; onNavigate: (section: PortalSection) => void }) {
  const service = useMerchantService();
  const progress = service.data?.progress;
  if (isAccountStopped(accountStatus)) {
    return <p className="rounded-lg border bg-card p-4 text-sm" data-testid="onboarding-stopped">Your account is {accountStatus?.trim().toLowerCase() === "suspended" ? "suspended" : "closed"}, so there is nothing to set up. Contact support if you have questions.</p>;
  }
  if (progress && !showSetupChecklist(progress)) {
    return <p className="rounded-lg border bg-card p-4 text-sm" data-testid="onboarding-finished">Your account is live. There is nothing left to set up.</p>;
  }
  return (
    <div className="space-y-4" data-testid="onboarding-section">
      {service.data && <ProgressCard data={service.data} />}
      {service.isError && <p role="alert" className="text-sm">Your progress could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void service.refetch()}>Try again</Button></p>}
      {!isSetupOver(progress) && <RequestList dealId={dealId} onNavigate={onNavigate} />}
      <ApplicationStatusCard />
    </div>
  );
}
