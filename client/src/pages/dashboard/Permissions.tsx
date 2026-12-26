import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { Fragment, useState, useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { plural } from "@shared/crm-format";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { accessByArea, accessDetail, STAFF_ROLES, type StaffRole } from "@/lib/permission-summary";

const ROLE_NAMES = { admin: "Admin", manager: "Manager", agent: "Agent" } as const;
/** Rows on one page. The whole list is about 2,000 routes, which is far more than one screen should draw. */
const ROUTES_PER_PAGE = 50;

type RouteAccess = "public" | "authenticated" | "role" | "unknown";

interface GuardProvenance {
  source: "mount" | "route";
  mountPath: string;
  roles: string[];
}

interface RoutePermission {
  method: string;
  path: string;
  access?: RouteAccess;
  requiredRoles: string[];
  guards?: GuardProvenance[];
  unresolved?: string;
}

interface RoutePermissionsResponse {
  status?: "ok";
  routes: RoutePermission[];
  summary?: { total: number; public: number; authenticated: number; role: number; unknown: number; unresolvedMounts: number };
  unsupported?: string[];
  generatedAt?: string;
}

const methodColor = (m: string): "default" | "secondary" | "destructive" | "outline" => {
  switch (m) {
    case "GET": return "secondary";
    case "POST": return "default";
    case "PUT":
    case "PATCH": return "outline";
    case "DELETE": return "destructive";
    default: return "outline";
  }
};

const roleBadge = (role: string): "default" | "secondary" | "destructive" | "outline" => {
  if (role === "admin") return "destructive";
  if (role === "manager") return "default";
  if (role === "any-authenticated") return "secondary";
  if (role === "public") return "outline";
  return "secondary";
};

const ACCESS_LABEL: Record<RouteAccess, string> = {
  public: "Public",
  authenticated: "Signed in",
  role: "Limited to",
  unknown: "Not confirmed",
};

export default function Permissions() {
  const { user } = useAuth();
  // Role denial comes first so a non-admin never mounts the census reader or requests it.
  if (user?.role !== "admin") {
    return (
      <Card data-testid="card-access-denied">
        <CardContent className="p-6">
          <p className="text-muted-foreground" data-testid="text-access-denied">
            You do not have permission to view this page.
          </p>
        </CardContent>
      </Card>
    );
  }
  return <PermissionsInventory />;
}

/** One row per part of the CRM. Read from the running server's own rules, so it cannot drift from what people can really do. */
function RoleSummary({ routes }: { routes: RoutePermission[] }) {
  const areas = useMemo(() => accessByArea(routes), [routes]);
  const [open, setOpen] = useState<{ area: string; role: StaffRole } | null>(null);
  const isOpen = (area: string, role: StaffRole) => open?.area === area && open.role === role;
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <table className="w-full table-fixed text-sm" data-testid="table-role-summary">
        <caption className="sr-only">What each role can use in each part of the CRM</caption>
        <thead className="border-b text-left text-muted-foreground"><tr><th scope="col" className="w-[34%] px-3 py-2 font-medium md:w-2/5 md:px-4">Part of the CRM</th>{STAFF_ROLES.map(role => <th key={role} scope="col" className="px-2 py-2 font-medium md:px-4">{ROLE_NAMES[role]}</th>)}</tr></thead>
        <tbody className="divide-y">{areas.map(area => (
          <Fragment key={area.id}>
          <tr data-testid={`row-area-${area.id}`}><th scope="row" className="break-words px-3 py-1 text-left font-medium md:px-4">{area.name}</th>
            {STAFF_ROLES.map(role => <td key={role} className="px-1 py-1 md:px-2">{["Everything", "No access"].includes(area.access[role])
              ? <span className={`inline-flex min-h-11 items-center px-1 md:px-2 ${area.access[role] === "No access" ? "text-muted-foreground" : ""}`}>{area.access[role]}</span>
              : <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-left underline decoration-dotted underline-offset-4 hover:bg-muted md:px-2" aria-expanded={isOpen(area.id, role)} aria-controls={isOpen(area.id, role) ? "role-access-detail" : undefined}
                  aria-label={`${area.access[role]}: ${ROLE_NAMES[role]}, ${area.name}. Show the exact list`} onClick={() => setOpen(isOpen(area.id, role) ? null : { area: area.id, role })} data-testid={`button-access-${area.id}-${role}`}>{area.access[role]}<ChevronDown className={`h-3.5 w-3.5 shrink-0 ${isOpen(area.id, role) ? "rotate-180" : ""}`} aria-hidden="true" /></button>}</td>)}</tr>
          {open?.area === area.id && <tr><td colSpan={STAFF_ROLES.length + 1} className="bg-muted/30 px-3 py-3 md:px-4"><AccessDetail id="role-access-detail" area={area.name} role={open.role} {...accessDetail(area.rules, open.role)} /></td></tr>}
          </Fragment>
        ))}</tbody>
      </table>
    </div>
  );
}

