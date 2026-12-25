import { Link, useSearch } from "wouter";
import { BookOpen, ChevronRight } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import type { AdvisorReference, SalesScript } from "@shared/sales-advisor-guidance";

export function SalesScriptLibrary() {
  const requested = new URLSearchParams(useSearch()).get("script");
  const { user } = useAuth();
  const path = "/api/training/sales-scripts";
  const { data, isPending, isError, refetch } = useQuery<SalesScript[]>({
    queryKey: [path, user?.id], enabled: !!user?.id, queryFn: async () => (await apiRequest("GET", path)).json(),
  });
  const staffTest = useMutation<{ tailored: boolean; answer: string; references: AdvisorReference[] }>({
    mutationFn: async () => (await apiRequest("POST", "/api/training/call-assist/staff-test", {})).json(),
  });
  if (isPending) return <p role="status" className="p-4 text-sm text-muted-foreground">Loading sales scripts…</p>;
  if (isError) return <div role="status" className="flex items-center gap-3 p-4 text-sm">Couldn’t load sales scripts. <Button className="min-h-11" variant="outline" onClick={() => refetch()}>Try again</Button></div>;
  const script = data?.find(item => item.id === (requested ?? "comparison")) ?? data?.[0];
  if (!script) return <p className="p-4 text-sm text-muted-foreground">There are no sales scripts available.</p>;
  return (
    <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-[minmax(14rem,1fr)_minmax(0,2.5fr)]" data-testid="sales-script-library">
      <nav aria-label="Sales scripts" className="border-b bg-muted/30 p-3 md:border-b-0 md:border-r">
        <h2 className="px-2 pb-2 text-sm font-semibold">Sales scripts</h2>
        {data?.map(({ id: key, title }) => (
          <Link key={key} href={"/dashboard/training?tab=scripts&script=" + key} aria-current={key === script.id ? "page" : undefined}
            className="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold aria-[current=page]:text-primary">
            {title}<ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </Link>
        ))}
      </nav>
      <article className="space-y-5 p-5 sm:p-7">
        <h2 className="flex items-start gap-2 text-xl font-semibold"><BookOpen className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{script.title}</h2>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">What to say</h3>
          <blockquote className="border-l-2 border-primary/60 bg-primary/5 px-4 py-3 text-sm leading-relaxed">{script.say}</blockquote>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div><h3 className="text-sm font-semibold">What to ask next</h3><p className="mt-1 text-sm leading-relaxed">{script.ask}</p></div>
          <div><h3 className="text-sm font-semibold">Next step</h3><p className="mt-1 text-sm leading-relaxed">{script.next}</p></div>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-2 border-t pt-3 text-sm">
          {script.references.map(ref => <li key={ref.href}><a href={ref.href} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-2">{ref.title}</a></li>)}
        </ul>
        {user?.role === "admin" && script.id === "contract" && (
          <section className="space-y-2 rounded-lg border bg-muted/25 p-4" aria-label="Staff Call Assist test">
            <h3 className="text-sm font-semibold">Staff Call Assist test</h3>
            <p className="text-xs text-muted-foreground">Try a fictional contract objection from an auto shop.</p>
            <Button variant="outline" className="min-h-11" onClick={() => staffTest.mutate()} disabled={staffTest.isPending}>
              {staffTest.isPending ? "Running test…" : "Run staff test"}
            </Button>
            {staffTest.isError && <p role="status" className="text-sm text-destructive">The staff test couldn’t run. Try again.</p>}
            {staffTest.data && <div role="status" className="space-y-2 border-t pt-3 text-sm">
              <p className="font-medium">{staffTest.data.tailored ? "Tailored test response" : "Library script · tailored response unavailable"}</p>
              <p className="whitespace-pre-wrap">{staffTest.data.answer}</p>
              <ul className="flex flex-wrap gap-3">
                {staffTest.data.references.map(ref => <li key={ref.href}><a className="text-primary underline underline-offset-2" href={ref.href}>{ref.title}</a></li>)}
              </ul>
            </div>}
          </section>
        )}
      </article>
    </div>
  );
}
