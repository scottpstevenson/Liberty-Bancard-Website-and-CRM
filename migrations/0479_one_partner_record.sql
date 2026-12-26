-- One partner record for the Partners page, the partner organizations page and the partner portal. Columns only: this file
-- changes no rows, because Publish would skip that on the live database.
--
-- 1. partner_organizations.partner_id connects an organization portal to its partner record. Nothing is matched here: a
--    shared email address or name is not proof that two records are the same business, so staff connect them one by one.
--    While an organization is connected, its commission is the partner record's commission. Connecting leaves the
--    organization's own commission_rate as it was. Disconnecting writes the agreed percent to it; the audit log keeps the old one.
-- 2. partners had two type fields: partner_type (Referral program) and partner_category (Referral pipeline). partner_type is
--    now the only one. The one-time copy of a chosen category runs when the server starts: partner_type_from_category_v1 in
--    server/services/production-seed-convergence.ts. It keeps the type from before in partner_type_before_merge.
--
-- TO UNDO, after rolling the code back. The first statement puts back only types that still hold the copied value, so a type
-- staff chose since then stays. Leave the marker in system_settings, or the copy would run again with the next release.
--   UPDATE partners SET partner_type = NULLIF(partner_type_before_merge, '')
--    WHERE partner_type_before_merge IN ('', 'referral')
--      AND partner_type = CASE partner_category WHEN 'agent' THEN 'iso_agent' ELSE partner_category END;
--   ALTER TABLE partners DROP COLUMN partner_type_before_merge;
--   ALTER TABLE partner_organizations DROP COLUMN partner_id;
-- A code rollback alone may leave all of this in place.
ALTER TABLE partner_organizations ADD COLUMN IF NOT EXISTS partner_id integer REFERENCES partners(id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS partner_organizations_partner_id_uidx ON partner_organizations (partner_id) WHERE partner_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE partners ADD COLUMN IF NOT EXISTS partner_type_before_merge text;
