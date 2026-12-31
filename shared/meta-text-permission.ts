/**
 * The two small optional boxes at the end of a Facebook or Instagram form: automated texts, and telling Meta how the lead
 * went. Meta gives a form one title and one block of text for all its boxes, so both explanations sit together, but each
 * box is a separate permission. The live form must use exactly these words, because they are kept as proof of what the
 * person agreed to. Changing them needs a new version and a new Meta form.
 */
export const META_CHOICES = {
  version: "liberty-meta-choices-v1",
  title: "Optional choices",
  body: [
    "Texts: I agree to receive automated text messages from Liberty Bancard about my quote. Consent is optional and is not required to purchase. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help. SMS Terms: libertybancard.com/sms-terms",
    "Help us improve our advertising: With your permission, Liberty Bancard may share your Meta lead ID, whether we spoke or confirmed your interest, the time and an event ID with Meta to measure and improve our ads. We exclude financial details and documents. You can request a quote either way. To withdraw, email privacy@libertybancard.com.",
  ].join("\n\n"),
  texts: "Text me about my quote",
  ads: "I agree to these updates being shared with Meta.",
} as const;

const tidy = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : null);

/** The key of each box, or null unless the notice shows exactly our words and our two boxes, both optional and unticked. */
export function metaChoiceKeys(notice: unknown): { texts: string; ads: string } | null {
  const n = notice as { title?: unknown; body?: { text?: unknown }; checkboxes?: unknown } | null | undefined;
  if (!n || tidy(n.title) !== META_CHOICES.title || tidy(n.body?.text) !== tidy(META_CHOICES.body) || !Array.isArray(n.checkboxes) || n.checkboxes.length !== 2) return null;
  const key = (words: string) => {
    const box = (n.checkboxes as Array<{ key?: unknown; text?: unknown; is_required?: unknown; is_checked_by_default?: unknown } | null>).find((b) => tidy(b?.text) === words);
    return box && box.is_required === false && box.is_checked_by_default === false && typeof box.key === "string" ? box.key : "";
  };
  const texts = key(META_CHOICES.texts), ads = key(META_CHOICES.ads);
  return texts && ads && texts !== ads ? { texts, ads } : null;
}

/** The text box's key on a form, or null unless the form is active, ours, and shows exactly our notice. */
export function metaTextCheckboxKey(form: unknown, formId: string, pageId: string): string | null {
  const f = form as { id?: unknown; page_id?: unknown; status?: unknown; legal_content?: { custom_disclaimer?: unknown } } | null;
  if (!f || f.id !== formId || f.page_id !== pageId || f.status !== "ACTIVE") return null;
  return metaChoiceKeys(f.legal_content?.custom_disclaimer)?.texts ?? null;
}

const phone10 = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

/** What this lead answered. "unclear" when the record is not plainly this person's own answer; it is never treated as a yes. */
export function metaTextAnswer(lead: unknown, want: { leadId: string; formId: string; key: string; phone: string; received: Date }): { answer: "yes" | "no"; at: Date } | "unclear" {
  const l = lead as { id?: unknown; form_id?: unknown; created_time?: unknown; custom_disclaimer_responses?: unknown; field_data?: unknown } | null;
  if (!l || l.id !== want.leadId || l.form_id !== want.formId || !Array.isArray(l.field_data) || !Array.isArray(l.custom_disclaimer_responses)) return "unclear";
  const at = new Date(String(l.created_time ?? "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  const age = want.received.getTime() - at.getTime();
  if (!(age >= -60_000 && age <= 864e5)) return "unclear";
  const phones = (l.field_data as Array<{ name?: unknown; values?: unknown[] }>).filter((x) => x?.name === "phone_number").flatMap((x) => x.values ?? []);
  if (phones.length !== 1 || phone10(phones[0]).length !== 10 || phone10(phones[0]) !== phone10(want.phone)) return "unclear";
  const boxes = (l.custom_disclaimer_responses as Array<{ checkbox_key?: unknown; is_checked?: unknown }>).filter((x) => x?.checkbox_key === want.key);
  if (boxes.length !== 1) return "unclear";
  // Meta's own examples use "1" and "" for ticked and not ticked. Nothing else is guessed at.
  const ticked = boxes[0].is_checked;
  return ticked === true || ticked === "1" ? { answer: "yes", at } : ticked === false || ticked === "" ? { answer: "no", at } : "unclear";
}
