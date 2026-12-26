/**
 * Email-lane readiness vocabulary (Phase 6 CRM-15).
 *
 * "Configured", "active" and "has enrollments" are not "send-ready". Eight facts are shown separately and none implies
 * another. Every fact comes from an existing authority: the sequence/campaign row, the derived catalog (package pins,
 * approval revision, content hash, runtime selection) and the enrollment records. A fact that is not read is
 * "unknown", never a quiet yes. No state here is permission to send, and nothing here enrolls, releases or resumes
 * anyone: the global pause, release and per-recipient suppression still decide.
 */
import { plainLabel } from "@/lib/plain-label";
import type { CatalogAsset, CatalogPackage, CatalogTruth, ReadinessFact } from "@shared/catalog-truth-contract";

export const LANE_KEYS = ["configuration", "content", "history", "eligibility", "worker", "suppression", "pause", "release"] as const;
export type LaneKey = typeof LANE_KEYS[number];
export type LaneTone = "ok" | "blocked" | "unknown" | "neutral";

export interface LaneState {
  key: LaneKey;
  label: string;
  tone: LaneTone;
  /** Plain-language reading, short enough for a row. */
  summary: string;
  /** Why, in plain words. */
  basis: string;
  /** The catalog's own reason, for an administrator's technical details only. */
  technical?: string;
  href?: string;
}

export const LANE_LABELS: Record<LaneKey, string> = {
  configuration: "Setup",
  content: "Message approval",
  history: "History",
  eligibility: "Current use",
  worker: "Automatic sending",
  suppression: "Contact rules",
  pause: "Pause",
  release: "Release",
};

export type CatalogReadStatus = "ready" | "loading" | "denied" | "unavailable";
export interface CatalogRead { status: CatalogReadStatus; catalog: CatalogTruth | null }

const OUTBOUND_READINESS = "/dashboard/outbound-readiness";
const SFP_POPULATION = "/dashboard/lead-ops?tab=sfp";

const unreadReason = (status: CatalogReadStatus) =>
  status === "loading" ? "The message packages are still loading."
  : status === "denied" ? "The message packages are not readable for your role, so this is unknown rather than no."
  : "The message packages could not be loaded, so this is unknown rather than no.";

const fromFact = (key: LaneKey, fact: ReadinessFact, yes: string, no: string, why: string): LaneState => ({
  key, label: LANE_LABELS[key],
  tone: fact.state === "yes" ? "ok" : fact.state === "no" ? "blocked" : "unknown",
  summary: fact.state === "yes" ? yes : fact.state === "no" ? no : "Could not check",
  basis: why, technical: fact.basis,
});

const unknownState = (key: LaneKey, read: CatalogRead): LaneState => ({
  key, label: LANE_LABELS[key], tone: "unknown", summary: "Could not check", basis: unreadReason(read.status),
});

const SUPPRESSION: LaneState = {
  key: "suppression", label: LANE_LABELS.suppression, tone: "neutral", summary: "Checked for each person before sending",
  basis: "Consent, unsubscribes, bounces, bad addresses and sender limits are checked for each recipient just before a message goes out. They cannot be shown for the whole list.",
};

const RELEASE: LaneState = {
  key: "release", label: LANE_LABELS.release, tone: "neutral", summary: "A separate admin step",
  basis: "An administrator releases people on hold in small, limited groups. Nothing on this page releases, adds or resumes anyone.",
  href: OUTBOUND_READINESS,
};

export interface EnrollmentLike { status?: string | null }

function historyState(enrollments: readonly EnrollmentLike[] | null | undefined): LaneState {
  const base = { key: "history" as const, label: LANE_LABELS.history };
  if (!enrollments) {
    return { ...base, tone: "unknown", summary: "Could not check", basis: "The member list could not be loaded, so no count is shown. It may not be zero." };
  }
  const count = (status: string) => enrollments.filter(e => e.status === status).length;
  const active = count("active"), completed = count("completed");
  const other = enrollments.length - active - completed;
  return {
    ...base, tone: "neutral",
    summary: `${active} active · ${completed} completed${other > 0 ? ` · ${other} other` : ""}`,
    basis: "This is a record of who has been in it. It does not mean anyone will be contacted next.",
  };
}

