import type { ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
/** The single actions menu of a row, card or record header. */
export function RowMenu({ label, children, testId, text }: { label: string; children: ReactNode; testId?: string; text?: string }) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" variant={text ? "outline" : "ghost"} className={text ? "min-h-11 max-sm:w-11 max-sm:p-0" : "h-11 w-11 shrink-0 p-0"} aria-label={label} title={text ? undefined : "Actions"} data-testid={testId}>{text && <span className="max-sm:sr-only">{text}</span>}<MoreHorizontal className="h-4 w-4" aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="min-w-52 [&_[role=menuitem]]:min-h-10 max-md:[&_[role=menuitem]]:min-h-11" onClick={(event) => event.stopPropagation()}>{children}</DropdownMenuContent>
  </DropdownMenu>;
}
