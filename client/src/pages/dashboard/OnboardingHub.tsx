import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import Onboarding from "./Onboarding";
import OnboardingBoard from "./OnboardingBoard";
import { c4WorkspaceSelection, c4WorkspaceUrl, onboardingViews } from "@/lib/crm-destination-state";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";

export default function OnboardingHub() {
  const search = useSearch();
  const state = c4WorkspaceSelection(search, "tab", onboardingViews, "overview");
  const [, navigate] = useLocation();
  const goTab = (value: string) => {
    if ((onboardingViews as readonly string[]).includes(value))
      navigate(c4WorkspaceUrl("/dashboard/onboarding", search, window.location.hash, "tab", onboardingViews, "overview", value as typeof onboardingViews[number]));
  };

  return (
    <Tabs value={state.value} onValueChange={goTab} className="min-w-0 space-y-4">
      <CrmPageHeader title="Onboarding" />
      {state.issues.length > 0 && <p className="rounded-md border-l-2 border-destructive bg-muted px-3 py-2 text-sm" role="status">{state.issues[0].reason}</p>}
      <PageTabsRow label="Onboarding view" value={state.value} onChange={goTab} tabs={[
        { value: "overview", label: "By stage", testId: "tab-onboarding-overview" },
        { value: "board", label: "Checklists", testId: "tab-onboarding-board" },
      ]} />
      <TabsContent value="overview"><Onboarding /></TabsContent>
      <TabsContent value="board"><OnboardingBoard /></TabsContent>
    </Tabs>
  );
}
