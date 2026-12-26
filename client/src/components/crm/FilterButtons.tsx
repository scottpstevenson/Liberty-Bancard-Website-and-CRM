import { cn } from "@/lib/utils";

export type FilterOption = { value: string; label: string; count?: number | null; testId?: string };

/** Buttons that narrow one list. Use these, not tabs, when the choice filters what is already on the page. */
export function FilterButtons({ label, value, options, onChange, className, testId }: {
  /** Read out before the buttons, such as "Application status". */
  label: string; value: string; options: ReadonlyArray<FilterOption>; onChange: (value: string) => void; className?: string; testId?: string;
}) {
  return (
    <div role="group" aria-label={label} data-testid={testId} className={cn("flex flex-wrap gap-2", className)}>
      {options.map(option => {
        const on = option.value === value;
        return (
          <button key={option.value} type="button" aria-pressed={on} onClick={() => onChange(option.value)} data-testid={option.testId}
            className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:min-h-9",
              on ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted")}>
            {option.label}{option.count != null && <span className={cn("tabular-nums", !on && "text-muted-foreground")}>{option.count.toLocaleString("en-US")}</span>}
          </button>
        );
      })}
    </div>
  );
}
