/**
 * The small optional "text me" checkbox at the end of a Facebook or Instagram form (Meta calls it a custom disclaimer).
 * The live form must use exactly these words, because they are kept as proof of what the person agreed to. Changing them
 * needs a new version and a new Meta form.
 */
export const META_TEXT_NOTICE = {
  version: "meta-text-checkbox-v1",
  title: "Want updates by text?",
  body: "If you check this box, Liberty Bancard can send you automated texts about your quote and our services. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help. You can request a quote either way.",
  checkbox: "Text me about my quote.",
} as const;

const tidy = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : null);

/** The checkbox's key on a form, or null unless the form is active, ours, and shows our exact words with the box optional and unticked. */
export function metaTextCheckboxKey(form: unknown, formId: string, pageId: string): string | null {
  const f = form as { id?: unknown; page_id?: unknown; status?: unknown; legal_content?: { custom_disclaimer?: { title?: unknown; body?: { text?: unknown }; checkboxes?: unknown } } } | null;
  const notice = f?.legal_content?.custom_disclaimer;
  if (!f || f.id !== formId || f.page_id !== pageId || f.status !== "ACTIVE" || !notice || !Array.isArray(notice.checkboxes)) return null;
  if (tidy(notice.title) !== META_TEXT_NOTICE.title || tidy(notice.body?.text) !== META_TEXT_NOTICE.body || notice.checkboxes.length !== 1) return null;
  const box = notice.checkboxes[0] as { key?: unknown; text?: unknown; is_required?: unknown; is_checked_by_default?: unknown };
  return tidy(box.text) === META_TEXT_NOTICE.checkbox && box.is_required === false && box.is_checked_by_default === false && typeof box.key === "string" && box.key ? box.key : null;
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
