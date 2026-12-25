import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { plainError } from "@/lib/report-error";
import { SEO } from "@/components/SEO";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface SeoCoverageRow {
  path: string;
  title: string;
  titleLength: number;
  description: string;
  descriptionLength: number;
  hasOgImage: boolean;
  hasJsonLd: boolean;
  inSitemap: boolean;
  noindex: boolean;
  ogTemplate: string;
  internalLinks: number;
  probed: boolean;
  warnings: string[];
}

interface SeoCoverageResponse {
  env: { gscVerificationConfigured: boolean; bingVerificationConfigured: boolean };
  totals: { total: number; indexable: number; noindex: number; withWarnings: number; inSitemap: number };
  rows: SeoCoverageRow[];
}

/** The server's finding, as something a person can act on. Unmatched text is shown under Technical details only. */
export function seoIssue(warning: string): string {
  const n = /\((\d+)[<>]/.exec(warning)?.[1];
  if (/^title too short/.test(warning)) return `Title is too short: ${n} characters, aim for 30 to 65.`;
  if (/^title too long/.test(warning)) return `Title is too long: ${n} characters, aim for 30 to 65.`;
  if (/^description too short/.test(warning)) return `Description is too short: ${n} characters, aim for 100 to 165.`;
  if (/^description too long/.test(warning)) return `Description is too long: ${n} characters, aim for 100 to 165.`;
  if (/^declared noindex/.test(warning)) return "This page should stay out of Google, but it does not say so.";
  if (/^HTTP 404/.test(warning)) return "The page was not found.";
  if (/^HTTP /.test(warning)) return "The page did not open.";
  const links = /^only (\d+) internal link/.exec(warning)?.[1];
  if (links) return `Links to ${links} other ${links === "1" ? "page" : "pages"} on the site; aim for 5 or more.`;
  if (/probe/.test(warning)) return "The page could not be checked.";
  return "Needs a look. See Technical details.";
}

const FIRST = 20;

export default function SeoHealth() {
  const [search, setSearch] = useState("");
  const [showOnlyWarnings, setShowOnlyWarnings] = useState(false);
  const [all, setAll] = useState(false);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery<SeoCoverageResponse>({
    queryKey: ["/api/admin/seo-coverage"],
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.rows
      .filter((r) => (!showOnlyWarnings || r.warnings.length > 0) && (!q || [r.path, r.title, r.description].some((x) => x.toLowerCase().includes(q))))
      .sort((a, b) => Number(b.warnings.length > 0) - Number(a.warnings.length > 0));
  }, [data, search, showOnlyWarnings]);
  const shown = all ? filtered : filtered.slice(0, FIRST);
  const yes = (row: SeoCoverageRow, value: boolean) => row.probed ? (value ? "Yes" : "No") : "Not checked";

  return (
    <div className="space-y-6">
      <SEO title="SEO Health" description="How each public page of the Liberty Bancard website is set up for search engines." path="/dashboard/seo-health" noindex />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-display font-bold" data-testid="text-seo-health-title">SEO health</h2>
          <p className="mt-1 text-sm text-muted-foreground">How each public page of the website is set up for Google and Bing.</p>
        </div>
        <Button variant="outline" className="min-h-11" onClick={() => refetch()} disabled={isRefetching} data-testid="button-refresh-seo">{isRefetching ? "Checking…" : "Check again"}</Button>
      </div>

      {isLoading && <CrmDataState state="loading" message="Checking every public page. This can take a minute." />}
      {isError && <CrmDataState state="unavailable" message={plainError(error, "The pages could not be checked.")} onRetry={() => void refetch()} />}

      {data && <>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border bg-card px-4 py-3 sm:grid-cols-5">
          {([["Pages", data.totals.total, "kpi-total"], ["Need work", data.totals.withWarnings, "kpi-warnings"], ["Can appear in Google", data.totals.indexable, "kpi-indexable"], ["Kept out of Google", data.totals.noindex, "kpi-noindex"], ["On the site map", data.totals.inSitemap, "kpi-sitemap"]] as const).map(([label, value, testId]) =>
            <div key={testId}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={testId}>{value}</dd></div>)}
        </dl>

        <section className="space-y-3" aria-labelledby="seo-pages">
          <h3 id="seo-pages" className="text-base font-semibold">Pages</h3>
          <div className="flex flex-wrap items-center gap-3">
            <Input type="search" aria-label="Search pages" placeholder="Search pages" value={search} onChange={(e) => setSearch(e.target.value)} className="min-h-11 w-full sm:w-72" data-testid="input-seo-filter" />
            <Button variant={showOnlyWarnings ? "default" : "outline"} className="min-h-11" aria-pressed={showOnlyWarnings} onClick={() => setShowOnlyWarnings((v) => !v)} data-testid="button-toggle-warnings">Only pages that need work</Button>
          </div>
          {filtered.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">{showOnlyWarnings && !search ? "No page needs work." : "No page matches. Clear the search to see them all."}</p>
          ) : (
            <ul className="divide-y rounded-lg border bg-card px-4" data-testid="table-seo-coverage">
              {shown.map((row) => { const id = row.path.replace(/[^a-z0-9]+/gi, "-"); return (
                <li key={row.path} className="py-3" data-testid={`row-seo-${id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="break-words text-sm font-medium">{row.title}</p><p className="break-all text-xs text-muted-foreground">{row.path}</p></div>
                    <a href={row.path} target="_blank" rel="noopener noreferrer" className="-my-2 inline-flex min-h-11 shrink-0 items-center text-sm underline underline-offset-2" aria-label={`Open ${row.path} in a new tab`} data-testid={`link-open-${id}`}>Open</a>
                  </div>
                  {row.warnings.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">{row.warnings.map((w) => <li key={w}>{seoIssue(w)}</li>)}</ul>}
                  <details className="text-xs text-muted-foreground"><summary className="inline-flex min-h-11 cursor-pointer items-center">{row.noindex ? "Kept out of Google" : "Can appear in Google"}{row.inSitemap ? ", on the site map" : ", not on the site map"} · Technical details</summary>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 pb-2 sm:grid-cols-5">
                      <div><dt>Title length</dt><dd className="text-foreground">{row.titleLength}</dd></div>
                      <div><dt>Description length</dt><dd className="text-foreground">{row.descriptionLength}</dd></div>
                      <div><dt>Share image (OG)</dt><dd className="text-foreground">{yes(row, row.hasOgImage)}</dd></div>
                      <div><dt>Structured data (JSON-LD)</dt><dd className="text-foreground">{yes(row, row.hasJsonLd)}</dd></div>
                      <div><dt>Links to other pages</dt><dd className="text-foreground" data-testid={`text-internal-links-${id}`}>{row.probed ? row.internalLinks : "Not checked"}</dd></div>
                      {row.warnings.length > 0 && <div className="col-span-full"><dt>Checker messages</dt><dd className="break-words text-foreground">{row.warnings.join("; ")}</dd></div>}
                    </dl></details>
                </li>); })}
            </ul>
          )}
          {filtered.length > FIRST && <Button variant="outline" className="min-h-11" aria-expanded={all} onClick={() => setAll((v) => !v)} data-testid="button-seo-show-all">{all ? "Show fewer" : `Show all ${filtered.length} pages`}</Button>}
        </section>

        <section className="space-y-2 rounded-lg border bg-card px-4 py-3" aria-labelledby="seo-owner">
          <h3 id="seo-owner" className="text-base font-semibold">Proof that Liberty owns the site</h3>
          <dl className="space-y-1 text-sm">{([["Google Search Console", data.env.gscVerificationConfigured], ["Bing Webmaster Tools", data.env.bingVerificationConfigured]] as const).map(([label, ok]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd>{ok ? "Set up" : "Not set up"}</dd></div>)}</dl>
          <details className="text-xs text-muted-foreground"><summary className="inline-flex min-h-11 cursor-pointer items-center">Technical details</summary><p>Whoever runs the server sets GSC_VERIFICATION and BING_VERIFICATION, then restarts it. Both tags are then added to every page.</p></details>
        </section>
      </>}
    </div>
  );
}
