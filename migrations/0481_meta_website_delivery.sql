-- No browser IDs, payloads, receipts, access tokens or IPs in the delivery ledger.
CREATE TABLE IF NOT EXISTS meta_website_delivery (
  event_name text NOT NULL CHECK(event_name IN ('PageView','Lead')),
  event_id uuid NOT NULL,
  first_attempt timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 1,
  delivered_at timestamptz,
  last_result text NOT NULL DEFAULT 'sending',
  PRIMARY KEY(event_name, event_id)
);
CREATE INDEX IF NOT EXISTS meta_website_delivery_created ON meta_website_delivery(first_attempt);
