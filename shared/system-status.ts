import { plural } from "./crm-format";

/**
 * The one answer to "is the CRM working?". Every page that mentions system status reads these rows,
 * so two pages can never disagree. Facts come from the server; the wording and the verdict are decided here.
 */
export type SystemRowState = "working" | "attention" | "not_set_up" | "not_used" | "paused" | "unknown";
export type SystemRow = {
  id: string; label: string; group: "services" | "crm"; state: SystemRowState;
  /** A few plain words, such as "Connected" or "Access has expired". */
  status: string;
  text?: string;
  lastSuccessAt: string | null;
  /** Said in place of a time when this service leaves no record of its last success. */
  lastSuccessNote?: string;
  fix?: { href: string; label: string };
  /** An administrator can mark this service "Not used" while it is not set up. */
  canMarkNotUsed?: boolean;
  /** An administrator marked it "Not used". The mark only counts while the service is not set up. */
  markedNotUsed?: boolean;
};
export type SystemVerdict = "working" | "attention" | "not_set_up";
export type SystemStatus = { verdict: SystemVerdict; summary: string; rows: SystemRow[]; checkedAt: string };

export const VERDICT_LABEL: Record<SystemVerdict, string> = { working: "Working", attention: "Needs attention", not_set_up: "Not set up" };
export const ROW_STATE_LABEL: Record<SystemRowState, string> = { working: "Working", attention: "Needs attention", not_set_up: "Not set up", not_used: "Not used", paused: "Paused", unknown: "Could not be checked" };
/** Only something optional can be marked "Not used". GoHighLevel, sending inboxes and background jobs cannot. */
export const OPTIONAL_SERVICES = ["crm-email", "texts", "email-checking", "ai", "business-search", "linkedin", "summary-emails", "ghl-workflows"] as const;
export const isOptionalService = (id: string) => (OPTIONAL_SERVICES as readonly string[]).includes(id) || /^processor-[a-z0-9_-]{1,40}$/.test(id);

/** `null` always means the fact could not be read. It is shown as that, never as good news. */
export type SystemFacts = {
  changesPaused: boolean;
  ghl: { status: "ok" | "expired" | "slow" | "unconfigured"; lastSync: string | null; failures: number | null; replyChecks: boolean; stopped: boolean } | null;
  outreach: { state: "paused" | "activating" | "unpaused"; byDefault: boolean } | null;
  inboxes: { ready: number; total: number; lastSentAt: string | null } | null;
  crmEmail: { configured: boolean; passwordMissing: boolean };
  /** `approved`: an administrator confirmed carrier approval. `connected`: the CRM has the registration and number it needs to send. */
  texts: { approved: boolean; connected: boolean } | null;
  processors: Array<{ id: string; name: string; status: string; next: string; tone: "ok" | "off" | "attention"; lastSuccessAt: string | null }> | null;
  emailChecking: { enabled: boolean; stopped: boolean; lastSuccessAt: string | null } | null;
  ai: { configured: boolean; lastSuccessAt: string | null };
  businessSearch: { configured: boolean; lastSuccessAt: string | null };
  workflows: { missing: number; total: number } | null;
  summaryEmails: { hasRecipient: boolean };
  jobs: { connected: boolean; selected: number; running: number; quiet: number; failed: number | null; lastSeenAt: string | null } | null;
  automations: { allowed: number; stopped: number; failing: number; lastRunAt: string | null } | null;
  heldWork: { active: number } | null;
  weeklyCheck: { ranAt: string | null; problems: number; hasResults: boolean } | null;
};

const PAGE = {
  ghl: "/dashboard/ghl-integration?tab=settings", sending: "/dashboard/deliverability-hub", connections: "/dashboard/deliverability-hub?tab=email-health", integrations: "/dashboard/settings/integrations",
  jobs: "/dashboard/system-health?tab=monitor&view=queue-metrics", setup: "/dashboard/system-health?tab=readiness",
  automations: "/dashboard/automation-registry", holds: "/dashboard/queue-holds", weekly: "/dashboard/system-audit", goLive: "/dashboard/activation",
};
/** Pages only an administrator can open. */
const ADMIN_ONLY = [PAGE.jobs, PAGE.automations, PAGE.holds, "/dashboard/system-health?tab=incidents"];
const WEEK_MS = 8 * 24 * 3600_000;
type Draft = Omit<SystemRow, "group" | "lastSuccessAt"> & { lastSuccessAt?: string | null };

