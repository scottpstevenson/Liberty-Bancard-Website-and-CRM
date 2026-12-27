/** The Meta form's monthly card volume answers: the form's own code, then the wording kept with the request. */
export const META_VOLUME_LABELS = new Map([
  ["under_10k", "Under $10,000"],
  ["10k_to_25k", "$10,000 to under $25,000"],
  ["25k_to_50k", "$25,000 to under $50,000"],
  ["50k_to_100k", "$50,000 to under $100,000"],
  ["100k_plus", "$100,000 or more"],
  ["not_processing", "I’m not taking cards yet"],
  ["unsure", "I’m not sure"],
]);

const META_LEAD_NOTE = /^Meta Instant Form • (?:PROCESSING|RESTAURANT|AUTO_REPAIR|FREE_TERMINAL)\nBusiness: [^\n]+\nPayments: [^\n]+\nRequest: ([^\n]+)\n(?:Monthly card volume: ([^\n]+)\n)?Meta lead (\d+) \/ form (\d+)$/;

/**
 * The answers a Meta lead gave, read back from the message its intake wrote (server/routes/meta-native.ts). Null for any
 * other request. `volume` is null when the lead came through an older Meta form, which did not keep that answer.
 */
export function readMetaLeadNote(attributionRefs: unknown): { request: string; volume: string | null } | null {
  const refs = attributionRefs as { schema?: unknown; mode?: unknown; note?: unknown; attribution?: { landingPage?: unknown } | null } | null | undefined;
  if (refs?.schema !== "wc-inquiry-v1" || refs.mode !== "general_inquiry") return null;
  const match = String(refs.note ?? "").match(META_LEAD_NOTE);
  if (!match || refs.attribution?.landingPage !== `meta:instant-form/${match[4]}`) return null;
  return { request: match[1], volume: [...META_VOLUME_LABELS.values()].includes(match[2]) ? match[2] : null };
}
