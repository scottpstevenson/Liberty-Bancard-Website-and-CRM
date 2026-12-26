import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { PageHeadingLevel } from "@/components/ui/page-header";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { hubTabs, hubTabState, typedTabUrl } from "@/lib/crm-destination-state";
import GhlSettings, { GHL_SECTIONS, type GhlSection } from "./GhlSettings";
import GhlWorkflowManager from "./GhlWorkflowManager";
import GhlSequenceGuide from "./GhlSequenceGuide";

/** One row of tabs for everything about GoHighLevel. The addresses are the old ones: settings carry ?tab=settings&section=…. */
export default function GhlIntegrationHub() {
  const isAdmin = useAuth().user?.role === "admin";
  const search = useSearch();
  const [, navigate] = useLocation();
  const selector = hubTabState<string>(search, hubTabs.ghlIntegration, isAdmin ? hubTabs.ghlIntegration : (["sequence-guide"] as const));
  const address = new URLSearchParams(search);
  // Links to one piece of content carry no section; the content workspace is under Messages.
  const contentLink = address.has("content") || address.has("package");
  const [openedOn] = useState<GhlSection>(contentLink ? "messages" : "connection");
  const section = GHL_SECTIONS.find(item => item.value === address.get("section"))?.value ?? (contentLink ? "messages" : openedOn);
  const settings = selector.value === "settings", current = settings ? section : selector.value;
  const tabs = [...(isAdmin ? [...GHL_SECTIONS, { value: "workflow-ids", label: "Workflows", testId: "tab-ghl-workflow-ids" }] : []), { value: "sequence-guide", label: "Sequence guide", testId: "tab-ghl-sequence-guide" }];
  // A user choice is a new history entry; registered context such as contactId is preserved.
  const goTab = (value: string) => navigate(typedTabUrl("/dashboard/ghl-integration", search, window.location.hash, GHL_SECTIONS.some(item => item.value === value) ? { tab: "settings", section: value } : { tab: value }));

  return (
    <>
    {selector.issues.length > 0 && (
      <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="hub-selection-issue">That link did not match a page here, so you see another one.</p>
    )}
    <PageHeadingLevel level={2}>
    <Tabs value={current} onValueChange={goTab} className="space-y-4">
      {tabs.length > 1 && <PageTabsRow label="GoHighLevel" value={current} tabs={tabs} onChange={goTab} testId="tabs-ghl" selectTestId="select-ghl-section" />}
      {settings && <GhlSettings section={section} />}
      {isAdmin && <TabsContent value="workflow-ids"><GhlWorkflowManager /></TabsContent>}
      <TabsContent value="sequence-guide"><GhlSequenceGuide /></TabsContent>
    </Tabs>
    </PageHeadingLevel>
    </>
  );
}
