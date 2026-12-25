import type { BusinessInstant } from "@shared/business-time";
import { dueText } from "@/lib/due-text";
import { cn } from "@/lib/utils";

/** One due time, worded the same on every record page. The full date is in the tooltip. */
export function DueText({ at, className }: { at: Exclude<BusinessInstant, number>; className?: string }) {
  const due = dueText(at);
  return due ? <span className={cn(due.late ? "font-medium text-destructive" : "text-muted-foreground", className)} title={due.exact}>{due.text}</span> : <span className={cn("text-muted-foreground", className)}>No due date</span>;
}
