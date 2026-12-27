CREATE TABLE IF NOT EXISTS meta_crm_feedback (
 request_id uuid NOT NULL REFERENCES inbound_requests(id) ON DELETE CASCADE,
 stage text NOT NULL CHECK (stage IN ('Contacted','QualifiedLead','ApplicationSubmitted','Approved','ConvertedLead')),
 event_id text NOT NULL UNIQUE,
 occurred_at timestamptz NOT NULL,
 reviewed_by text NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','retry','sent','blocked','failed','cancelled')),
 attempts int NOT NULL DEFAULT 0,
 next_attempt timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 cancelled_by text,
 cancelled_at timestamptz,
 PRIMARY KEY(request_id,stage)
);
CREATE INDEX IF NOT EXISTS meta_crm_due ON meta_crm_feedback(next_attempt) WHERE state IN ('pending','retry');
