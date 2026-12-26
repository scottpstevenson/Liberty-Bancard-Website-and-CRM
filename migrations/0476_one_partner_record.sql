-- One partner record for the Partners page, the partner organizations page and the partner portal.
--
-- 1. partner_organizations.partner_id connects an organization portal to its partner record. Nothing is matched here: a
--    shared email address or name is not proof that two records are the same business, so staff connect them one by one.
--    While an organization is connected, its commission is the partner record's commission. Its own commission_rate
--    is not changed by connecting it, so dropping the column below brings every earlier rate back.
-- 2. partners had two type fields: partner_type (Referral program) and partner_category (Referral pipeline). partner_type is
--    now the only one. A category that staff chose is copied over only where partner_type still holds its default, so no
--    chosen type is overwritten. partner_category is left as it was.
--
-- TO UNDO (the values from before are kept in partner_type_before_merge):
--   UPDATE partners SET partner_type = NULLIF(partner_type_before_merge, '') WHERE partner_type_before_merge IS NOT NULL;
--   ALTER TABLE partners DROP COLUMN partner_type_before_merge;
--   ALTER TABLE partner_organizations DROP COLUMN partner_id;
-- A code rollback alone may leave all of this in place.
ALTER TABLE partner_organizations ADD COLUMN IF NOT EXISTS partner_id integer REFERENCES partners(id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS partner_organizations_partner_id_uidx ON partner_organizations (partner_id) WHERE partner_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE partners ADD COLUMN IF NOT EXISTS partner_type_before_merge text;
--> statement-breakpoint
UPDATE partners
SET partner_type_before_merge = COALESCE(partner_type, ''),
    partner_type = CASE partner_category WHEN 'agent' THEN 'iso_agent' ELSE partner_category END
WHERE partner_type_before_merge IS NULL
  AND COALESCE(partner_type, 'referral') = 'referral'
  AND partner_category IN ('agent', 'iso', 'cpa_accountant', 'pos_vendor', 'web_agency', 'local_partner');
