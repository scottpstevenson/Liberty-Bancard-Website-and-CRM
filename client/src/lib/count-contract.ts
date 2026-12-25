/**
 * Count contract (Phase 6 CRM-12).
 *
 * Different denominators are all valid, so they are never forced to agree. Instead each count says what it counts (unit),
 * over what (scope), what it leaves out (exclusions), when it was read (as-of), whether the read was whole (completeness)
 * and which authority produced it. A source that failed is "unavailable" and never becomes 0, and a total that no longer
 * describes the present is labelled historical.
 */
export type CountAvailability = "available" | "unavailable";
export type CountCompleteness = "complete" | "partial" | "unknown";
export type CountTemporal = "current" | "historical";

export interface CountContract {
  unit: string;
  scope: string;
  exclusions: string;
  /** ISO time the number was read, or null when the source does not say. */
  asOf: string | null;
  completeness: CountCompleteness;
  authority: string;
  temporal: CountTemporal;
}

export interface CountReading {
  value: number | null;
  availability: CountAvailability;
  contract: CountContract;
}

/** A value is available only when the source says so AND it is a finite, non-negative number. */
export function readCount(value: unknown, available: boolean | undefined, contract: CountContract): CountReading {
  const finite = typeof value === "number" && Number.isFinite(value) && value >= 0;
  if (available !== true || !finite) return { value: null, availability: "unavailable", contract };
  return { value, availability: "available", contract };
}

const numberFormat = new Intl.NumberFormat("en-US");

/** The headline text for a count. Unavailable is words, never "0" or "—" that could read as zero. */
export function countHeadline(reading: CountReading): string {
  return reading.availability === "available" && reading.value !== null ? numberFormat.format(reading.value) : "Unavailable";
}

export function asOfLabel(asOf: string | null | undefined): string {
  if (!asOf) return "at a time that was not recorded";
  const time = Date.parse(asOf);
  if (!Number.isFinite(time)) return "at a time that was not recorded";
  return `as of ${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(time))}`;
}

const COMPLETENESS_TEXT: Record<CountCompleteness, string> = {
  complete: "Every record was counted",
  partial: "Partial: not every record was counted",
  unknown: "Not reported whether every record was counted",
};

/** One readable sentence per field, in a fixed order, so every count can be compared on the same terms. */
export function contractLines(contract: CountContract, availability: CountAvailability = "available"): Array<{ label: string; text: string }> {
  return [
    { label: "Counts", text: contract.unit },
    { label: "Covers", text: contract.scope },
    { label: "Leaves out", text: contract.exclusions },
    { label: "When", text: `${contract.temporal === "historical" ? "Historical total. " : ""}${asOfLabel(contract.asOf)}` },
    { label: "Completeness", text: availability === "unavailable" ? "Not read. The count could not be loaded" : COMPLETENESS_TEXT[contract.completeness] },
    { label: "Source", text: contract.authority },
  ];
}

export type PopulationStageKey = "discovered" | "linked" | "classified" | "selected" | "validated" | "prepared_held" | "admitted" | "sent";

export interface PopulationStage {
  key: PopulationStageKey;
  term: string;
  /** What a rep should understand by this word. */
  meaning: string;
  unit: string;
  /** What it does not mean. */
  notThis: string;
  authority: string;
  owner: { label: string; href: string };
}

/**
 * The eight words reps hear about the South Florida population, each owned by exactly one screen. The numbers live on the
 * owner so that the card, its drill-down and its definition cannot drift apart; this list never adds them together.
 */
export const POPULATION_STAGES: readonly PopulationStage[] = [
  { key: "discovered", term: "Found", unit: "possible details",
    meaning: "A possible email or phone number found by a free lookup and kept for checking.",
    notThis: "Not a business, not a contact and not someone to email. The same business can be found more than once.",
    authority: "Free lookup results", owner: { label: "Program health", href: "/dashboard/lead-ops?tab=health" } },
  { key: "linked", term: "Linked", unit: "contacts and businesses",
    meaning: "A contact matched to a business by something other than the import that brought it in.",
    notThis: "Not sorted by industry, not picked and not checked. Directory and government websites need ownership evidence before they count.",
    authority: "Confirmed business matches", owner: { label: "Enrichment progress", href: "/dashboard/canonical-enrichment?view=backlog" } },
  { key: "classified", term: "Industry set", unit: "businesses",
    meaning: "A business whose industry has been accepted under the current rules.",
    notThis: "Not someone to email. Setting an industry does not pick, check or release anyone.",
    authority: "Accepted industries", owner: { label: "Enrichment progress", href: "/dashboard/canonical-enrichment?view=backlog" } },
  { key: "selected", term: "Picked", unit: "people",
    meaning: "A person picked for outreach from the businesses that are linked and have an industry.",
    notThis: "Not checked and not released. Being picked is a plan, not a send.",
    authority: "Outreach preparation", owner: { label: "Enrichment progress", href: "/dashboard/canonical-enrichment?view=backlog" } },
  { key: "validated", term: "Email checked", unit: "people",
    meaning: "A picked person whose email address was checked recently enough to rely on. People still waiting for an answer are counted as waiting.",
    notThis: "An old or undated answer does not count. A checked address is still not permission to send.",
    authority: "Launch list, checked again each time it is opened", owner: { label: "Enrichment progress, launch list", href: "/dashboard/canonical-enrichment?view=backlog" } },
  { key: "prepared_held", term: "Ready, on hold", unit: "people",
    meaning: "A person whose email is checked and who is waiting in a paused sequence.",
    notThis: "Held means not sent. Releasing people is a separate step for administrators, with a daily limit.",
    authority: "Launch list, ready and on hold", owner: { label: "Outreach readiness", href: "/dashboard/outbound-readiness" } },
  { key: "admitted", term: "In line for a check", unit: "possible details",
    meaning: "A found email address waiting for the email checking service to answer.",
    notThis: "Waiting for a check, not admitted to send, and not the same people as those picked above.",
    authority: "Free lookup results", owner: { label: "Program health", href: "/dashboard/lead-ops?tab=health" } },
  { key: "sent", term: "Sent", unit: "messages",
    meaning: "A message the CRM recorded as sent, counted per campaign or sequence.",
    notThis: "Not a forecast. Nothing is sent until an administrator releases people, so a held population has sent nothing.",
    authority: "Campaign and sequence send records", owner: { label: "Campaigns", href: "/dashboard/campaigns" } },
];

/**
 * Why a People total can differ between screens. Both screens now use the production record class by default, so a
 * difference means the filter or the read time differs; the note names exactly that.
 */
export const PEOPLE_TOTAL_NOTE =
  "People totals count production records only. Test, demo, synthetic and unclassified records are counted separately and appear only when the Record class filter on the desktop People view includes them. Two screens agree when they use the same record class and filters and were read at the same time.";
