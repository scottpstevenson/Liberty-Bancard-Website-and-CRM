import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StatItem {
  label: string;
  value: ReactNode;
  /** Goes on the number itself. */
  testId?: string;
  itemTestId?: string;
  tone?: "default" | "danger";
  onSelect?: () => void;
  selected?: boolean;
}

/** Page totals on one short line, so the list below starts near the top of the screen. */
export function MerchantStatLine({ items, label = "Totals", className, testId }: { items: StatItem[]; label?: string; className?: string; testId?: string }) {
  return (
    <div role="group" aria-label={label} data-testid={testId} className={cn("flex flex-wrap items-center gap-x-5 gap-y-0 rounded-lg border bg-card px-4 py-1 text-sm", className)}>
      {items.map((item) => {
        const body = <>
          <span className={cn("num text-base font-semibold", item.tone === "danger" && "text-[hsl(var(--crm-danger-text))]")} data-testid={item.testId}>{item.value}</span>
          <span className="text-muted-foreground">{item.label}</span>
        </>;
        return item.onSelect
          ? <button key={item.label} type="button" aria-pressed={item.selected} onClick={item.onSelect} data-testid={item.itemTestId}
              className={cn("inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline", item.selected && "underline decoration-2")}>{body}</button>
          : <span key={item.label} data-testid={item.itemTestId} className="inline-flex min-h-9 items-center gap-1.5">{body}</span>;
      })}
    </div>
  );
}
