import { contactSections, type ContactSection } from "./crm-destination-state";

/**
 * The contact page shows seven tabs over the sections a link can name. A section keeps its address, so old links open
 * the right tab. On a phone Support sits under Details and Activity under Communications, which leaves five.
 */
export type ContactTab = "summary" | "communications" | "activity" | "deals" | "files" | "support" | "details";
type TabDef = { key: ContactTab; label: string; views: readonly ContactSection[] };

const summary: TabDef = { key: "summary", label: "Summary", views: ["overview"] };
const communications: TabDef = { key: "communications", label: "Communications", views: ["comm-timeline", "call-logs", "delivery-log"] };
const activity: TabDef = { key: "activity", label: "Activity", views: ["activity", "notes", "comments"] };
const deals: TabDef = { key: "deals", label: "Deals", views: ["deals", "tasks", "offer-intelligence", "sales-prep", "onboarding-stages", "live-processing"] };
const files: TabDef = { key: "files", label: "Files", views: ["documents", "rfis"] };
const support: TabDef = { key: "support", label: "Support", views: ["tickets", "chargebacks", "churn-risk", "nps"] };
const details: TabDef = { key: "details", label: "Details", views: ["relationships", "locations", "company-intelligence", "comm-health", "call-assist", "history"] };

export function contactTabs(phone: boolean): TabDef[] {
  return phone ? [summary, { ...communications, views: [...communications.views, ...activity.views] }, deals, files, { ...details, views: [...details.views.slice(0, -1), ...support.views, "history"] }]
    : [summary, communications, activity, deals, files, support, details];
}

/** The tabs this contact has, each with only the views it may show. */
export function contactTabsFor(phone: boolean, permitted: readonly ContactSection[]): TabDef[] {
  return contactTabs(phone).map(tab => ({ ...tab, views: tab.views.filter(view => permitted.includes(view)) })).filter(tab => tab.views.length > 0);
}

export const contactViewLabels: Record<ContactSection, string> = {
  overview: "Summary", activity: "Everything", notes: "Notes", "call-logs": "Calls", "comm-timeline": "All communications", "delivery-log": "Sent messages", comments: "Comments",
  deals: "Deals", tasks: "Tasks", "offer-intelligence": "Suggested offer", "sales-prep": "Sales prep", "onboarding-stages": "Onboarding stages", "live-processing": "Card sales",
  documents: "Documents", rfis: "Information requests", tickets: "Tickets", chargebacks: "Chargebacks", "churn-risk": "Risk of leaving", nps: "Survey answers",
  relationships: "About", locations: "Locations", "company-intelligence": "Company intelligence", "comm-health": "Best way to reach them", "call-assist": "Call assist", history: "History of changes",
};

export const everyViewHasATab = contactSections.every(section => contactTabs(false).some(tab => tab.views.includes(section)));
