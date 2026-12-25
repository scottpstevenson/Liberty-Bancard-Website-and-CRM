import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { plainLabel } from "@/lib/plain-label";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import type { CatalogClass, CatalogPackage, CatalogTruth, ReadinessFact } from "@shared/catalog-truth-contract";

export const CATALOG_TRUTH_URL = "/api/admin/catalog-truth";

export interface CatalogTruthViewProps {
  data?: CatalogTruth | null;
  error?: Error | null;
  isLoading?: boolean;
  onRetry?: () => void;
}

const CLASS_LABEL: Record<CatalogClass, string> = {
  current: "In use", template: "Drafts", historical: "Past", uninstalled: "Planned", unresolved: "Needs review",
};

/** What a sales owner needs to know about one package. The nine separate facts stay in Technical details. */
function packageStatus(pkg: CatalogPackage): string {
  const r = pkg.readiness;
  if (pkg.catalogClass === "unresolved") return "Needs review before it can be used.";
  if (pkg.catalogClass === "historical") return "No longer used.";
  if (pkg.catalogClass === "template") return "A draft. Not in use yet.";
  const ready = r.qualified.state === "yes" ? "Passed its checks" : r.qualified.state === "no" ? "Has not passed its checks" : "Its checks could not be read";
  const paused = r.paused.state === "yes" ? "the sequence is paused" : r.paused.state === "no" ? "the sequence is not paused" : "whether the sequence is paused is not known";
  return `${ready}, and ${paused}.`;
}

function PackageRow({ pkg }: { pkg: CatalogPackage }) {
  const r = pkg.readiness;
  const facts: Array<[string, ReadinessFact]> = [
    ["installed", r.configured], ["selected", r.selected], ["content verified", r.contentVerified], ["qualified", r.qualified], ["sequence paused", r.paused],
    ["status active", r.statusActive], ["runtime selected", r.runtimeSelected], ["operational evidence", r.operationalEvidence], ["native effect", r.nativeEffectVerified],
  ];
  return (
    <div className="rounded-md border p-3 text-sm" data-testid={`catalog-package-${pkg.packageKey}`}>
      <p className="font-medium">{plainLabel(pkg.vertical)}</p>
      <p className="text-muted-foreground">{packageStatus(pkg)}</p>
      <details className="mt-1 text-xs text-muted-foreground">
        <summary className="min-h-8 cursor-pointer select-none font-medium">Technical details</summary>
        <div className="space-y-1 break-words rounded border bg-muted/30 p-2">
          <p>{pkg.packageKey}, {pkg.lifecycleState}</p>
          <p>version {pkg.packageVersionId} · campaign #{pkg.campaignId} · sequence #{pkg.sequenceId}{pkg.pinsResolved ? "" : " · pin does not resolve"}</p>
          {pkg.catalogClass === "unresolved" && <p>{pkg.classReason}</p>}
          <ul>{facts.map(([label, fact]) => <li key={label} title={fact.basis} data-testid={`fact-${label}`}>{label}: {fact.state}</li>)}</ul>
          {r.qualified.state !== "yes" && <p>Qualification: {r.qualified.basis}</p>}
        </div>
      </details>
    </div>
  );
}

function isDenied(error: Error) {
  return /^(401|403)\b/.test(error.message);
}

