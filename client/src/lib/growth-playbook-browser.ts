import type { PlaybookChannel, PlaybookReview } from "@shared/growth-playbook";

/** Until the playbook was shared, each browser kept its own copy under these names. */
const TASKS = "gp_task_checks_v1", SCORECARD = "gp_scorecard_v1", REVIEWS = "gp_weekly_review_v1", REUSE = "gp_repurpose_week_v1", PARTNERS = "gp_partner_pipeline_v1";
export const SHARED_KEYS = [TASKS, SCORECARD, REVIEWS, REUSE], PARTNER_KEYS = [PARTNERS];
export type OldPartner = { name: string; company?: string; type?: string; dateContacted?: string; status?: string; notes?: string; nextAction?: string };
export type OldPlaybook = { items: Array<{ key: string; value: unknown }>; checks: number; channels: number; reviews: number; partners: OldPartner[] };

/** Monday of the week that contains `day`, as a calendar date. */
export function mondayOf(day: Date): string {
  const monday = new Date(day.getFullYear(), day.getMonth(), day.getDate() - ((day.getDay() + 6) % 7), 12);
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
}
export function addWeeks(monday: string, weeks: number): string {
  return new Date(Date.parse(`${monday}T12:00:00Z`) + weeks * 604_800_000).toISOString().slice(0, 10);
}
/** The old review key counted weeks from Sunday, such as 2026-W52. */
function mondayOfOldWeek(key: string): string | null {
  const [, year, week] = /^(\d{4})-W(\d{1,2})$/.exec(key) ?? [];
  return year ? mondayOf(new Date(Number(year), 0, (Number(week) - 1) * 7 - new Date(Number(year), 0, 1).getDay() + 2)) : null;
}

const known = (id: unknown, ids: ReadonlySet<string>): id is string => typeof id === "string" && ids.has(id);
const text = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : "";
const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.min(99_999, Math.max(0, Math.round(value))) : null;
const list = (value: unknown): any[] => Array.isArray(value) ? value.filter(row => row && typeof row === "object") : [];

/** Reads what this browser still holds and turns it into shared items. Anything damaged or unknown is left out. */
export function readOldPlaybook(read: (key: string) => string | null, ids: { tasks: ReadonlySet<string>; channels: ReadonlySet<string>; review: ReadonlySet<string> }): OldPlaybook {
  const json = (key: string): any => { try { return JSON.parse(read(key) || "null"); } catch { return null; } };
  const items: OldPlaybook["items"] = [];

  for (const [id, done] of Object.entries(json(TASKS) ?? {})) if (done === true && known(id, ids.tasks)) items.push({ key: `task:${id}`, value: { done } });
  const checks = items.length;

  const scorecard = json(SCORECARD);
  for (const row of list(scorecard?.channels)) {
    if (!known(row.id, ids.channels) || typeof scorecard.mondayKey !== "string" || !/^\d{4}-\d\d-\d\d$/.test(scorecard.mondayKey)) continue;
    // Weeks nobody filled in were stored as zeros at first, so a row of only zeros was never used.
    const numbers = Array.isArray(row.weeks) && row.weeks.some((n: unknown) => n) ? row.weeks.slice(-4) : [];
    const weeks: PlaybookChannel["weeks"] = {};
    numbers.forEach((n: unknown, i: number) => { const value = count(n); if (value !== null) weeks[addWeeks(scorecard.mondayKey, i - (numbers.length - 1))] = value; });
    const owner = text(row.owner, 80).trim();
    if (owner || Object.keys(weeks).length) items.push({ key: `channel:${row.id}`, value: { owner, weeklyTarget: count(row.weeklyTarget) ?? 0, weeks } satisfies PlaybookChannel });
  }
  const channels = items.length - checks;

  let reviews = 0;
  for (const row of list(json(REVIEWS))) {
    const monday = mondayOfOldWeek(String(row.weekKey));
    const done = Object.entries(row.checklistDone ?? {}).filter(([id, on]) => on === true && known(id, ids.review));
    if (!monday || !(done.length || row.notes || row.focusChannel || row.signupsActual || row.signupsTarget || row.completedAt)) continue;
    reviews++;
    for (const [id] of done) items.push({ key: `review-check:${monday}:${id}`, value: { done: true } });
    const completedAt = typeof row.completedAt === "string" && !Number.isNaN(Date.parse(row.completedAt)) ? new Date(row.completedAt).toISOString() : null;
    items.push({ key: `review:${monday}`, value: { signupsActual: text(row.signupsActual, 9), signupsTarget: text(row.signupsTarget, 9), focusChannel: text(row.focusChannel, 200), notes: text(row.notes, 4000), completedAt } satisfies PlaybookReview });
  }
  const partners = list(json(PARTNERS)).filter(row => typeof row.name === "string" && row.name.trim()) as OldPartner[];
  return { items, checks, channels, reviews, partners };
}

/** A cell that starts like a formula is quoted so a spreadsheet shows it as text. */
const cell = (value: unknown) => { const raw = String(value ?? ""); return `"${(/^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw).replace(/"/g, '""')}"`; };
export function partnerCsv(partners: readonly OldPartner[]): string {
  return [["Name", "Company", "Type", "Date contacted", "Status", "Notes", "Next step"], ...partners.map(p => [p.name, p.company, p.type, p.dateContacted, p.status, p.notes, p.nextAction])].map(row => row.map(cell).join(",")).join("\n");
}
