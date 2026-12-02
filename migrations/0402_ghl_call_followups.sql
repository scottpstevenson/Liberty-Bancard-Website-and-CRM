-- Additive. Incoming calls to the GoHighLevel number become the same durable, de-duplicated follow-up records as the
-- Google Voice notifications. The provider check is widened (never dropped without a replacement) and two nullable
-- evidence columns are added. No historical backfill and no customer message is sent from this change.
ALTER TABLE voice_call_events DROP CONSTRAINT IF EXISTS voice_call_events_provider_check;
ALTER TABLE voice_call_events ADD CONSTRAINT voice_call_events_provider_check CHECK (provider IN ('google_voice','ghl'));
ALTER TABLE voice_call_events ADD COLUMN IF NOT EXISTS provider_status text;
ALTER TABLE voice_call_events ADD COLUMN IF NOT EXISTS duration_seconds integer;
