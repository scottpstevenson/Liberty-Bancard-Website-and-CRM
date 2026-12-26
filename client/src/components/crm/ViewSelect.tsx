import { useId } from "react";

/** Phone form of a tab row: one labelled native select instead of tabs that wrap or scroll sideways. */
export function ViewSelect({ label, value, options, onChange, testId, always = false }: {
  label: string; value: string; onChange: (value: string) => void; testId?: string;
  /** Show it at every width, for lists too long for a row of tabs. */ always?: boolean;
  options: ReadonlyArray<{ value: string; label: string; group?: string }>;
}) {
  const id = useId();
  const groups = [...new Set(options.map(o => o.group ?? ""))];
  return (
    <div className={always ? "max-w-md" : "md:hidden"}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <select id={id} data-testid={testId} value={value} onChange={e => onChange(e.target.value)}
        className="block min-h-11 w-full rounded-md border bg-background px-3 text-base font-medium text-foreground">
        {groups.map(group => {
          const items = options.filter(o => (o.group ?? "") === group).map(o => <option key={o.value} value={o.value}>{o.label}</option>);
          return group ? <optgroup key={group} label={group}>{items}</optgroup> : items;
        })}
      </select>
    </div>
  );
}