/** What one role can and cannot do in one part, taken from the same rules as the word above it. */
function AccessDetail({ id, area, role, can, cannot }: { id: string; area: string; role: StaffRole; can: string[]; cannot: string[] }) {
  const list = (title: string, items: string[]) => !!items.length && <div className="min-w-0"><p className="font-medium">{title} ({items.length})</p><ul className="mt-1 list-disc space-y-0.5 break-words pl-5">{items.map(item => <li key={item}>{item}</li>)}</ul></div>;
  return <div id={id} role="region" aria-label={`${ROLE_NAMES[role]}: ${area}`} className="grid gap-4 md:grid-cols-2" data-testid="role-access-detail">{list(`${ROLE_NAMES[role]} can`, can)}{list(`${ROLE_NAMES[role]} cannot`, cannot)}</div>;
}

function PermissionsInventory() {
  const [filter, setFilter] = useState("");
  const [access, setAccess] = useState<RouteAccess | "all">("all");
  const [page, setPage] = useState(0);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<RoutePermissionsResponse>({
    queryKey: ["/api/admin/route-permissions"],
    retry: false,
  });

  const filtered = useMemo(() => {
    const routes = (data?.routes ?? []).filter((r) => access === "all" || (r.access ?? "unknown") === access);
    if (!filter.trim()) return routes;
    const q = filter.trim().toLowerCase();
    return routes.filter(
      (r) =>
        r.path.toLowerCase().includes(q) ||
        r.method.toLowerCase().includes(q) ||
        (r.access ?? "").toLowerCase().includes(q) ||
        r.requiredRoles.some((role) => role.toLowerCase().includes(q))
    );
  }, [data, filter, access]);
  const pages = Math.max(1, Math.ceil(filtered.length / ROUTES_PER_PAGE));
  const current = Math.min(page, pages - 1), first = current * ROUTES_PER_PAGE;
  const shown = filtered.slice(first, first + ROUTES_PER_PAGE);

  return (
    <div className="space-y-4" data-testid="page-permissions">
      <PageHeader
        headingLevel={2}
        title="Permissions"
        subtitle="What each role can use. Agents also only see records they own or that are shared with them. Choose a word such as Most to see the exact list. To change someone's role, open People."
        data-testid="text-permissions-title"
      />

      {isLoading ? (
        <CrmDataState state="loading" message="Loading permissions…" />
      ) : isError || !data ? (
        <div data-testid="permissions-error">
          <CrmDataState
            state="unavailable"
            message="The permissions list could not be loaded. Nothing has changed. Try again."
            onRetry={() => void refetch()}
          />
        </div>
      ) : (
        <>
          <RoleSummary routes={data.routes} />
          <TechnicalSection title="Every address on the server" hint={`(${data.routes.length.toLocaleString("en-US")}, for a developer)`} testId="permissions-technical">
      <div className="flex flex-wrap items-center gap-2">
      <Input
        placeholder="Search by address, method or role"
        aria-label="Filter routes by path, method, access or role"
        value={filter}
        onChange={(e) => { setFilter(e.target.value); setPage(0); }}
        className="min-w-0 max-sm:basis-full sm:max-w-md sm:flex-1"
        data-testid="input-filter-permissions"
      />
      <Select value={access} onValueChange={(v) => { setAccess(v as RouteAccess | "all"); setPage(0); }}>
        <SelectTrigger className="w-full sm:w-52" aria-label="Filter by who has access" data-testid="select-permission-access"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All access</SelectItem>
          <SelectItem value="role">Limited to certain roles</SelectItem>
          <SelectItem value="authenticated">Anyone signed in</SelectItem>
          <SelectItem value="public">Public</SelectItem>
          <SelectItem value="unknown">Not confirmed</SelectItem>
        </SelectContent>
      </Select>
      </div>
          {data.summary && (
            <p className="text-xs text-muted-foreground" data-testid="text-permissions-summary">
              {data.summary.role.toLocaleString("en-US")} limited to certain roles · {data.summary.authenticated.toLocaleString("en-US")} for anyone signed in · {data.summary.public.toLocaleString("en-US")} public ·{" "}
              {data.summary.unknown.toLocaleString("en-US")} not confirmed (treated as a gap, not as public)
              {data.summary.unresolvedMounts > 0 ? ` · ${plural(data.summary.unresolvedMounts, "group")} not recorded` : ""}
              {isFetching ? " · refreshing…" : ""}
            </p>
          )}
          {(data.unsupported?.length ?? 0) > 0 && (
            <div className="text-xs" role="note" data-testid="text-permissions-unsupported">
              <p className="text-amber-700 dark:text-amber-400">{plural(data.unsupported!.length, "entry", "entries")} could not be listed, so this page is not complete.</p>
              <TechnicalDetails text={data.unsupported!.join("; ")} testId="permissions-unsupported-details" />
            </div>
          )}
          <div className="crm-dense-worklist border rounded-md overflow-x-auto">
            <Table data-testid="table-permissions">
              <TableHeader className="max-md:sr-only">
                <TableRow>
                  <TableHead className="w-20" data-testid="th-method">Method</TableHead>
                  <TableHead data-testid="th-path">Address</TableHead>
                  <TableHead data-testid="th-roles">Access</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r, i) => (
                  <TableRow key={`${r.method}-${r.path}-${first + i}`} className="max-md:grid max-md:grid-cols-[5rem_1fr] max-md:items-center" data-testid={`row-route-${i}`}>
                    <TableCell data-testid={`text-method-${i}`}>
                      <Badge variant={methodColor(r.method)} className="text-xs font-mono">
                        {r.method}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs break-all" data-testid={`text-path-${i}`}>
                      {r.path}
                    </TableCell>
                    <TableCell className="max-md:col-span-2 max-md:pt-0" data-testid={`cell-roles-${i}`}>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-xs text-muted-foreground">{ACCESS_LABEL[r.access ?? "unknown"]}</span>
                        {r.requiredRoles.map((role) => (
                          <Badge key={role} variant={roleBadge(role)} className="text-xs">
                            {role}
                          </Badge>
                        ))}
                      </div>
                      {r.guards?.some((g) => g.source === "mount") && (
                        <p className="mt-1 text-xs text-muted-foreground font-mono break-all">
                          {r.guards!.map((g) => `${g.source === "mount" ? g.mountPath : "route"}: ${g.roles.join("|")}`).join(" → ")}
                        </p>
                      )}
                      {r.unresolved && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{r.unresolved}</p>}
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground" data-testid="text-no-routes">
                      Nothing matches these filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground" data-testid="text-route-count">
              {filtered.length === 0 ? "Showing 0" : `Showing ${first + 1} to ${first + shown.length}`} of {filtered.length.toLocaleString("en-US")} routes{filtered.length === data.routes.length ? "" : ` (${data.routes.length.toLocaleString("en-US")} in total)`}.
            </p>
            {pages > 1 && <nav aria-label="Permissions pages" className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)} data-testid="button-permissions-previous">Previous</Button>
              <span className="text-xs text-muted-foreground">Page {current + 1} of {pages}</span>
              <Button variant="outline" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} data-testid="button-permissions-next">Next</Button>
            </nav>}
          </div>
          </TechnicalSection>
        </>
      )}
    </div>
  );
}
