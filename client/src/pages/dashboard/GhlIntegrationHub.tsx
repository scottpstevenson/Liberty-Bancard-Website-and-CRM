import { PageHeadingLevel } from "@/components/ui/page-header";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { hubTabs, hubTabState, typedTabUrl } from "@/lib/crm-destination-state";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import GhlSettings from "./GhlSettings";
import GhlWorkflowManager from "./GhlWorkflowManager";
import GhlSequenceGuide from "./GhlSequenceGuide";

export default function GhlIntegrationHub() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const search = useSearch();
  const [, navigate] = useLocation();
  const selector = hubTabState<string>(search, hubTabs.ghlIntegration, isAdmin ? hubTabs.ghlIntegration : (["sequence-guide"] as const));
  const tab = selector.value;
  // A user choice is a new history entry; registered context such as contactId is preserved.
  const goTab = (v: string) => navigate(typedTabUrl("/dashboard/ghl-integration", search, window.location.hash, { tab: v }));

  return (
    <>
    {selector.issues.length > 0 && (
      <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="hub-selection-issue">That link did not match a page here, so you see another one.</p>
    )}
    <PageHeadingLevel level={2}>
    <Tabs value={tab} onValueChange={goTab} className="space-y-4">
      <PageTabsRow label="GoHighLevel section" value={tab} onChange={goTab} tabs={[
        ...(isAdmin ? [{ value: "settings", label: "Settings", testId: "tab-ghl-settings" }] : []),
        ...(isAdmin ? [{ value: "workflow-ids", label: "Workflow IDs", testId: "tab-ghl-workflow-ids" }] : []),
        { value: "sequence-guide", label: "Sequence Guide", testId: "tab-ghl-sequence-guide" },
      ]} />
      {isAdmin && <TabsContent value="settings"><GhlSettings /></TabsContent>}
      {isAdmin && <TabsContent value="workflow-ids"><GhlWorkflowManager /></TabsContent>}
      <TabsContent value="sequence-guide"><GhlSequenceGuide /></TabsContent>
    </Tabs>
    </PageHeadingLevel>
    </>
  );
}
