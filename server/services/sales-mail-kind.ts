import type { ImapFlow } from "imapflow";

// Liberty workspace code confirmed in Warmforge → Warmup codes. Do not guess from subject or language.
export const warmupCode = "Yvonne-wheel";
/** The same confirmed code can sit in the subject instead of the body. */
export const isWarmupSubject = (subject?: string | null) => !!subject && subject.toLowerCase().includes(warmupCode.toLowerCase());
export async function warmupUids(client: ImapFlow, uids: number[]) {
  if (!uids.length) return new Set<number>();
  const result = await client.search({ uid: uids.join(","), body: warmupCode }, { uid: true });
  if (!Array.isArray(result)) throw new Error("Could not verify warm-up messages");
  return new Set(result);
}
export function salesKind(kind: string, warm: boolean, matched: boolean) {
  if (kind === "bounce" || kind === "auto_reply") return kind;
  if (warm) return "warmup";
  return matched ? "prospect" : "other";
}
