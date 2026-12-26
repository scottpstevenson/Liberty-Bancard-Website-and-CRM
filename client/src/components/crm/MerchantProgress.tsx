import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MerchantProgress as Progress, MerchantStepState } from "@shared/merchant-progress";

const STATE_WORDS: Record<MerchantStepState, string> = { done: "done", current: "in progress", upcoming: "not started", stopped: "stopped" };
const BAR: Record<MerchantStepState, string> = {
  done: "bg-green-700 dark:bg-green-500", current: "bg-primary", stopped: "bg-destructive", upcoming: "bg-muted-foreground/25",
};

/**
 * How far a merchant has got, in the same four steps everywhere. Get `progress` from merchantProgress().
 * `compact` shows four short bars and one sentence, for lists and cards. It uses only inline elements, so it can sit inside a button.
 */
export function MerchantProgress({ progress, compact = false, className, testId = "merchant-progress" }: {
  progress: Progress; compact?: boolean; className?: string; testId?: string;
}) {
  if (compact) return (
    <span className={cn("block min-w-0 space-y-1.5", className)} data-testid={testId} data-step={progress.current ?? "unknown"} data-outcome={progress.outcome}>
      <span className="flex gap-1" aria-hidden="true">{progress.steps.map(step => <span key={step.key} className={cn("h-1.5 flex-1 rounded-full", BAR[step.state])} />)}</span>
      <span className="block text-sm">{progress.summary}</span>
    </span>
  );
  return (
    <div className={cn("min-w-0 space-y-3", className)} data-testid={testId} data-step={progress.current ?? "unknown"} data-outcome={progress.outcome}>
      <ol className="grid gap-2 sm:grid-cols-4" aria-label="Merchant steps">
        {progress.steps.map((step, i) => (
          <li key={step.key} aria-current={step.state === "current" ? "step" : undefined} data-testid={`merchant-step-${step.key}`} data-state={step.state}
            className="flex min-w-0 items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
            <span aria-hidden="true" className={cn("hidden h-1.5 w-full rounded-full sm:block", BAR[step.state])} />
            <span className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold",
                step.state === "done" ? "bg-green-700 text-white dark:bg-green-500 dark:text-black" : step.state === "current" ? "bg-primary text-primary-foreground"
                  : step.state === "stopped" ? "bg-destructive text-destructive-foreground" : "border text-muted-foreground")}>
                {step.state === "done" ? <Check className="h-3.5 w-3.5" /> : step.state === "stopped" ? <X className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className={cn("text-sm", step.state === "current" || step.state === "stopped" ? "font-semibold" : step.state === "upcoming" ? "text-muted-foreground" : "")}>
                {step.label}<span className="sr-only">, {STATE_WORDS[step.state]}</span>
              </span>
            </span>
          </li>
        ))}
      </ol>
      {progress.outcome !== "in_progress" && progress.outcome !== "live" && <p className="text-sm font-medium">{progress.summary}</p>}
    </div>
  );
}