/** Pure view so every state (loading, denied, unavailable, empty, populated) can be mounted without a network. */
export function CatalogTruthView({ data, error, isLoading, onRetry }: CatalogTruthViewProps) {
  const header = (
    <CardHeader>
      <CardTitle className="text-base">Campaign packages</CardTitle>
      <CardDescription>
        A package is one campaign with its emails and sequence, for one industry. Being in use does not mean it may send.
      </CardDescription>
    </CardHeader>
  );
  if (isLoading && !data && !error) {
    return <Card data-testid="catalog-truth-loading">{header}<CardContent><p className="text-sm text-muted-foreground">Loading campaign packages…</p></CardContent></Card>;
  }
  if (error) {
    const denied = isDenied(error);
    return (
      <Card data-testid={denied ? "catalog-truth-denied" : "catalog-truth-unavailable"}>
        {header}
        <CardContent className="space-y-2">
          <p className="text-sm">
            {denied
              ? "Your role cannot see campaign packages. Ask an administrator if you need them."
              : "Campaign packages could not be loaded. The counts are unknown, not zero."}
          </p>
          {!denied && onRetry && <Button variant="outline" size="sm" onClick={onRetry} data-testid="button-catalog-retry">Try again</Button>}
        </CardContent>
      </Card>
    );
  }
  if (!data || !data.available || !data.counts) {
    return (
      <Card data-testid="catalog-truth-unavailable">
        {header}
        <CardContent className="space-y-2">
          <p className="text-sm">Campaign packages could not be loaded. The counts are unknown, not zero.</p>
          {onRetry && <Button variant="outline" size="sm" onClick={onRetry} data-testid="button-catalog-retry">Try again</Button>}
        </CardContent>
      </Card>
    );
  }

  const current = data.packages.filter((p) => p.catalogClass === "current");
  const groups: Array<{ cls: CatalogClass; label: string; packages: CatalogPackage[] }> = (["template", "historical", "unresolved"] as const)
    .map((cls) => ({ cls, label: CLASS_LABEL[cls], packages: data.packages.filter((p) => p.catalogClass === cls) }));
  const c = data.counts;
  return (
    <Card data-testid="catalog-truth-ok">
      {header}
      <CardContent className="space-y-3">
        <p className="text-sm" data-testid="catalog-class-counts">
          {(Object.keys(CLASS_LABEL) as CatalogClass[]).map((cls, i) => <span key={cls}>{i > 0 && ", "}<span className="whitespace-nowrap">{`${CLASS_LABEL[cls]}: ${c[cls]}`}</span></span>)}
        </p>
        <p className="text-xs text-muted-foreground">These count campaigns and sequences. Planned ones have not been set up yet. As of {formatBusinessDateTime(data.asOf)}.</p>
        <div className="space-y-2" data-testid="catalog-current-packages">
          <div className="text-sm font-medium">In use for South Florida</div>
          {current.length === 0
            ? <p className="text-sm text-muted-foreground">No campaign package is in use yet.</p>
            : current.map((p) => <PackageRow key={p.packageVersionId} pkg={p} />)}
        </div>
        {groups.map((g) => g.packages.length > 0 && (
          <details key={g.cls} data-testid={`catalog-group-${g.cls}`}>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium md:min-h-9">{g.label} ({g.packages.length})</summary>
            <div className="mt-2 space-y-2">{g.packages.map((p) => <PackageRow key={p.packageVersionId} pkg={p} />)}</div>
          </details>
        ))}
        <p className="text-sm text-muted-foreground" data-testid="catalog-cr06-state">
          {data.cr06.state === "unavailable" ? "Pilot programs could not be counted. That is not zero." : data.cr06.state === "empty" ? "No pilot programs have been loaded. This does not affect packages already in use." : `${data.cr06.governedArtifacts} pilot program items are loaded.`}
          {" "}{data.cro07.productionConnected ? "Email delivery is connected." : "Email delivery is not connected, so nothing can be sent from here."}
        </p>
        <details className="text-xs text-muted-foreground">
          <summary className="min-h-8 cursor-pointer select-none font-medium">Technical details</summary>
          <div className="space-y-1 break-words rounded border bg-muted/30 p-2">
            {data.uninstalledPackageKeys.length > 0 && <p data-testid="catalog-uninstalled">Planned, not installed: {data.uninstalledPackageKeys.join(", ")}</p>}
            <p>{data.cr06.note}</p><p>{data.cro07.note}</p><p>{data.statusActiveSequences.note}</p>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

export function CatalogTruthPanel() {
  const q = useQuery<CatalogTruth>({ queryKey: [CATALOG_TRUTH_URL] });
  return <CatalogTruthView data={q.data} error={q.error as Error | null} isLoading={q.isLoading} onRetry={() => { void q.refetch(); }} />;
}

/** Message for the pilot programs list. An empty or unreadable list never recommends loading programs. */
export function describeCr06Programs(state: { programs: number; error?: Error | null; loading?: boolean }): string | null {
  if (state.loading) return "Loading pilot programs…";
  if (state.error) return isDenied(state.error) ? "Your role cannot see pilot programs." : "Pilot programs could not be loaded. How many there are is unknown, not zero.";
  if (state.programs === 0) return "No pilot programs have been loaded. This does not affect campaign packages already in use.";
  return null;
}

/** Counts by actual class. Only the ones that need review ask for a person. */
export function describeCr06ObjectClasses(legacy?: { campaigns: Array<{ catalogClass?: string }>; sequences: Array<{ catalogClass?: string }> } | null): string {
  if (!legacy) return "Campaigns and sequences could not be counted.";
  const tally = (list: Array<{ catalogClass?: string }>) => {
    const t: Record<string, number> = {};
    for (const x of list) t[x.catalogClass ?? "unclassified"] = (t[x.catalogClass ?? "unclassified"] ?? 0) + 1;
    return t;
  };
  const c = tally(legacy.campaigns); const s = tally(legacy.sequences);
  const part = (k: string, label: string) => `${label}: ${plural(c[k] ?? 0, "campaign")}, ${plural(s[k] ?? 0, "sequence")}`;
  return `${[part("current", "In use"), part("template", "Drafts"), part("historical", "Past"), part("unresolved", "Needs review")].join(". ")}.`;
}
