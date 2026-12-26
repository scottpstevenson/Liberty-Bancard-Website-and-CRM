import { useLocation, useSearch } from "wouter";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";
import { PageTabs } from "@/components/crm/PageTabs";
import { SendingConnections, useGmailReturn } from "@/components/sending/SendingConnections";
import { SendingStatus } from "@/components/sending/SendingStatus";
import { PageHeadingLevel } from "@/components/ui/page-header";
import { hubTabs, hubTabState, typedTabUrl } from "@/lib/crm-destination-state";
import DeliverabilitySettings from "./DeliverabilitySettings";
import EmailHealth from "./EmailHealth";
import InboxHealth from "./InboxHealth";

const TABS = [
  { value: "status", label: "Status", testId: "tab-sending-status" },
  { value: "inbox-health", label: "Inboxes", testId: "tab-deliverability-inbox" },
  { value: "email-health", label: "Connections", testId: "tab-deliverability-email" },
  { value: "limits", label: "Limits and test mode", testId: "tab-sending-limits" },
];

/** The one page about sending. The old readiness, pre-send check and settings addresses open it too, on the tab that took over their work. */
export default function DeliverabilityHub() {
  const search = useSearch();
  const [path, navigate] = useLocation();
  useGmailReturn();
  const usual = path === "/dashboard/deliverability-settings" ? "limits" : "status";
  const selector = hubTabState<string>(search, hubTabs.deliverability, [usual, ...hubTabs.deliverability.filter(tab => tab !== usual)]);
  const tab = selector.value;
  // A user choice is a new history entry; registered context such as contactId is preserved.
  const goTab = (v: string) => navigate(typedTabUrl("/dashboard/deliverability-hub", search, window.location.hash, { tab: v }));

  return (
    <div className="space-y-4">
      <CrmPageHeader title="Sending" titleTestId="text-sending-title" description="Whether outreach is on, what still has to be in place, and the inboxes it leaves from." />
      <PageHeadingLevel level={2}>
        {selector.issues.length > 0 && (
          <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="hub-selection-issue">{selector.issues[0].reason}</p>
        )}
        <PageTabs label="Sending section" value={tab} tabs={TABS} onChange={goTab} selectTestId="select-sending-tab">
          {tab === "status" ? <SendingStatus />
            : tab === "inbox-health" ? <InboxHealth />
            : tab === "email-health" ? <div className="space-y-4"><EmailHealth /><SendingConnections /></div>
            : <DeliverabilitySettings />}
        </PageTabs>
      </PageHeadingLevel>
    </div>
  );
}
