/**
 * Phase 6 Today / Pipeline / Reports contracts (no database): every Today queue row is one independent read whose failure is
 * "Unavailable", never zero; the Pipeline opens focused with its secondary stages counted but held back; every Reports figure opens
 * the exact list it counted using the destination's own predicate; dense worklists and the Intake entrance keep their facts.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  COCKPIT_DESTINATIONS, appointmentRow, cockpitPermissions, cockpitRowText, intakeRow, unassignedRow, unreadRow, upcomingAppointmentCount,
} from "../client/src/lib/today-cockpit";
import { SECONDARY_SALES_STAGES, dealCardFacts, focusedBoardStages } from "../client/src/lib/pipeline-focus";
import { isOpenTicket, ticketCohortLabel, ticketInCohort } from "../client/src/lib/ticket-cohort";
import {
  appointmentWindowState, buildAppointmentWindowHref, buildInboxWorkspaceHref, buildIntakeCohortHref, buildPipelineStageHref, buildTaskCohortHref,
  buildTicketCohortHref, intakeCohortState, pipelineCohortState, pipelineStageSelection, reportDrilldowns, taskCohortState, ticketCohortState, todayDestinations,
} from "../client/src/lib/crm-destination-state";
import { appointmentsInWindow, formatAppointmentWindow } from "../client/src/lib/today-cockpit";

let checks = 0;
const ok = (value: unknown, message: string) => { assert.ok(value, message); checks++; };
const eq = <T>(actual: T, expected: T, message: string) => { assert.deepEqual(actual, expected, message); checks++; };
const read = (path: string) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// ── CRM-21 Today queue rows ─────────────────────────────────────────────────────────────────────────────────────────
eq(unreadRow({ isLoading: true, isError: false, data: undefined }).state, "loading", "a loading inbox is loading");
const failedInbox = unreadRow({ isLoading: false, isError: true, data: undefined });
ok(failedInbox.value === null && failedInbox.state === "unavailable" && failedInbox.note?.includes("not an all-clear"), "a failed inbox is unavailable, never zero");
eq(cockpitRowText(failedInbox), "Unavailable", "an unavailable row prints Unavailable");
eq(unreadRow({ isLoading: false, isError: false, data: { count: 0 } }).value, 0, "an empty inbox is a real zero");
const unreadInbox = unreadRow({ isLoading: false, isError: false, data: { count: 440 } });
eq([unreadInbox.label, cockpitRowText(unreadInbox), unreadInbox.tone], ["Unread messages", "440", "alert"], "Home names what it counts and shows the whole number, like the badge on Inbox");
ok(read("client/src/hooks/use-unread-count.ts").includes("/api/inbox/count?channel=all&filter=unread"), "Home reads the same count as the badge");

eq(intakeRow({ isLoading: false, isError: false, data: { needsReview: 3 } }).value, 3, "intake reports the server count");
eq(intakeRow({ isLoading: false, isError: false, data: { needsReview: 3 } }).href, "/dashboard/lead-ops?tab=pipeline&intake=needs_review", "intake opens the needs-review group, not the whole list");
for (const data of [undefined, { needsReview: null }, { needsReview: Number.NaN }] as const) {
  eq(intakeRow({ isLoading: false, isError: false, data: data as never }).value, null, "an unreadable intake count is null, not zero");
}
eq(intakeRow({ isLoading: false, isError: true, data: { needsReview: 0 } }).state, "unavailable", "an errored read is unavailable even with stale data");

const open = [{ status: "pending", assignedTo: null }, { status: "in_progress", canonicalAssignee: "a@x.test" }, { status: "completed", assignedTo: null }, { status: "pending", assignedTo: "  " }];
const unassigned = unassignedRow({ isLoading: false, isError: false, data: open });
ok(unassigned.value === 2 && unassigned.note?.includes("Counted in the 3 open tasks you can see"), "unassigned counts open unowned work and states its population");
ok(unassigned.note?.includes("Nothing is assigned automatically"), "the row says nothing is assigned");
eq(unassigned.href, todayDestinations.unassignedTasks, "unassigned opens the exact unassigned cohort");
eq(unassignedRow({ isLoading: false, isError: true, data: undefined }).value, null, "a failed task read is unavailable");

const now = new Date("2026-11-11T15:00:00Z");
const day = 86_400_000;
const appts = { appointments: [
  { startTime: now.getTime() + day, status: "confirmed" }, { startTime: new Date(now.getTime() + 2 * day).toISOString(), status: "booked" },
  { startTime: now.getTime() + 3 * day, status: "Cancelled" }, { startTime: now.getTime() + 4 * day, status: "no_show" },
  { startTime: now.getTime() - day, status: "confirmed" }, { startTime: now.getTime() + 8 * day, status: "confirmed" }, { startTime: "bad", status: "confirmed" },
] };
eq(upcomingAppointmentCount(appts, now, 7), 2, "only active appointments inside the window count");
eq(appointmentRow({ isLoading: false, isError: false, data: appts }, now).value, 2, "the row uses the same count");
ok(appointmentRow({ isLoading: false, isError: false, data: { configured: false } }, now).note?.includes("not connected"), "a missing calendar is stated, not counted as zero");
eq(appointmentRow({ isLoading: false, isError: false, data: { status: "not_configured" } }, now).value, null, "not configured has no count");
eq(appointmentRow({ isLoading: false, isError: true, data: undefined }, now).state, "unavailable", "a failed calendar read is unavailable");
eq(appointmentRow({ isLoading: false, isError: false, data: { appointments: [] } }, now).value, 0, "a configured calendar with none is zero");
eq(cockpitPermissions("agent"), { intake: false, unassigned: false }, "agents do not see management queues");
eq(cockpitPermissions("manager"), { intake: true, unassigned: true }, "managers see them");
eq(cockpitPermissions(undefined), { intake: false, unassigned: false }, "an unknown role sees none");
eq(COCKPIT_DESTINATIONS.inbox, "/dashboard/comms-hub?channel=all&filter=unread", "unread opens the Inbox filtered to unread, the filter the count read used");
eq(buildInboxWorkspaceHref("/dashboard/comms-hub", { channel: "all", filter: "unread" }), COCKPIT_DESTINATIONS.inbox, "the Inbox codec builds the same link");

const queue = read("client/src/components/dashboard/TodayWorkQueue.tsx");
ok(queue.includes("enabled: permitted.intake") && queue.includes("enabled: permitted.unassigned"), "management reads are not even requested for agents");
ok(queue.includes("response.status === 409") && queue.includes("not_configured"), "the calendar's not-configured answer is handled");
ok(!/\?\? 0\b|\|\| 0\b/.test(queue), "the queue component never defaults a count to zero");
ok(/<PriorityWorkspace [^\n]*attention=\{[^\n]*\n\s*<TodayWorkQueue role=\{user\?\.role\} embedded=/.test(read("client/src/pages/dashboard/Overview.tsx")) && read("client/src/pages/dashboard/Overview.tsx").includes("section-daily-briefing-disclosure"), "Today shows the queue and keeps the briefing behind a disclosure");
ok(read("client/src/pages/dashboard/SalesRepHome.tsx").includes("<DayCounts") && read("client/src/pages/dashboard/SalesRepHome.tsx").includes("<WhatToDoNext />") && !read("client/src/pages/dashboard/Overview.tsx").includes("<WhatToDoNext"), "the rep home opens with the list of what to do next; the admin home keeps its short priorities table");

// ── CRM-21 Intake entrance ──────────────────────────────────────────────────────────────────────────────────────────
const leadOps = read("client/src/pages/dashboard/LeadOpsCenter.tsx");
const inboundPanel = read("client/src/components/lead-ops/InboundOperationsPanel.tsx");
ok(leadOps.includes("<InboundOperationsPanel") && inboundPanel.includes("Intake: website requests") && inboundPanel.includes('data-testid="card-inbound-operations"'), "the website-request card is titled Intake and keeps its test id");
ok(leadOps.includes('data-testid="details-pipeline-maintenance"') && /<details[^>]*details-pipeline-maintenance/.test(leadOps.replace(/\s+/g, " ")), "maintenance panels sit behind a collapsed disclosure");
ok(!/<details[^>]*details-pipeline-maintenance[^>]*\sopen[\s>]/.test(leadOps), "the maintenance disclosure is collapsed by default");
const {libertyNavigation}=await import("../client/src/lib/liberty-navigation");
ok(["admin","manager"].every(role=>libertyNavigation(role).some(area=>area.name==="Work"&&area.items.some(item=>item.href==="/dashboard/intake"))),"Work links to Intake for management");
ok(read("client/src/pages/dashboard/CommsHub.tsx").includes("Open Intake") && read("client/src/pages/dashboard/CommsHub.tsx").includes("link-site-scope-inbound-operations"), "Inbox cross-links to Intake");

// ── CRM-21 Pipeline focus ───────────────────────────────────────────────────────────────────────────────────────────
const stages = ["New Lead", "Contacted", "Proposal", "Closed Won", "Closed Lost", "Nurture / Not Now", "Legacy Stage"];
const counts: Record<string, number> = { "Closed Won": 4, "Closed Lost": 9, "Nurture / Not Now": 2 };
const countFor = (stage: string) => counts[stage] ?? 0;
const focused = focusedBoardStages({ stages, showAll: false, countFor });
eq(focused.visible, ["New Lead", "Contacted", "Proposal", "Legacy Stage"], "the focused board holds active and unknown stages");
eq(focused.hidden, [{ stage: "Closed Won", count: 4 }, { stage: "Closed Lost", count: 9 }, { stage: "Nurture / Not Now", count: 2 }], "held-back stages keep their counts");
eq(focused.visible.length + focused.hidden.length, focused.total, "every stage is either shown or counted");
eq(focusedBoardStages({ stages, showAll: true, countFor }).visible, stages, "show all restores every stage in order");
ok(focusedBoardStages({ stages, showAll: false, selectedStage: "Closed Won", countFor }).visible.includes("Closed Won"), "a selected deal's stage is always visible");
eq(focusedBoardStages({ stages, showAll: false, pinnedStage: "Closed Lost", countFor }), { visible: ["Closed Lost"], hidden: [], total: stages.length }, "a pinned stage shows only that stage");
eq(focusedBoardStages({ stages, showAll: false, pinnedStage: "Not A Stage", countFor }).visible, focused.visible, "an unknown pin falls back to the focused default");
eq([...SECONDARY_SALES_STAGES], ["Closed Won", "Closed Lost", "Nurture / Not Now"], "the secondary set is exactly terminal and parked stages");

const facts = dealCardFacts({ stage: "Proposal", owner: " Sam ", nextFollowUp: "2026-11-10T12:00:00Z", updatedAt: "2026-11-08T15:00:00Z" }, now);
ok(facts.owner.text === "Sam" && facts.lastUpdated.text === "Updated 3d ago" && facts.nextAction.state === "overdue" && facts.blockers.includes("Deal follow-up overdue"), "an overdue deal follow-up is a stated blocker");
const bare = dealCardFacts({ stage: "Contacted" }, now);
ok(bare.owner.state === "none" && bare.lastUpdated.state === "unknown" && bare.nextAction.state === "none", "missing facts are named as missing");
eq(bare.blockers, ["No deal follow-up date", "No owner"], "a deal with no owner and no follow-up date lists both");
// The card states what the DEAL records. A linked pending task is a different fact and must never be denied by this card.
eq(bare.nextAction.text, "No deal follow-up date", "a deal without a follow-up date says exactly that");
ok(!/next action|no follow-up scheduled/i.test(`${bare.nextAction.text} ${bare.blockers.join(" ")}`), "the card never claims there is no next action or nothing scheduled");
ok(!/^no deal follow-up date$/i.test(dealCardFacts({ stage: "Proposal", nextFollowUp: "not-a-date" }, now).nextAction.text) && dealCardFacts({ stage: "Proposal", nextFollowUp: "not-a-date" }, now).nextAction.state === "unknown"
  && dealCardFacts({ stage: "Proposal", nextFollowUp: "not-a-date", owner: "Sam" }, now).blockers.length === 0, "a stored but unreadable date is unknown, never reported as none or as a blocker");
// Dates read in the business zone, not the device zone: 2026-11-21T02:30Z is 9:30 PM on Nov 20 in Eastern time.
const lateUtc = dealCardFacts({ stage: "Proposal", owner: "Sam", nextFollowUp: "2026-11-21T02:30:00Z", updatedAt: now }, now);
ok(/Nov 20, 2026/.test(lateUtc.nextAction.text) && /9:30 PM EST/.test(lateUtc.nextAction.text) && lateUtc.nextAction.state === "scheduled", "a scheduled deal follow-up is formatted in business time with its zone");
for (const zone of ["Pacific/Auckland", "America/Los_Angeles", "UTC"]) {
  const saved = process.env.TZ; process.env.TZ = zone;
  eq(dealCardFacts({ stage: "Proposal", owner: "Sam", nextFollowUp: "2026-11-21T02:30:00Z", updatedAt: now }, now).nextAction.text, lateUtc.nextAction.text, `the follow-up reads the same on a device set to ${zone}`);
  if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
}
eq(dealCardFacts({ stage: "Closed Won" }, now).blockers, [], "a closed deal has no open blockers");
eq(dealCardFacts({ stage: "Proposal", assignedTo: "legacy@x.test", nextFollowUp: "2026-11-20T12:00:00Z", updatedAt: now }, now).owner.text, "legacy@x.test", "the legacy assignee is used when no owner is recorded");
eq(dealCardFacts({ stage: "Proposal", updatedAt: "garbage" }, now).lastUpdated.state, "unknown", "an invalid update time is unknown");
const pipeline = read("client/src/pages/dashboard/Pipeline.tsx");
const dealBoard = read("client/src/components/pipeline/DealBoard.tsx"), dealSummarySource = read("shared/deal-summary.ts");
ok(dealBoard.includes("deal-fact-next-") && dealBoard.includes("data-due-at={next.dueAt") && !/toLocaleDateString|toLocaleTimeString|toLocaleString\(|new Date\([^)]*nextFollowUp/.test(dealBoard), "the deal card never formats a follow-up in the device zone");
ok(/dueAt: formatBusinessDateTime\(/.test(dealSummarySource) && /businessDayKey\(date\)/.test(dealSummarySource), "the shared deal summary dates and counts follow-ups in the business zone");
ok(dealBoard.includes("deal-card-facts-"), "each card renders its facts");
for (const id of ["pipeline-secondary-stages", "button-show-all-stages", "pipeline-all-stages-note", "button-focus-active-stages", "pipeline-stage-pin", "button-clear-stage-pin"]) ok(pipeline.includes(id), `Pipeline renders ${id}`);

// ── CRM-22 Reports drilldowns ───────────────────────────────────────────────────────────────────────────────────────
eq(reportDrilldowns.overdueTasks, "/dashboard/tasks-appointments?tab=tasks&due=overdue", "overdue tasks open the overdue cohort Today also uses");
eq(reportDrilldowns.overdueTasks, todayDestinations.overdueTasks, "Reports and Today share one overdue destination");
eq(reportDrilldowns.openTickets, "/dashboard/support-hub?tab=tickets&ticketState=open", "open tickets open the open-ticket cohort");
eq(reportDrilldowns.slaBreaches, "/dashboard/support-hub?tab=tickets&ticketState=open&ticketSla=breached", "SLA breaches open the breached cohort");
eq(reportDrilldowns.winLoss, "/dashboard/reporting?tab=win-loss", "competitor entries retain their separate Win/Loss workspace");
eq(buildPipelineStageHref("Closed Won"), "/dashboard/pipeline?stage=Closed+Won", "a stage count opens that stage");
eq(buildTicketCohortHref({ state: "all" }), "/dashboard/support-hub?tab=tickets", "clearing the cohort returns the full list");
eq(ticketCohortState("?ticketState=open&ticketSla=breached"), { state: "open", sla: "breached", issues: [] }, "both selectors parse");
const badCohort = ticketCohortState("?ticketState=sideways&ticketSla=breached&ticketSla=all");
ok(badCohort.state === "all" && badCohort.sla === "all" && badCohort.issues.length === 2, "an invalid or conflicting selector is reported and never broadens into a different cohort");
eq(pipelineStageSelection("?stage=Closed+Won", stages), { stage: "Closed Won", issues: [] }, "a recorded stage is selectable");
const badStage = pipelineStageSelection("?stage=Nope", stages);
ok(badStage.stage === null && badStage.issues.length === 1, "an unrecorded stage is reported and ignored");
eq(pipelineStageSelection("?stage=Closed+Won&stage=Closed+Lost", stages).stage, null, "conflicting stages select nothing");

const asOf = new Date("2026-11-11T15:00:00Z");
const tickets = [
  { status: "New Ticket", slaDeadline: "2026-11-10T00:00:00Z" }, { status: "Open", slaDeadline: "2026-11-12T00:00:00Z" }, { status: null, slaDeadline: null },
  { status: "In Progress", slaDeadline: "2026-11-11T14:59:59Z" }, { status: "Resolved", slaDeadline: "2026-11-01T00:00:00Z" }, { status: "Closed", slaDeadline: null },
];
const count = (cohort: Parameters<typeof ticketInCohort>[1]) => tickets.filter(t => ticketInCohort(t, cohort, asOf)).length;
eq(count({ state: "open", sla: "all" }), 4, "open means everything not Resolved or Closed, including no status (the analytics definition)");
eq(count({ state: "open", sla: "breached" }), 2, "breached is open with a deadline before as-of");
eq(count({ state: "resolved", sla: "all" }), 2, "resolved covers Resolved and Closed");
eq(count({ state: "all", sla: "all" }), 6, "no cohort keeps everything");
eq(count({ state: "resolved", sla: "breached" }), 0, "a resolved ticket is never breached");
ok(isOpenTicket({ status: undefined }) && !isOpenTicket({ status: "Closed" }), "open-ticket predicate");
eq(ticketCohortLabel({ state: "all", sla: "all" }), null, "no label without a cohort");
ok(ticketCohortLabel({ state: "open", sla: "breached" })?.includes("past their SLA"), "the breached cohort is labelled");

const reporting = read("client/src/pages/dashboard/Reporting.tsx");
for (const id of ["link-card-kpi-active-pipeline", "link-card-kpi-open-tickets", "link-card-kpi-overdue-tasks", "link-sla-breaches", "link-stage-", "details-report-caveats", "text-reporting-scope"]) ok(reporting.includes(id), `Reports renders ${id}`);
// The rate counts Closed Won / (Closed Won + Closed Lost), not competitor entries.
// Exercise the actual composed Reporting render as well as its mount seam.
ok(reporting.includes('<ClosedOutcomeReview/>'), 'Reports mounts its exact closed-outcome drill-through');
await import('./test-reporting-numbers');
checks++;
ok(!/conversion funnel[^"]*:\s*\d/.test(reporting) && reporting.includes("does not estimate a conversion funnel"), "Reports states it does not fabricate a conversion funnel");
ok(reporting.includes("reporting-unavailable") && reporting.includes("support.meta?.exact"), "Reports still refuses to show inexact aggregates");
const tickets_ = read("client/src/pages/dashboard/Tickets.tsx");
const serviceQueue=read('server/routes/operations-service-queue.ts');
ok(tickets_.includes("state:cohort.state,sla:cohort.sla") && tickets_.includes("filters.set('page',String(effectivePage))") && tickets_.includes("/api/operations/tickets/queue?") && serviceQueue.includes('t.sla_deadline<statement_timestamp()') && serviceQueue.includes("snapshot:'single_statement'") && tickets_.includes("ticket-cohort-banner") && tickets_.includes("button-clear-ticket-cohort"), "Support requests the real server-filtered numbered pages, states the cohort and can clear it");
ok(tickets_.includes('Page {effectivePage}') && tickets_.includes('${ticketsResult.total} matching') && tickets_.includes('Sort applies to all matches'), "Support discloses its current page and complete matching total, not an old loaded-array count");
const reportsHeader = read("client/src/components/crm/ReportsHeader.tsx");
ok(reportsHeader.includes('title="Reports"') && reportsHeader.includes("aria-current=") && reportsHeader.includes('aria-label="Reports"'), "Reports title and the selected report are apparent");
for (const name of ["ReportingHub", "Executive", "SequenceReport", "Leaderboard"]) ok(read(`client/src/pages/dashboard/${name}.tsx`).includes("<ReportsHeader current="), `${name} shows the shared report row`);
const sidebar=libertyNavigation("admin");
ok(sidebar.some(area=>area.name==="Reports"&&area.items.some(item=>item.href==="/dashboard/reporting?tab=overview")), "the sidebar name matches the Reports page title");
ok(sidebar.length===13 && sidebar.find(area=>area.name==="Work")?.items.some(item=>item.href==="/dashboard/intake"), "Work includes Submissions");

// ── Dense worklists keep every fact ─────────────────────────────────────────────────────────────────────────────────
const css = read("client/src/styles/crm-theme.css");
ok(css.includes(".crm-dense-worklist :is(td, th)") && !/crm-dense-worklist[^{]*\{[^}]*display:\s*none/.test(css), "dense rows tighten spacing and hide nothing");
for (const [file, id] of [["Tasks.tsx", "tasks-table"], ["Tickets.tsx", "table-tickets-scroll"]] as const) {
  ok(new RegExp(`crm-dense-worklist[^"]*"[^>]*data-testid="${id}"`).test(read(`client/src/pages/dashboard/${file}`)), `${file} uses the dense worklist`);
}
ok(/crm-dense-worklist[^"]*"[^>]*data-testid="inbound-table"/.test(read("client/src/components/lead-ops/InboundRequestList.tsx")), "the intake list uses the dense worklist");

// ── R05: every count action selects the counted population ──────────────────────────────────────────────────────────
// Intake groups: one registered selector per group; the Today count, the Overview tile and the Intake list share it.
eq(buildIntakeCohortHref("needs_review"), "/dashboard/lead-ops?tab=pipeline&intake=needs_review", "needs-review opens its own group");
eq(buildIntakeCohortHref("statement_attention"), "/dashboard/lead-ops?tab=pipeline&intake=statement_attention", "statement attention opens its own group");
eq(buildIntakeCohortHref("received", 14), "/dashboard/lead-ops?tab=pipeline&intake=received&intakeDays=14", "received carries the window the count used");
eq(buildIntakeCohortHref("received", 500), "/dashboard/lead-ops?tab=pipeline&intake=received&intakeDays=7", "an out-of-range window falls back to the summary default");
eq(intakeCohortState("?intake=received&intakeDays=14"), { cohort: "received", days: 14, issues: [] }, "received parses its window");
eq(buildIntakeCohortHref("new_leads", 7), "/dashboard/lead-ops?tab=pipeline&intake=new_leads&intakeDays=7", "new leads open the requests they counted");
eq(intakeCohortState("?intake=new_leads&intakeDays=7"), { cohort: "new_leads", days: 7, issues: [] }, "new leads parse their window");
eq(intakeCohortState("?intake=needs_review").days, null, "an all-time group has no window");
ok(intakeCohortState("?intake=sideways").cohort === null && intakeCohortState("?intake=sideways").issues.length === 1, "an unknown intake group is reported, never widened");
ok(intakeCohortState("?intake=received&intake=needs_review").cohort === null, "conflicting intake groups select nothing");
ok(intakeCohortState("?intake=received&intakeDays=0").issues.length === 1, "an invalid window is reported");
const website = read("client/src/components/dashboard/WebsiteRequestsSummary.tsx");
for (const call of ['buildIntakeCohortHref("received", data.windowDays)', 'buildIntakeCohortHref("needs_review")', 'buildIntakeCohortHref("statement_attention")', 'requestTasks: "due_today"', 'requestTasks: "overdue"']) {
  ok(website.includes(call), `the Overview tile opens its group: ${call}`);
}
ok(!/href: "\/dashboard\/(lead-ops|tasks-appointments)\?tab=(pipeline|tasks)"/.test(website), "no Website request tile opens an unfiltered list");
const summarySrc = read("server/services/inbound-request-summary.ts");
for (const kind of ["received", "needs_review", "statement_attention"]) ok(summarySrc.includes(`countOf(inboundIntakeCohortIds("${kind}", days))`), `the summary counts ${kind} with the cohort predicate`);
for (const kind of ["due_today", "overdue"]) ok(summarySrc.includes(`countOf(inboundTaskCohortIds("${kind}"))`), `the summary counts ${kind} request tasks with the cohort predicate`);
const leadOpsRoute = read("server/routes/lead-ops.ts");
ok(leadOpsRoute.includes('"INVALID_COHORT"') && leadOpsRoute.includes("/api/lead-ops/inbound-requests/task-cohort"), "unknown groups are refused and the task ids are served for Work");
ok(/inbound-requests\/task-cohort", requireRole\("admin", "manager"\)/.test(leadOpsRoute), "the task group read is admin/manager only");
ok(read("server/services/inbound-request-authority.ts").includes("inboundIntakeCohortIds(input.cohort.kind"), "the Intake list filters with the counting predicate");

// Request tasks in Work.
eq(buildTaskCohortHref("/dashboard/tasks-appointments", { status: "all", due: "all", requestTasks: "due_today" }), "/dashboard/tasks-appointments?tab=tasks&requestTasks=due_today", "due-today request tasks open their group");
eq(buildTaskCohortHref("/dashboard/tasks-appointments", { status: "all", due: "all", requestTasks: "overdue" }), "/dashboard/tasks-appointments?tab=tasks&requestTasks=overdue", "overdue request tasks open their own group");
eq(taskCohortState("?requestTasks=overdue").requestTasks, "overdue", "the request task group parses");
ok(taskCohortState("?requestTasks=never").issues.length === 1 && taskCohortState("?requestTasks=never").requestTasks === "all", "an unknown request task group is reported");
eq(buildTaskCohortHref("/dashboard/tasks-appointments?tab=tasks&requestTasks=overdue&taskState=open", { status: "open", due: "all", owner: "all", requestTasks: "all" }), "/dashboard/tasks-appointments?tab=tasks&taskState=open", "clearing the group keeps the other selectors");
const tasksPage = read("client/src/pages/dashboard/Tasks.tsx");
ok(tasksPage.includes("/api/lead-ops/inbound-requests/task-cohort") && tasksPage.includes("work-request-cohort-unavailable") && tasksPage.includes("work-request-cohort-forbidden"), "Work reads the group ids and states unavailable and forbidden");
ok(tasksPage.includes('cohort.requestTasks !== "all" && !(requestCohortIds?.has(t.id))'), "an unresolved group lists nothing instead of the unfiltered list");

// Unassigned: open work, the population the Today row counted.
eq(todayDestinations.unassignedTasks, "/dashboard/tasks-appointments?tab=tasks&taskState=open&taskOwner=unassigned", "unassigned opens open unowned work only");
eq(taskCohortState("?taskState=open&taskOwner=unassigned"), { status: "open", due: "all", owner: "unassigned", requestTasks: "all", issues: [] }, "the open state is registered");
ok(tasksPage.includes('filterStatus === "open" ? (t.status !== "pending" && t.status !== "in_progress")'), "Work's open state is pending or in progress, the Today predicate");

// Appointments: the Today count and the Calendar list share one window and one predicate.
const t0 = Date.parse("2026-11-11T15:00:00Z");
const sample = [
  { startTime: t0 - 60_000, status: "confirmed" },            // just started: not in the window
  { startTime: t0, status: "confirmed" },                      // exactly at the start: in
  { startTime: t0 + 6 * day + 23 * 3_600_000, status: "booked" }, // inside the last hour: in
  { startTime: t0 + 7 * day, status: "confirmed" },            // exactly at the end: out (exclusive)
  { startTime: t0 + day, status: "cancelled" }, { startTime: t0 + day, status: "no_show" },
];
eq(appointmentsInWindow(sample, t0, 7).length, 2, "start inclusive, end exclusive, cancelled and no-show excluded");
eq(upcomingAppointmentCount({ appointments: sample }, new Date(t0), 7), appointmentsInWindow(sample, t0, 7).length, "the count is the window list's length");
eq(appointmentsInWindow(sample, t0 + 120_000, 7).map((a) => a.startTime), [t0 + 6 * day + 23 * 3_600_000, t0 + 7 * day], "a later minute drops the appointment that has started and admits the one now inside");
const apptHref = appointmentRow({ isLoading: false, isError: false, data: { appointments: sample } }, new Date(t0)).href;
eq(apptHref, "/dashboard/tasks-appointments?tab=calendar&cal_window_from=2026-11-11T15%3A00%3A00.000Z&cal_window_days=7", "the row carries its exact window start");
eq(appointmentWindowState(new URL(apptHref, "https://x.test").search), { from: "2026-11-11T15:00:00.000Z", days: 7 }, "the Calendar decodes the same window");
eq(buildAppointmentWindowHref("2026-11-11T15:00:00Z", 7), apptHref, "the builder is the single encoder");
for (const bad of ["?cal_window_from=2026-11-11&cal_window_days=7", "?cal_window_from=2026-11-11T15:00:00Z&cal_window_days=99", "?cal_window_from=2026-11-11T15:00:00Z", "?cal_window_from=nope&cal_window_days=7",
  "?cal_window_from=2026-11-11T15:00:00Z&cal_window_from=2026-11-12T15:00:00Z&cal_window_days=7"]) eq(appointmentWindowState(bad), null, `an invalid window is refused: ${bad}`);
// Local-midnight crossing: the label is in the business zone, not the device zone.
eq(formatAppointmentWindow(Date.parse("2026-11-12T04:30:00Z"), 7), "Nov 11, 11:30 PM \u2013 Nov 18, 11:30 PM ET", "the window label is stated in Eastern time");
ok(appointmentRow({ isLoading: false, isError: false, data: { appointments: sample } }, new Date(t0)).note?.includes("ET."), "the row states its window");
const queueSrc = read("client/src/components/dashboard/TodayWorkQueue.tsx");
ok(queueSrc.includes("setInterval(() => setNowMs(") && !queueSrc.includes("useMemo(() => {\n    const start = Math.floor(Date.now()"), "the appointment count's 'now' advances while Today stays open");
ok(read("client/src/pages/dashboard/Calendar.tsx").includes("<AppointmentWindowPanel />"), "the Calendar lists the counted window");

// Pipeline: Reports' Active Pipeline opens the open-stage cohort.
eq(reportDrilldowns.pipeline, "/dashboard/pipeline?cohort=active", "Active Pipeline opens the open-stage cohort");
eq(pipelineCohortState("?cohort=active"), { cohort: "active", issues: [] }, "the cohort parses");
ok(pipelineCohortState("?cohort=everything").cohort === null && pipelineCohortState("?cohort=everything").issues.length === 1, "an unknown pipeline cohort is reported");
const openStages = ["New Lead", "Enriched", "Statement Received", "Review In Progress", "Call Booked", "Proposal Sent", "Negotiation / Follow-Up", "Verbal Commit", "Promise to Submit"];
const boardStagesAll = [...openStages, "Closed Won", "Closed Lost", "Nurture / Not Now", "Legacy Stage"];
eq(focusedBoardStages({ stages: boardStagesAll, showAll: true, onlyStages: openStages, countFor: () => 0 }).visible, openStages, "the cohort shows exactly the open stages, whatever 'show all' says");
eq(focusedBoardStages({ stages: boardStagesAll, showAll: false, onlyStages: openStages, pinnedStage: "Closed Won", countFor: () => 0 }).visible, ["Closed Won"], "an explicit stage pin still wins");
ok(pipeline.includes('data-testid="pipeline-active-cohort"') && pipeline.includes("OPEN_SALES_LEAD_STAGES"), "the Pipeline names the open-stage cohort and uses the schema's open stages");
ok(/d_qa\.id\s*=\s*d\.contact_id AND \(d_qa\.record_class<>'production' OR d_qa\.archived_at IS NOT NULL OR \$\{syntheticQaIdentitySql\("d_qa"\)\}\)/.test(read("server/services/revenue-read-authority.ts")), "Active Pipeline excludes QA fixtures plus non-production and archived linked roots like the list");

console.log(`phase6 today pipeline reports: ${checks} checks passed`);
