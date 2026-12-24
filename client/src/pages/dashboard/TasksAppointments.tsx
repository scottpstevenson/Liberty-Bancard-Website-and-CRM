import { useSearch } from "wouter";
import TasksPage from "./Tasks";
import CalendarPage from "./Calendar";
import { workWorkspaceState } from "@/lib/crm-destination-state";
import { CrmPage } from "@/components/crm/CrmPresentation";

export default function TasksAppointments() {
  const {tab,issues}=workWorkspaceState(useSearch());
  return <CrmPage className="crm-work-area space-y-4">
    {issues.length>0 && <p className="crm-state-panel" role="status">{issues[0].reason} Showing Tasks.</p>}
    {tab==="calendar"?<div data-testid="tab-content-calendar"><CalendarPage embedded /></div>:
      <div data-testid="tab-content-tasks"><TasksPage embedded /></div>}
  </CrmPage>;
}
