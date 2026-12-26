import { Redirect, useSearch } from "wouter";
import { hubTabs, typedTabUrl } from "@/lib/crm-destination-state";
import SdrDashboard from "./SdrDashboard";

/** The chat bot moved to AI and chat bot. Saved links to its old tab still open it. */
export default function SDRHub() {
  const search = useSearch();
  if (new URLSearchParams(search).get("tab") === hubTabs.aiChatBot[1]) return <Redirect replace to={typedTabUrl("/dashboard/automation", search, window.location.hash, { tab: "chatbot" })} />;
  return <SdrDashboard />;
}
