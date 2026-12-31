import { z } from "zod";
import { META_CHOICES, metaChoiceKeys } from "@shared/meta-text-permission";

export const libertyPage = "655096924355180";
const earliest = Date.parse("2026-12-27T05:00:00Z");
const numericId = z.string().regex(/^\d{6,24}$/);
// Graph uses both basic (+0000) and extended (+00:00) time zone offsets.
const timestamp = z.string().transform(value => value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"))
  .pipe(z.string().datetime({offset:true})).transform(value => Date.parse(value));
const metadata = z.object({
  id: numericId, page_id: z.literal(libertyPage), status: z.literal("ACTIVE"),
  created_time: timestamp, error: z.never().optional(),
});
const wording = (expected:string) => z.string().transform(s => s.trim().replace(/\s+/g," ")).pipe(z.literal(expected));
const disclosure = z.object({
  title: wording("How we measure our ads"),
  body: z.object({text: wording("With your permission, Liberty Bancard may share your Meta lead ID, whether we spoke or confirmed your interest, the time and an event ID with Meta to measure and improve our ads. We exclude financial details and documents. You can request a quote either way. To withdraw, email privacy@libertybancard.com.")}),
  checkboxes: z.tuple([z.object({
    key: z.string().min(1), is_required: z.literal(false), is_checked_by_default: z.literal(false),
    text: wording("I agree to these updates being shared with Meta."),
  })]),
});
/** Forms with only the ad reporting box, and forms that also have the texts box. */
export const permissionVersions = ["liberty-meta-measurement-v1", META_CHOICES.version] as const;
/** The ad reporting box's key when the form shows the exact notice of that version. */
function reportingKey(notice:unknown, version:string) {
  if (version === META_CHOICES.version) return metaChoiceKeys(notice)?.ads;
  const result = disclosure.safeParse(notice);
  return result.success ? result.data.checkboxes[0].key : undefined;
}
type Registration = {form:string; from:string; key:string; version:string};
type Result = "verified" | "registration" | "unavailable" | "ownership" | "date" | "disclosure";

// Only a direct form lookup can establish ownership here. Never retain Graph data
// across scans or include the credential, provider body or lead fields in errors.
export function createFormCheck(token:string, read:typeof fetch = fetch) {
  const cache = new Map<string,Result>();
  return async function check(reg:Registration):Promise<Result> {
    const from = Date.parse(reg.from);
    if (!numericId.safeParse(reg.form).success || !Number.isFinite(from) || from > Date.now() ||
        !permissionVersions.some(version => version === reg.version) || !reg.key || !token.trim()) return "registration";
    const cacheKey = JSON.stringify([reg.form,reg.from,reg.key,reg.version]);
    const prior = cache.get(cacheKey);
    if (prior) return prior;
    let result:Result = "unavailable";
    try {
      const res = await read("https://graph.facebook.com/v25.0/"+reg.form+
        "?fields=id,page_id,status,created_time,legal_content", {
          method:"GET", headers:{Authorization:"Bearer "+token}, redirect:"error", signal:AbortSignal.timeout(3500),
        });
      if (res.ok) {
        const data = await res.json();
        const form = metadata.safeParse(data);
        if (!form.success || form.data.id !== reg.form) result = "ownership";
        else if (!(form.data.created_time >= earliest && form.data.created_time <= from)) result = "date";
        else if (reportingKey(data?.legal_content?.custom_disclaimer,reg.version) !== reg.key) result = "disclosure";
        else result = "verified";
      }
    } catch { /* Keep this form private and continue the scan. */ }
    cache.set(cacheKey,result);
    return result;
  };
}
