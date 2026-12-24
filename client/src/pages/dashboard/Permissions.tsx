import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { plural } from "@shared/crm-format";
import { CrmDataState } from "@/components/crm/CrmPresentation";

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
        subtitle="Who can use each part of the system. This list is read from the running server and cannot be edited here."
        data-testid="text-permissions-title"
      />

      <div className="flex flex-wrap items-center gap-2">
      <Input
        placeholder="Search by address, method or role"
        aria-label="Filter routes by path, method, access or role"
        value={filter}
        onChange={(e) => { setFilter(e.target.value); setPage(0); }}
        className="min-w-0 flex-1 sm:max-w-md"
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
        </>
      )}
    </div>
  );
}
