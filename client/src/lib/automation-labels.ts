import { INBOUND_CLASSIFICATION_LABELS } from "@shared/schema";
import { plainLabel } from "@/lib/plain-label";

/** What each background job does, for someone who runs the business. A key that is not listed here shows the server's own text. */
export const BACKGROUND_JOBS: Record<string, readonly [title: string, what: string]> = {
  "abandoned-statement": ["Statement reminders", "Every day, follows up when someone asked for a review but has not uploaded a statement for 3 days."],
  "db-backup": ["Nightly backup", "Every night, saves a copy of all CRM data."],
  digests: ["Team summaries", "Every hour, sends staff their summary notifications."],
  discovery: ["Finding new leads", "Every day, looks for new businesses to add as leads."],
  enrichment: ["Filling in contact details", "Every 10 minutes, looks up missing details and scores leads."],
  "enrollment-recovery": ["Restarting held sequences", "Every morning, picks up people who were held back by the daily send limit."],
  "executive-snapshot": ["Leadership summary", "Every Monday, prepares the weekly numbers for leadership."],
  "ghl-enrollment-recovery": ["GoHighLevel workflow retries", "Every 30 minutes, retries handoffs to GoHighLevel that failed."],
  "ghl-sync": ["GoHighLevel sync (older switch)", "Copies contacts to GoHighLevel. Use the control on the GoHighLevel page instead."],
  "health-monitor": ["Health checks", "Every 5 minutes, checks that each part of the CRM is working."],
  "mid-ingestion": ["Merchant residual import", "Every day, brings in residual figures for each merchant account."],
  "onboarding-reminder": ["Onboarding reminders", "Every 4 hours, reminds merchants about missing documents and unfinished applications."],
  "partner-monthly-digest": ["Partner earnings email", "On the 1st of each month, emails active partners what they earned."],
  "pipeline-silence-check": ["Quiet pipeline alerts", "Every morning, flags deal stages where nothing has moved."],
  "proposal-followup": ["Proposal reminders", "Every morning, sends a proposal again if it was not opened within 3 days. At most twice."],
  "sdr-orchestrator": ["AI prospecting", "Finds prospects and plans outreach, on a schedule or when someone starts it."],
  sequences: ["Follow-up sequences", "Every 10 minutes, runs the next step for people in a sequence."],
  "sla-checks": ["Late work alerts", "Every 5 minutes, alerts the team when a reply or task is overdue."],
  "system-audit": ["Weekly system check", "Every Monday, runs the full check shown on the Weekly check page."],
};

/**
 * Plain names for the workflows the CRM came with. The stored names keep their internal codes, because approved wording
 * updates find these workflows by stored name. A workflow someone has renamed is shown exactly as they named it.
 */
const BUILT_IN_WORKFLOWS: Record<string, string> = {
  "A. Statement Upload Intake": "Follow up on an uploaded statement",
  "B. Estimate Request Intake": "Reply to a savings estimate request",
  "C. Appointment Booked": "Confirm a booked call",
  "D. No-Show Rescue": "Rebook a missed call",
  "E. Proposal Follow-Up Cadence": "Follow up on a proposal",
  "F. Closed Won - Onboarding Kickoff": "Start onboarding for a won deal",
  "F2. Application Reminder - Day 1": "Application reminder, day 1",
  "F3. Application Reminder - Day 3": "Application reminder, day 3",
  "F4. Application Reminder - Day 7": "Application reminder, day 7",
  "G. Go-Live Lifecycle (Day 2/7/14/30)": "Check in after go-live (days 2, 7, 14 and 30)",
  "H. Case Study Request": "Ask for a case study",
  "I. Support SLA Escalation": "Escalate a late support ticket",
  "Inbound: Booking Intent": "Reply from someone who wants to book",
  "Inbound: Positive Reply": "Positive reply",
  "Inbound: Objection": "Reply with an objection",
  "Inbound: Unsubscribe": "Request to stop messages",
  "Objection Crusher": "Answer an objection",
};
export const workflowDisplayName = (name: string) => BUILT_IN_WORKFLOWS[name] ?? name;

/** What starts a workflow. Workflow lists are grouped by these, in this order. */
export const WORKFLOW_TRIGGER_LABELS: Record<string, string> = {
  form_submitted: "A website form is sent in",
  contact_created: "A contact is added",
  inbound_message: "A message arrives",
  inbound_classification: "A message arrives",
  deal_created: "A deal is added",
  deal_stage_changed: "A deal changes stage",
  deal_sla_breach: "A deal misses its response time",
  application_reminder: "An application reminder is due",
  go_live_milestone: "A merchant reaches a go-live step",
  ticket_created: "A support ticket is opened",
  ticket_sla_breach: "A ticket misses its response time",
  scheduled: "On a schedule",
  manual: "Only when someone presses Run",
};
export const workflowTriggerLabel = (trigger: string) => WORKFLOW_TRIGGER_LABELS[trigger] ?? plainLabel(trigger);
export const triggerOrder = (label: string) => { const at = Object.values(WORKFLOW_TRIGGER_LABELS).indexOf(label); return at < 0 ? 999 : at; };

const ACTIONS: Record<string, string> = {
  send_ghl_email: "send an email", send_ghl_sms: "send a text message", send_packet: "send a sales packet", create_task: "create a task",
  create_follow_up: "create a follow-up task", send_notification: "notify staff", update_deal: "update the deal", update_contact_tags: "change contact tags",
  generate_proposal: "prepare a proposal", request_review: "ask for a review", create_audit_log: "write to the audit log", enroll_sequence: "start a message sequence",
  create_onboarding_checklist: "create the onboarding checklist", vas_upsell_enrollment: "offer more services",
};
/** The steps as one short sentence. Waits and log entries are left out, because they are not what someone is looking for. */
export function stepsText(actions: unknown): string {
  const words = (Array.isArray(actions) ? actions : []).map((a: any) => String(a?.type ?? "")).filter((type) => type && type !== "wait" && type !== "create_audit_log")
    .map((type) => ACTIONS[type] ?? plainLabel(type).toLowerCase());
  const list = [...new Set(words)];
  if (!list.length) return "Has no steps yet.";
  const text = list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}
export const replyKind = (classification: unknown) => typeof classification === "string" ? INBOUND_CLASSIFICATION_LABELS[classification] ?? plainLabel(classification) : null;
