import type { ReactNode } from "react";

/** Label and value pairs, two to a row. */
export function Facts({ items }: { items: ReadonlyArray<readonly [label: string, value: ReactNode]> }) {
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">{items.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl>;
}
