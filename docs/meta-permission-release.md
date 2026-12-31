# Native Meta lead reporting

Liberty continues to accept quotes without advertising permission. On an approved submission or linked deal, the Lead quality control saves Still Working, Qualified or Disqualified. Only select Qualified for a genuine interested business. Monthly card volume helps staff review leads and is never included in the reporting payload. Use Privacy controls to record a withdrawal even before a receipt arrives. Verify a privacy request and block the affected requests promptly. A withdrawal prevents future reporting for that request and cannot recall accepted events.

## Activation

1. Keep existing ads on their existing forms. For each new higher-intent copy retain the original answers, banner, quote follow-up and privacy link. Under Privacy policy add the optional, initially unchecked choice below. Never reuse a previous form ID or assume a disclosure alone is a grant.
2. Verify the approved form’s Page, actual ID, custom checkbox key, disclosure version, and publication time. Confirm the exact keys in a lead retrieval test. Configure the new form in HighLevel’s Liberty-only mapping. Only add future copies outside the built-in list to LIBERTY_META_EXTRA_FORMS. Confirm volume and the original lead ID survive the webhook. Use only new forms that collect the supported volume choices.
3. Set META_CRM_LEADS_READ_TOKEN as a deployment-only secret with read access to Liberty’s lead forms and leads. Keep it separate from the dataset token. Set META_CRM_PERMISSION_FORMS to a JSON array with one object per reviewed form. Each must contain form (numeric ID as a string), key (actual checkbox key), from (UTC ISO timestamp at or after publication and verification), and version (liberty-meta-measurement-v1). No configured forms means no automatic grants. Readiness reports configured, registered and lastRead. A recent read alone does not establish permission.
4. The reader verifies each registered form directly once per scan before reading a lead. It requires the exact Liberty Page and form IDs, active status, creation between December 27, 2026 at 05:00 UTC and registration, the approved title and disclosure, and a single matching optional checkbox that starts unchecked. A failed or incomplete lookup leaves that form private and other forms can still be checked. It matches accepted or completed claims less than 24 hours old, the original email and phone, form and lead IDs, time window and exactly one answer matching the registered checkbox key. Only boolean true or the exact string `"1"` grants permission. Boolean false or the empty string records a decline. Other encodings leave the request private. See [Meta’s lead retrieval examples](https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving/). A 30-minute per-process delay bounds repeated provider reads for unresolved responses. Unverifiable or missing evidence leaves the lead private. No historical replay. A grant begins at recording time.
5. Confirm a declined and an opted-in test submission with authorized provider testing tools. Do not generate a false sales outcome or send production conversions for test records. Compare a genuine eligible future conversation and qualification with the queue, Graph acknowledgement and Events Manager separately. Keep the lead-count campaigns unchanged until delivery, matching, meaningful event volume and a separate controlled experiment are approved. Compare cost per qualified lead and actual qualification rate with the existing goal while holding other campaign settings stable.

## Restricted Volume v3 forms

The built-in intake list includes Processing 1729818542126332, Restaurant 1198197553075280 and Auto repair 1539659908061209. All three use the field name liberty_meta_measurement_v1 in the editor. Confirm the actual checkbox_key on the provider receipt before enabling reporting. Form creation and intake registration alone do not change any ads or grant reporting permission.

## Form wording

**How we measure our ads**

With your permission, Liberty Bancard may share your Meta lead ID, whether we spoke or confirmed your interest, the time and an event ID with Meta to measure and improve our ads. We exclude financial details and documents. You can request a quote either way. To withdraw, email privacy@libertybancard.com.

**Optional** — I agree to these updates being shared with Meta.

This release replaces the former manual approval and single-event reporting paths in the December 26 design. There is no data migration. To stop delivery set META_CRM_SEND_ENABLED=false. Keep identity, suppression, pause, release and evidence checks intact.

## Forms that also ask about texts

A form can carry a second optional box for automated texts. Meta gives a form one title and one block of text for all its boxes, so the exact combined words live in `shared/meta-text-permission.ts` (`META_CHOICES`). Register such a form in META_CRM_PERMISSION_FORMS with version `liberty-meta-choices-v1` and the key of the ad reporting box, and list its ID in LIBERTY_META_TEXT_FORMS. Each box is read on its own: a missing or unreadable answer to one is never a yes and does not change the other. Forms with only the ad reporting box keep version `liberty-meta-measurement-v1`, and a second answer on them is still rejected. The release check below covers only the Volume v3 forms.

## Read-only release check

Run `node_modules/.bin/tsx scripts/verify-meta-direct.ts` in the deployment environment. The check uses the same form verifier as the worker and reads one existing lead to verify access. It prints only validation results and counts. Success does not prove an opt-in, a configured registry or conversion delivery. Zero matching responses means activation still needs evidence.
