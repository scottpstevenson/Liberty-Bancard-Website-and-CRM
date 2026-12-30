/**
 * Text permission asked inside a Facebook or Instagram form. The question on the form must use exactly these words, because
 * they are kept with the answer as proof. The live forms ask their questions before the phone number, so it cannot say "the number you gave". Changing them needs a new version and a new Meta form.
 */
export const META_TEXT_PERMISSION_VERSION = "meta-text-v1";
export const META_TEXT_QUESTION =
  "Can Liberty Bancard send you automated texts about your quote and our payment services? You can request a quote either way. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help.";
export const META_TEXT_YES = "Yes, text me at the number I provide";
export const META_TEXT_NO = "No, phone or email only";

/** Only the exact "yes" answer counts, as its words or as the code Meta makes from them. */
export function isMetaTextYes(answer: unknown): boolean {
  const code = (v: string) => v.toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_+|_+$/g, "");
  return typeof answer === "string" && code(answer) === code(META_TEXT_YES);
}
