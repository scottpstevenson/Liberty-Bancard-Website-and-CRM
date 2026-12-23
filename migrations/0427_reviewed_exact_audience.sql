ALTER TABLE crm_campaign_revision_reviews ADD COLUMN IF NOT EXISTS audience_hash text,
 ADD COLUMN IF NOT EXISTS audience_size integer,
 ADD COLUMN IF NOT EXISTS audience_bindings jsonb;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_preserve_reviewed_audience() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE preview integer;
BEGIN
 preview:=CASE WHEN TG_OP='DELETE' THEN OLD.preview_id ELSE NEW.preview_id END;
 IF TG_OP='UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW;END IF;
 IF EXISTS(SELECT 1 FROM crm_campaign_revision_reviews WHERE preview_id=preview)
    OR (TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM crm_campaign_revision_reviews WHERE preview_id=OLD.preview_id)) THEN
  IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM campaign_preview_members WHERE preview_id=NEW.preview_id AND contact_id=NEW.contact_id) THEN RETURN NEW;END IF;
  RAISE EXCEPTION 'REVIEWED_AUDIENCE_IMMUTABLE';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END $$;
DROP TRIGGER IF EXISTS crm_preserve_reviewed_audience ON campaign_preview_members;
CREATE TRIGGER crm_preserve_reviewed_audience BEFORE INSERT OR UPDATE OR DELETE ON campaign_preview_members FOR EACH ROW EXECUTE FUNCTION crm_preserve_reviewed_audience();
