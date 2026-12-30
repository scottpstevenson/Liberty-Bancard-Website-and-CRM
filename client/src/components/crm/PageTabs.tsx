import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { ViewSelect } from "./ViewSelect";

export type PageTab = { value: string; label: string; testId?: string; badge?: ReactNode };
type RowProps = { label: string; value: string; tabs: ReadonlyArray<PageTab>; onChange: (value: string) => void; className?: string; testId?: string; selectTestId?: string; most?: number };

/** More than this wraps to several lines on a laptop, so the picker is used at every width. A page whose names are short may allow more. */
const MOST_TABS = 8;

/**
 * A page's own tabs, one step quieter than the area row above them. On phones they become one full-width
 * picker, so no tab hides past the edge. Goes inside <Tabs> with a TabsContent for every tab.
 */
export function PageTabsRow({ label, value, tabs, onChange, className, testId, selectTestId, most = MOST_TABS }: RowProps) {
  const long = tabs.length > most;
  return <>
    <ViewSelect label={label} value={value} options={tabs} onChange={onChange} testId={selectTestId} always={long} />
    <TabsList aria-label={label} data-testid={testId} data-long={long || undefined} className={cn("page-tabs", className)}>
      {tabs.map(tab => <TabsTrigger key={tab.value} value={tab.value} data-testid={tab.testId}>{tab.label}{tab.badge}</TabsTrigger>)}
    </TabsList>
  </>;
}

/** Tabs plus the panel they open. The children are the open tab's content. */
export function PageTabs({ children, panelClassName, ...row }: RowProps & { children: ReactNode; panelClassName?: string }) {
  return (
    <Tabs value={row.value} onValueChange={row.onChange}>
      <PageTabsRow {...row} />
      {row.tabs.map(tab => <TabsContent key={tab.value} value={tab.value} className={cn("mt-4", panelClassName)}>{tab.value === row.value ? children : null}</TabsContent>)}
    </Tabs>
  );
}