function pauseState(sequenceStatus: string | null | undefined, pkg: CatalogPackage | undefined): LaneState {
  const base = { key: "pause" as const, label: LANE_LABELS.pause, href: OUTBOUND_READINESS };
  const globalNote = " The outreach pause also applies to every send. See Sending.";
  if (pkg) {
    const paused = pkg.readiness.paused;
    if (paused.state === "yes") return { ...base, tone: "blocked", summary: "This sequence is paused", basis: `Nothing goes out while it is paused.${globalNote}`, technical: paused.basis };
    if (paused.state === "no") return { ...base, tone: "unknown", summary: "This sequence is not paused", basis: `That alone does not start sending.${globalNote}`, technical: pkg.readiness.statusActive.basis };
    return { ...base, tone: "unknown", summary: "Could not check", basis: `Whether it is paused could not be loaded.${globalNote}`, technical: paused.basis };
  }
  if (sequenceStatus === "paused") return { ...base, tone: "blocked", summary: "This sequence is paused", basis: `Nothing goes out while it is paused.${globalNote}` };
  return { ...base, tone: "unknown", summary: sequenceStatus ? `${plainLabel(sequenceStatus)}; the outreach pause is checked elsewhere` : "Could not check", basis: `The status is a setting, not proof that messages go out.${globalNote}` };
}

export interface SequenceLaneInput {
  sequence: { id: number; status?: string | null; totalSteps?: number | null; retiredAt?: string | null };
  catalog: CatalogRead;
  enrollments: readonly EnrollmentLike[] | null | undefined;
}

function packageForAsset(catalog: CatalogTruth | null, key: "sequenceId" | "campaignId", id: number): CatalogPackage | undefined {
  const matches = catalog?.packages.filter(p => p[key] === id) ?? [];
  const current = matches.filter(p => p.lifecycleState === "current");
  if (current.length === 1) return current[0];
  // Never resolve a conflicting current pin by catalog order.
  return current.length === 0 && matches.length === 1 ? matches[0] : undefined;
}
function currentPackageConflict(catalog: CatalogTruth, key: "sequenceId" | "campaignId", id: number): boolean {
  return catalog.packages.filter(p => p[key] === id && p.lifecycleState === "current").length > 1;
}
export function sequencePackage(catalog: CatalogTruth | null, sequenceId: number): CatalogPackage | undefined {
  return packageForAsset(catalog, "sequenceId", sequenceId);
}
export function sequenceAsset(catalog: CatalogTruth | null, sequenceId: number): CatalogAsset | undefined {
  return catalog?.sequences.find(s => s.id === sequenceId);
}
export function campaignPackage(catalog: CatalogTruth | null, campaignId: number): CatalogPackage | undefined {
  return packageForAsset(catalog, "campaignId", campaignId);
}
export function campaignAsset(catalog: CatalogTruth | null, campaignId: number): CatalogAsset | undefined {
  return catalog?.campaigns.find(c => c.id === campaignId);
}

function configurationState(
  row: { status?: string | null; totalSteps?: number | null; retiredAt?: string | null }, pkg: CatalogPackage | undefined,
): LaneState {
  const base = { key: "configuration" as const, label: LANE_LABELS.configuration };
  const status = row.retiredAt ? "Retired" : plainLabel(row.status, "Status not recorded");
  const steps = row.totalSteps == null ? null : Number(row.totalSteps);
  const stepsText = steps == null ? "steps not recorded" : `${steps} ${steps === 1 ? "step" : "steps"}`;
  const note = "This is only how it is set up. It is not permission to send.";
  if (row.retiredAt) return { ...base, tone: "blocked", summary: `Retired · ${stepsText}`, basis: `It is retired and its history is kept. ${note}` };
  if (steps === 0) return { ...base, tone: "blocked", summary: `${status} · no steps`, basis: `It has no steps, so there is nothing to send. ${note}` };
  if (pkg && pkg.readiness.configured.state === "no") return { ...base, tone: "blocked", summary: `${status} · ${stepsText}`, basis: `Part of its setup is missing. ${note}`, technical: pkg.readiness.configured.basis };
  return { ...base, tone: "neutral", summary: `${status} · ${stepsText}`, basis: note };
}