export function systemStatus(facts: SystemFacts, options: { now?: number; notUsed?: readonly string[]; isAdmin: boolean }): SystemStatus {
  const now = options.now ?? Date.now(), marked = new Set(options.notUsed ?? []);
  const unread = (id: string, label: string, href?: string): Draft => ({ id, label, state: "unknown", status: "Could not be checked", text: "This is not the same as working. Check again in a minute.", fix: href ? { href, label: "Open" } : undefined });
  const fix = (href: string, label = "Fix") => ({ href, label });
  const { ghl, inboxes, jobs, outreach } = facts;

  const services: Draft[] = [
    !ghl ? unread("ghl", "GoHighLevel", PAGE.ghl)
      : ghl.status === "unconfigured" ? { id: "ghl", label: "GoHighLevel", state: "not_set_up", status: "Not connected", text: "Email and texts cannot go out through it, and replies do not come in.", fix: fix(PAGE.ghl) }
      : ghl.status === "slow" ? { id: "ghl", label: "GoHighLevel", state: "attention", status: "Not answering", text: "It did not answer in time. If this lasts more than an hour, test the connection.", lastSuccessAt: ghl.lastSync, fix: fix(PAGE.ghl) }
      : ghl.status === "expired" ? { id: "ghl", label: "GoHighLevel", state: "attention", status: "Connection refused", text: "Calls, texts and replies are not reaching the CRM. The access may have expired.", lastSuccessAt: ghl.lastSync, fix: fix(PAGE.ghl) }
      : ghl.stopped ? { id: "ghl", label: "GoHighLevel", state: "attention", status: "Paused after repeated errors", text: "The CRM stopped calling it for a while. It tries again by itself.", lastSuccessAt: ghl.lastSync, fix: fix(PAGE.ghl) }
      : ghl.failures ? { id: "ghl", label: "GoHighLevel", state: "attention", status: "Connected, with errors", text: `${plural(ghl.failures, "update")} failed in the last 24 hours.`, lastSuccessAt: ghl.lastSync, fix: fix(PAGE.ghl) }
      : !ghl.replyChecks ? { id: "ghl", label: "GoHighLevel", state: "attention", status: "Connected, replies turned away", text: "The CRM has no key to check that messages really come from GoHighLevel, so it refuses them. Ask your developer to add the webhook key.", lastSuccessAt: ghl.lastSync, fix: fix(PAGE.ghl) }
      : { id: "ghl", label: "GoHighLevel", state: "working", status: "Connected", lastSuccessAt: ghl.lastSync },
    !inboxes ? unread("inboxes", "Sending inboxes", PAGE.sending)
      : inboxes.ready ? { id: "inboxes", label: "Sending inboxes", state: "working", status: `${plural(inboxes.ready, "inbox", "inboxes")} ready`, lastSuccessAt: inboxes.lastSentAt }
      : inboxes.total ? { id: "inboxes", label: "Sending inboxes", state: "attention", status: `None of ${inboxes.total} ready`, text: "Outreach email needs at least one inbox that is ready.", lastSuccessAt: inboxes.lastSentAt, fix: fix(PAGE.sending) }
      : { id: "inboxes", label: "Sending inboxes", state: "not_set_up", status: "None added", text: "Outreach email needs at least one inbox.", fix: fix(PAGE.sending) },
    facts.crmEmail.configured ? { id: "crm-email", label: "Email from the CRM", state: "working", status: "Set up", lastSuccessNote: "Last email not recorded" }
      : facts.crmEmail.passwordMissing ? { id: "crm-email", label: "Email from the CRM", state: "attention", status: "Password missing", text: "Proposals, welcome emails and alerts are not sent from here. Ask your developer to add it.", fix: fix(PAGE.setup) }
      : { id: "crm-email", label: "Email from the CRM", state: "not_set_up", status: "Not set up", text: "Proposals, welcome emails and alerts depend on GoHighLevel alone.", fix: fix(PAGE.setup) },
    !facts.texts ? unread("texts", "Text messages", PAGE.connections)
      : facts.texts.approved && facts.texts.connected ? { id: "texts", label: "Text messages", state: "working", status: "Approved by phone carriers", lastSuccessNote: "Last text not recorded here" }
      : facts.texts.approved ? { id: "texts", label: "Text messages", state: "attention", status: "Approved, not connected", text: "The phone carriers approved the number, but the CRM does not have its registration. Ask your developer to add it.", fix: fix(PAGE.connections) }
      : facts.texts.connected ? { id: "texts", label: "Text messages", state: "attention", status: "Approval not confirmed", text: "Check in GoHighLevel that the phone carriers approved the number, then confirm it on the Sending page.", fix: fix(PAGE.connections) }
      : { id: "texts", label: "Text messages", state: "not_set_up", status: "Not set up", text: "Texts cannot go out until the phone carriers approve the business number.", fix: fix(PAGE.connections) },
    ...(!facts.processors ? [unread("processors", "Card processors", `${PAGE.integrations}?integrationsView=processor-adapters`)]
      : facts.processors.map((processor): Draft => ({ id: `processor-${processor.id}`, label: processor.name, status: processor.status, text: processor.tone === "ok" && processor.status === "Connected" ? undefined : processor.next,
          state: processor.tone === "ok" ? "working" : processor.tone === "attention" || /not tested/.test(processor.status) ? "attention" : "not_set_up", lastSuccessAt: processor.lastSuccessAt,
          lastSuccessNote: "No answer since the last restart", fix: fix(`${PAGE.integrations}?integrationsView=processor-adapters`) }))),
    !facts.emailChecking ? unread("email-checking", "Email address checking", `${PAGE.integrations}?integrationsView=zerobounce`)
      : facts.emailChecking.stopped ? { id: "email-checking", label: "Email address checking", state: "attention", status: "Stopped after repeated errors", text: "Check your ZeroBounce account.", lastSuccessAt: facts.emailChecking.lastSuccessAt, fix: fix(`${PAGE.integrations}?integrationsView=zerobounce`) }
      : facts.emailChecking.enabled ? { id: "email-checking", label: "Email address checking", state: "working", status: "On", lastSuccessAt: facts.emailChecking.lastSuccessAt }
      : { id: "email-checking", label: "Email address checking", state: "not_set_up", status: "Off", text: "New addresses are not checked before anyone emails them.", lastSuccessAt: facts.emailChecking.lastSuccessAt, fix: fix(`${PAGE.integrations}?integrationsView=zerobounce`) },
    facts.ai.configured ? { id: "ai", label: "AI", state: "working", status: "Set up", lastSuccessAt: facts.ai.lastSuccessAt }
      : { id: "ai", label: "AI", state: "not_set_up", status: "Not set up", text: "Suggestions, reply sorting and written proposals are not available.", fix: fix(PAGE.setup) },
    facts.businessSearch.configured ? { id: "business-search", label: "Business search", state: "working", status: "Set up", lastSuccessAt: facts.businessSearch.lastSuccessAt }
      : { id: "business-search", label: "Business search", state: "not_set_up", status: "Not set up", text: "New businesses are not found or filled in automatically.", fix: fix(PAGE.setup) },
    { id: "linkedin", label: "LinkedIn lookup", state: "not_set_up", status: "Not available yet", text: "Contacts are not filled in from LinkedIn.", fix: fix(`${PAGE.integrations}?integrationsView=linkedin`) },
    !facts.workflows ? unread("ghl-workflows", "GoHighLevel workflows", "/dashboard/ghl-workflow-ids")
      : facts.workflows.missing ? { id: "ghl-workflows", label: "GoHighLevel workflows", state: "not_set_up", status: `${facts.workflows.missing} of ${facts.workflows.total} have no ID`, text: "Those follow-ups are skipped. Sequences are not affected.", fix: fix("/dashboard/ghl-workflow-ids") }
      : { id: "ghl-workflows", label: "GoHighLevel workflows", state: "working", status: "All have an ID", lastSuccessNote: "Runs are recorded in GoHighLevel" },
    facts.summaryEmails.hasRecipient ? { id: "summary-emails", label: "Daily and weekly summary emails", state: "working", status: "Have a recipient", lastSuccessNote: "Last email not recorded" }
      : { id: "summary-emails", label: "Daily and weekly summary emails", state: "not_set_up", status: "No recipient", text: "Nobody receives them. Tell your developer who should.", fix: fix(PAGE.setup) },
  ];

  const jobsOff = !!jobs && (!jobs.connected || !jobs.running);
  const week = facts.weeklyCheck, weekAge = week?.ranAt ? now - Date.parse(week.ranAt) : null;
  const crm: Draft[] = [
    ...(facts.changesPaused ? [{ id: "changes", label: "Saving changes", state: "attention", status: "Paused by a safety check", text: "The database did not pass its safety check, so nothing can be changed. Ask your developer to look at it.", fix: fix(PAGE.setup) } as Draft] : []),
    !outreach ? unread("outreach", "Outreach", PAGE.sending)
      : outreach.state === "unpaused" ? { id: "outreach", label: "Outreach", state: "working", status: "On", lastSuccessAt: inboxes?.lastSentAt }
      : outreach.state === "activating" ? { id: "outreach", label: "Outreach", state: "paused", status: "Being turned on", text: "Nothing goes out until that is finished.", lastSuccessAt: inboxes?.lastSentAt, fix: fix(PAGE.sending, "Open Sending") }
      : outreach.byDefault ? { id: "outreach", label: "Outreach", state: "attention", status: "Paused for safety", text: "The saved setting could not be used, so nothing goes out.", lastSuccessAt: inboxes?.lastSentAt, fix: fix(PAGE.sending) }
      : { id: "outreach", label: "Outreach", state: "paused", status: "Paused", text: "No campaign or sequence message goes out until an administrator turns outreach back on.", lastSuccessAt: inboxes?.lastSentAt, fix: fix(PAGE.sending, "Open Sending") },
    !jobs ? unread("jobs", "Background jobs", PAGE.jobs)
      : !jobs.connected ? { id: "jobs", label: "Background jobs", state: "not_set_up", status: "Not connected", text: "Imports, sequences and reminders do not run by themselves.", lastSuccessAt: jobs.lastSeenAt, fix: fix(PAGE.jobs) }
      : !jobs.selected ? { id: "jobs", label: "Background jobs", state: "attention", status: "Off", text: "Imports, sequences and reminders do not run by themselves.", lastSuccessAt: jobs.lastSeenAt, fix: fix(PAGE.jobs) }
      : !jobs.running ? { id: "jobs", label: "Background jobs", state: "attention", status: "Not started", text: `${plural(jobs.selected, "job")} should be running and none are.`, lastSuccessAt: jobs.lastSeenAt, fix: fix(PAGE.jobs) }
      : jobs.quiet || jobs.failed ? { id: "jobs", label: "Background jobs", state: "attention", status: jobs.quiet ? `${plural(jobs.quiet, "job")} ${jobs.quiet === 1 ? "has" : "have"} gone quiet` : `${plural(jobs.failed!, "piece")} of work failed`, lastSuccessAt: jobs.lastSeenAt, fix: fix(jobs.quiet ? PAGE.jobs : "/dashboard/system-health?tab=incidents") }
      : jobs.failed === null ? { id: "jobs", label: "Background jobs", state: "unknown", status: `${jobs.running} running`, text: "Failed work could not be counted, so there may be some.", lastSuccessAt: jobs.lastSeenAt, fix: fix(PAGE.jobs, "Open") }
      : { id: "jobs", label: "Background jobs", state: "working", status: `${jobs.running} running`, lastSuccessAt: jobs.lastSeenAt },
    !facts.automations ? unread("automations", "Automations", PAGE.automations)
      : facts.automations.failing ? { id: "automations", label: "Automations", state: "attention", status: `${facts.automations.failing} had errors in the last run`, lastSuccessAt: facts.automations.lastRunAt, fix: fix(PAGE.automations) }
      : jobsOff ? { id: "automations", label: "Automations", state: "attention", status: "None running", text: `${facts.automations.allowed} are allowed to run, but they need background jobs, which are off.`, lastSuccessAt: facts.automations.lastRunAt, fix: fix(PAGE.jobs) }
      : { id: "automations", label: "Automations", state: "working", status: `${facts.automations.allowed} allowed to run${facts.automations.stopped ? `, ${facts.automations.stopped} stopped` : ""}`, lastSuccessAt: facts.automations.lastRunAt },
    !facts.heldWork ? unread("held-work", "Held work", PAGE.holds)
      : facts.heldWork.active ? { id: "held-work", label: "Held work", state: "paused", status: `${plural(facts.heldWork.active, "job")} on hold`, text: "Someone stopped these. They wait until the hold is cleared.", lastSuccessNote: "", fix: fix(PAGE.holds, "See held work") }
      : { id: "held-work", label: "Held work", state: "working", status: "Nothing is held", lastSuccessNote: "" },
    !week ? unread("weekly-check", "Weekly check", PAGE.weekly)
      : !week.ranAt ? { id: "weekly-check", label: "Weekly check", state: "not_set_up", status: "Has not run yet", text: "It runs every Monday morning when background jobs are on.", fix: fix(PAGE.weekly, "Open") }
      : !week.hasResults ? { id: "weekly-check", label: "Weekly check", state: "attention", status: "Stopped without a result", lastSuccessAt: null, fix: fix(PAGE.weekly) }
      : week.problems ? { id: "weekly-check", label: "Weekly check", state: "attention", status: `${plural(week.problems, "thing")} to look at`, lastSuccessAt: week.ranAt, fix: fix(PAGE.weekly) }
      : weekAge !== null && weekAge > WEEK_MS ? { id: "weekly-check", label: "Weekly check", state: "attention", status: "Has missed a week", lastSuccessAt: week.ranAt, fix: fix(PAGE.weekly) }
      : { id: "weekly-check", label: "Weekly check", state: "working", status: "Nothing to look at", lastSuccessAt: week.ranAt },
  ];

  const finish = (group: SystemRow["group"]) => (draft: Draft): SystemRow => {
    const optional = isOptionalService(draft.id), notUsed = optional && draft.state === "not_set_up" && marked.has(draft.id);
    const allowedFix = draft.fix && (options.isAdmin || !ADMIN_ONLY.includes(draft.fix.href)) ? draft.fix : undefined;
    const needsFix = draft.state !== "working" && !notUsed;
    return { ...draft, group, lastSuccessAt: draft.lastSuccessAt ?? null, state: notUsed ? "not_used" : draft.state, status: notUsed ? "Not used" : draft.status,
      text: notUsed ? "An administrator marked this as not used." : needsFix && draft.fix && !allowedFix ? `${draft.text ? `${draft.text} ` : ""}Ask an administrator to fix it.` : draft.text,
      fix: needsFix ? allowedFix : undefined, canMarkNotUsed: options.isAdmin && optional && draft.state === "not_set_up", markedNotUsed: notUsed };
  };
  const rows = [...services.map(finish("services")), ...crm.map(finish("crm"))];
  return { ...verdictOf(rows), rows, checkedAt: new Date(now).toISOString() };
}

/** Anything not working, not set up or not readable needs attention. Paused on purpose and marked "Not used" do not. */
export function verdictOf(rows: readonly SystemRow[]): Pick<SystemStatus, "verdict" | "summary"> {
  const needs = rows.filter(row => row.state === "attention" || row.state === "not_set_up" || row.state === "unknown");
  const services = rows.filter(row => row.group === "services" && row.state !== "not_used");
  const paused = rows.some(row => row.id === "outreach" && row.state === "paused") ? " Outreach is paused on purpose." : "";
  if (services.length > 0 && services.every(row => row.state === "not_set_up")) return { verdict: "not_set_up", summary: `No outside service is connected yet.${paused}` };
  if (needs.length) return { verdict: "attention", summary: `${plural(needs.length, "thing")} ${needs.length === 1 ? "needs" : "need"} someone to look at ${needs.length === 1 ? "it" : "them"}.${paused}` };
  return { verdict: "working", summary: `Everything that is set up is working.${paused}` };
}

/** The weekly check calls a part that was never connected "not set up", not a problem. */
export const isNotSetUpFinding = (summary: string) => /not configured|not connected|is disabled|No sending identities/i.test(summary);
