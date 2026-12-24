/**
 * Signals that a website form was filled in by a script. They only ever FLAG a request for the person who reviews it:
 * nothing here rejects, delays or drops a submission, and a visitor never sees the result.
 *
 * The browser reports two signals in one small header (seconds on the form, and whether the hidden field was filled).
 * A client that does not send it is simply unmeasured, never suspicious.
 */
export const FORM_SIGNAL_HEADER = "X-Liberty-Form";
/** A person cannot read and complete the shortest form faster than this. */
export const FORM_MIN_SECONDS = 3;

export interface FormSignals { seconds: number | null; hiddenFieldFilled: boolean }

export function formSignalValue(startedAt: number, hiddenValue: string | null | undefined, now = Date.now()): string {
  const seconds = Math.min(86_400, Math.max(0, Math.round((now - startedAt) / 1000)));
  return `t=${seconds};h=${hiddenValue?.trim() ? 1 : 0}`;
}

/** Reads the header strictly. Anything unexpected counts as "not measured". */
export function readFormSignals(raw: unknown): FormSignals | null {
  const match = typeof raw === "string" ? /^t=(\d{1,5});h=([01])$/.exec(raw) : null;
  return match ? { seconds: Number(match[1]), hiddenFieldFilled: match[2] === "1" } : null;
}

const vowels = /[aeiouyáéíóúüàèìòùâêîôûäëïöãõåæœø]/gi;

/** One word that no language writes: scrambled capitals, or a long run with almost no vowels. */
function scrambledWord(word: string): boolean {
  if (word.length < 8 || !/^[\p{Script=Latin}]+$/u.test(word)) return false;
  if (word === word.toUpperCase()) return false; // Initials and signage such as "HVACPLMB" are ordinary business names.
  const share = (word.match(vowels)?.length ?? 0) / word.length;
  const capitalJumps = word.match(/\p{Ll}\p{Lu}/gu)?.length ?? 0;
  return share < 0.15 || (capitalJumps >= 3 && word.length / (capitalJumps + 1) < 3);
}

export function looksScrambled(value: string | null | undefined): boolean {
  return (value ?? "").split(/[^\p{L}]+/u).some(scrambledWord);
}

/** Many single-letter dots in a mailbox name ("a.b.cd.e.f@...") is a known way to reuse one inbox for bulk forms. */
function dottedMailbox(email: string | null | undefined): boolean {
  const local = (email ?? "").split("@")[0];
  return (local.match(/\./g)?.length ?? 0) >= 4;
}

export interface SpamInput {
  businessName?: string | null; contactName?: string | null; email?: string | null;
  signals?: FormSignals | null;
  /** Other requests from the same connection within an hour of this one. */
  sameNetwork?: number;
  /** Other requests with the same phone number or the same message, sent under a different email within a day. */
  sameDetails?: number;
}

/** Plain reasons shown to the reviewer; empty means nothing looked automated. */
export function spamReasons(input: SpamInput): string[] {
  const reasons: string[] = [];
  if (looksScrambled(input.businessName)) reasons.push("Business name looks random");
  if (looksScrambled(input.contactName)) reasons.push("Contact name looks random");
  if (dottedMailbox(input.email)) reasons.push("Unusual email address");
  if (input.signals?.hiddenFieldFilled) reasons.push("Filled a field people cannot see");
  if (input.signals?.seconds != null && input.signals.seconds < FORM_MIN_SECONDS) reasons.push("Form was completed in under 3 seconds");
  if ((input.sameNetwork ?? 0) >= 4) reasons.push("Many requests from the same connection within an hour");
  if ((input.sameDetails ?? 0) >= 2) reasons.push("Same details sent under several email addresses");
  return reasons;
}