/** Eight separate states for one sequence row. */
export function sequenceLaneStates(input: SequenceLaneInput): LaneState[] {
  const { sequence, catalog: read } = input;
  const catalog = read.status === "ready" ? read.catalog : null;
  const pkg = sequencePackage(catalog, sequence.id);
  const asset = sequenceAsset(catalog, sequence.id);
  const configuration = configurationState(sequence, pkg);
  const history = historyState(input.enrollments);
  const pause = pauseState(sequence.status, pkg);

  if (!catalog) {
    return [configuration, unknownState("content", read), history, unknownState("eligibility", read), unknownState("worker", read), SUPPRESSION, pause, RELEASE];
  }
  if (!pkg) {
    const conflict = currentPackageConflict(catalog, "sequenceId", sequence.id);
    const cls = asset?.catalogClass ?? "unresolved";
    const reason = conflict ? "More than one current package uses this sequence, so none is picked here." : cls === "historical" ? "It belongs to an older package that is no longer used." : "Only sequences in the current package can be released to contacts.";
    return [
      configuration,
      { key: "content", label: LANE_LABELS.content, tone: "neutral", summary: "Checked only for the current package",
        basis: "Message approval is checked only for the package in use now. This sequence is not part of it." },
      history,
      { key: "eligibility", label: LANE_LABELS.eligibility, tone: "blocked", summary: conflict ? "More than one current package uses it" : cls === "historical" ? "From an older package" : "Not part of the current package", basis: reason, technical: asset?.reason, href: SFP_POPULATION },
      { key: "worker", label: LANE_LABELS.worker, tone: "unknown", summary: "Not checked", basis: "Automatic sending is checked only for sequences in the current package." },
      SUPPRESSION, pause, RELEASE,
    ];
  }
  const r = pkg.readiness;
  const content = r.selected.state === "yes" ? r.qualified : r.contentVerified;
  return [
    configuration,
    fromFact("content", content, "Messages approved", "Messages not approved yet", "An administrator approves the exact messages before they can be used."),
    history,
    { ...fromFact("eligibility", r.selected, "In the current package", "Not in the package in use now", "Only the package in use now can be released to contacts."), href: SFP_POPULATION },
    fromFact("worker", r.runtimeSelected, "Switched on for this package", "Switched off for this package", "The server only sends for the packages it is set to run."),
    SUPPRESSION, pause, RELEASE,
  ];
}

export interface CampaignLaneInput {
  campaign: { id: number; status?: string | null; totalSteps?: number | null; totalSent?: number | null };
  catalog: CatalogRead;
}

