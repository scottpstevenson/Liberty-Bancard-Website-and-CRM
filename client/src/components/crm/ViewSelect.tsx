import { useId } from "react";

/** Phone form of a tab row: one labelled native select instead of tabs that wrap or scroll sideways.
 * With `always` it shows on every size, for a second choice under a page's tabs, so no page stacks two tab rows. */
export function ViewSelect({ label, value, options, onChange, testId, always = false }: {
  label: string; value: string; onChange: (value: string) => void; testId?: string; always?: boolean;
  options: ReadonlyArray<{ value: string; label: string; group?: string }>;
}) {
  const id = useId();
  const groups = [...new Set(options.map(o => o.group ?? ""))];
  return (
    <div className={always ? "flex flex-wrap items-center gap-x-3 gap-y-1" : "md:hidden"}>
      <label htmlFor={id} className={always ? "text-sm font-medium" : "sr-only"}>{label}</label>
      <select id={id} data-testid={testId} value={value} onChange={e => onChange(e.target.value)}
        className={`block min-h-11 w-full rounded-md border bg-background px-3 text-base font-medium text-foreground${always ? " sm:w-72 sm:text-sm" : ""}`}>
        {groups.map(group => {
          const items = options.filter(o => (o.group ?? "") === group).map(o => <option key={o.value} value={o.value}>{o.label}</option>);
          return group ? <optgroup key={group} label={group}>{items}</optgroup> : items;
        })}
      </select>
    </div>
  );
}
