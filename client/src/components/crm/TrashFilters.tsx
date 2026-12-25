import { useState, type ReactNode } from "react";
import { FilterButton } from "@/components/crm/ListControls";
import { cn } from "@/lib/utils";

/** Search always shows. On a phone the other choices wait behind one button, so the records start near the top. */
export function TrashFilters({ search, count, children, testId }: { search: ReactNode; count: number; children: ReactNode; testId: string }) {
  const [open, setOpen] = useState(count > 0);
  return <div className="flex flex-wrap items-end gap-3">
    <div className="min-w-0 flex-1 basis-0 text-sm font-medium md:max-w-sm md:basis-56">{search}</div>
    <div className="md:hidden"><FilterButton count={count} open={open} onClick={() => setOpen((now) => !now)} testId={testId} /></div>
    <div className={cn("flex-wrap items-end gap-3 max-md:basis-full max-md:[&>*]:min-w-36 max-md:[&>*]:flex-1 md:flex", open ? "flex" : "hidden")}>{children}</div>
  </div>;
}
export const trashField = "mt-1 block h-11 w-full rounded-md border bg-background px-3 text-base font-normal md:text-sm";
