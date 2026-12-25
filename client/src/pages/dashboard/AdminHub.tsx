import { lazy, Suspense, type ReactNode } from "react";
import { useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Link } from "wouter";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeadingLevel } from "@/components/ui/page-header";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { GhlInboundSyncSummary } from "@/components/dashboard/GhlInboundSyncSummary";
import { adminSelectorState, type adminTabs } from "@/lib/crm-destination-state";

// Every Administration child is lazy: only the selected, authorized child is fetched and mounted.
const UserManagement = lazy(() => import("./UserManagement"));
const Permissions = lazy(() => import("./Permissions"));
const AuditLogs = lazy(() => import("./AuditLogs"));
const ConsentAudit = lazy(() => import("./ConsentAudit"));
const PciAssessment = lazy(() => import("./PciAssessment"));
const AgentManagement = lazy(() => import("./AgentManagement"));
const InformationFlow = lazy(() => import("./InformationFlow"));
const PreDeployGateResult = lazy(() => import("./PreDeployGateResult"));
const AutomationRegistry = lazy(() => import("./AutomationRegistry"));
const SettingsIntegrations = lazy(() => import("./SettingsIntegrations"));

type AdminTab = typeof adminTabs[number];
const TAB_LABEL: Record<AdminTab, string> = {
  "users": "User management", "permissions": "Permissions", "audit-log": "Audit log", "consent": "Consent history",
  "pci": "PCI self-assessment", "agents": "Agent management", "integrations": "Integrations", "ghl": "GHL integration",
  "info-flow": "Information flow", "gate-result": "Checks before an update", "automations": "Automations",
};

function Child({ children }: { children: ReactNode }) {
  return <PageHeadingLevel level={2}><Suspense fallback={<div className="py-12 text-center text-muted-foreground animate-pulse" role="status">Loading…</div>}>{children}</Suspense></PageHeadingLevel>;
}

export default function AdminHub() {
  const { user } = useAuth();
  const search = useSearch();
  // "ghl" tab used to mount a second copy of GhlIntegrationHub; it now just
  // links out to the single canonical /dashboard/ghl-integration route so the
  // integration only has one mount point in the app.
  const selector = adminSelectorState(search, user?.role ?? undefined);
  const { tab, permitted } = selector;
  const isAdmin = user?.role === "admin";
  const refused = selector.issues.find(issue => issue.kind !== "conflict");
  const can = (t: AdminTab) => permitted.includes(t);

  return (
    <CrmPage className="space-y-4" data-testid="page-administration">
      {/* The section rows above the page (Settings sections) are the visible navigation; each child shows its own title. */}
      <div className="sr-only"><CrmPageHeader headingLevel={1} title="Settings" /></div>
      {refused && (
        <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="admin-selection-issue">{refused.kind === "forbidden" ? "Your account cannot open that Settings page." : "That Settings page was not found."} Showing {TAB_LABEL[tab]} instead.</p>
      )}
      <section aria-label={TAB_LABEL[tab]}>
        {isAdmin && tab === "users" && <Child><UserManagement /></Child>}
        {isAdmin && tab === "permissions" && <Child><Permissions /></Child>}
        {isAdmin && tab === "audit-log" && <Child><AuditLogs /></Child>}
        {tab === "consent" && <Child><ConsentAudit /></Child>}
        {tab === "pci" && <Child><PciAssessment /></Child>}
        {can("agents") && tab === "agents" && <Child><AgentManagement /></Child>}
        {can("integrations") && tab === "integrations" && (
          <Child><SettingsIntegrations /></Child>
        )}
        {can("ghl") && tab === "ghl" && (
            <div className="flex flex-col items-start gap-3 py-4 text-sm text-muted-foreground">
              <p>GoHighLevel settings have their own page.</p>
              {isAdmin && <GhlInboundSyncSummary enabled />}
              <Link href="/dashboard/ghl-integration">
                <Button variant="outline" className="min-h-11 gap-2" data-testid="link-admin-ghl-integration">
                  Open GoHighLevel settings <ExternalLink className="h-4 w-4" />
                </Button>
              </Link>
            </div>
        )}
        {isAdmin && tab === "info-flow" && <Child><InformationFlow /></Child>}
        {isAdmin && tab === "gate-result" && <Child><PreDeployGateResult /></Child>}
        {isAdmin && tab === "automations" && <Child><AutomationRegistry /></Child>}
      </section>
    </CrmPage>
  );
}