/** Same eight states for one campaign; its history is the recorded send total, not an enrollment count. */
export function campaignLaneStates(input: CampaignLaneInput): LaneState[] {
  const { campaign, catalog: read } = input;
  const catalog = read.status === "ready" ? read.catalog : null;
  const pkg = campaignPackage(catalog, campaign.id);
  const asset = campaignAsset(catalog, campaign.id);
  const configuration = configurationState({ status: campaign.status, totalSteps: campaign.totalSteps ?? null }, pkg);
  const sent = campaign.totalSent == null ? null : Number(campaign.totalSent);
  const history: LaneState = {
    key: "history", label: LANE_LABELS.history,
    tone: sent == null ? "unknown" : "neutral",
    summary: sent == null ? "Not recorded" : `${sent} sent in total`,
    basis: "This counts emails already sent. This page cannot resume or repeat them.",
  };
  const pause: LaneState = pkg ? pauseState(null, pkg) : {
    key: "pause", label: LANE_LABELS.pause, tone: "unknown", summary: campaign.status ? `${plainLabel(campaign.status)}; the outreach pause is checked elsewhere` : "Could not check",
    basis: "The status is a setting, not proof that messages go out. The outreach pause applies to every send. See Sending.", href: OUTBOUND_READINESS,
  };
  if (!catalog) {
    return [configuration, unknownState("content", read), history, unknownState("eligibility", read), unknownState("worker", read), SUPPRESSION, pause, RELEASE];
  }
  if (!pkg) {
    const conflict = currentPackageConflict(catalog, "campaignId", campaign.id);
    const cls = asset?.catalogClass ?? "unresolved";
    return [
      configuration,
      { key: "content", label: LANE_LABELS.content, tone: "neutral", summary: "Checked only for the current package",
        basis: "Message approval is checked only for the package in use now. This campaign is not part of it." },
      history,
      { key: "eligibility", label: LANE_LABELS.eligibility, tone: "blocked", summary: conflict ? "More than one current package uses it" : cls === "historical" ? "From an older package" : "Not part of the current package",
        basis: conflict ? "More than one current package uses this campaign, so none is picked here." : cls === "historical" ? "It belongs to an older package that is no longer used." : "Only campaigns in the current package can be released to contacts.", technical: asset?.reason, href: SFP_POPULATION },
      { key: "worker", label: LANE_LABELS.worker, tone: "unknown", summary: "Not checked", basis: "Automatic sending is checked only for campaigns in the current package." },
      SUPPRESSION, pause, RELEASE,
    ];
  }
  const r = pkg.readiness;
  const content = r.selected.state === "yes" ? r.qualified : r.contentVerified;
  return [
    configuration,
    fromFact("content", content, "Messages approved", "Messages not approved yet", "An administrator approves the exact messages before they can be used."),
    history,
    { ...fromFact("eligibility", r.selected, "In the current package", "Not in the package in use now", "Only the package in use now can be released to contacts."), href: SFP_POPULATION },
    fromFact("worker", r.runtimeSelected, "Switched on for this package", "Switched off for this package", "The server only sends for the packages it is set to run."),
    SUPPRESSION, pause, RELEASE,
  ];
}

export interface LaneVerdict {
  kind: "blocked" | "not_proven" | "no_blocker_read";
  text: string;
}

/**
 * One sentence an operator can read without opening the details. It names the first blocking state; with no blocker it
 * still never says "ready": unread states are named and the permission boundary is restated.
 */
export function laneVerdict(states: readonly LaneState[]): LaneVerdict {
  const blocked = states.find(s => s.tone === "blocked");
  if (blocked) return { kind: "blocked", text: `Not sending: ${blocked.summary[0].toLowerCase()}${blocked.summary.slice(1)}.` };
  const unknown = states.filter(s => s.tone === "unknown");
  if (unknown.length > 0) {
    return { kind: "not_proven", text: `Not cleared for sending. Still to check: ${unknown.map(s => s.label.toLowerCase()).join(", ")}.` };
  }
  return { kind: "no_blocker_read", text: "Nothing here is blocking it. This is not permission to send: the outreach pause, release and contact rules still decide." };
}

/**
 * What a campaign row says under its name: the next thing to do, never permission to send. A campaign outside the
 * package in use gets null, because the list says that once above the rows and the opened row gives the reason.
 */
export function campaignNextStep(campaign: { status?: string | null; totalSteps?: number | null; hasAudience: boolean }, states: readonly LaneState[]): string | null {
  if (campaign.status === "completed") return "Finished.";
  if (campaign.totalSteps === 0) return "Next: write the first message.";
  if (!campaign.hasAudience) return "Next: choose who it goes to.";
  if (states.find(s => s.key === "eligibility")?.tone === "blocked") return null;
  return laneVerdict(states).text;
}

export type PackageScope = "current" | "historical" | "other";

/** Production/current-package grouping from the catalog authority only; null when the catalog is not read. */
export function packageScopeOf(
  catalog: CatalogRead, kind: "sequence" | "campaign", id: number,
): PackageScope | null {
  if (catalog.status !== "ready" || !catalog.catalog) return null;
  const asset = kind === "sequence" ? sequenceAsset(catalog.catalog, id) : campaignAsset(catalog.catalog, id);
  if (asset?.catalogClass === "current") return "current";
  if (asset?.catalogClass === "historical") return "historical";
  return "other";
}
