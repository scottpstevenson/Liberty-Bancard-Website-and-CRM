-- Reviewed amounts are independent of legacy text observations. No inferred USD.
CREATE TABLE crm_finance_batches (
 id uuid PRIMARY KEY, source text NOT NULL, period text NOT NULL CHECK(period ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
 currency text NOT NULL CHECK(currency IN ('USD','CAD','EUR','GBP')), created_by varchar NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(source,period,currency,id)
);
CREATE TABLE crm_finance_lines (
 id bigserial PRIMARY KEY, batch_id uuid NOT NULL REFERENCES crm_finance_batches(id),
 source_key text NOT NULL, revision integer NOT NULL CHECK(revision>0), mid text NOT NULL,
 amount_cents bigint NOT NULL, replaces_id bigint REFERENCES crm_finance_lines(id),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(batch_id,source_key), UNIQUE(replaces_id)
);
CREATE TABLE crm_finance_reviews (
 line_id bigint PRIMARY KEY REFERENCES crm_finance_lines(id),
 contact_id integer NOT NULL REFERENCES contacts(id), company_id integer REFERENCES companies(id),
 deal_id integer REFERENCES deals(id), reviewed_by varchar NOT NULL REFERENCES users(id), reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER crm_keep_finance_line BEFORE UPDATE OR DELETE ON crm_finance_lines FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence();
CREATE TRIGGER crm_keep_finance_review BEFORE UPDATE OR DELETE ON crm_finance_reviews FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence();
CREATE TABLE crm_attribution_touches (
 id bigserial PRIMARY KEY, deal_id integer NOT NULL REFERENCES deals(id), source_key text NOT NULL UNIQUE,
 source text NOT NULL, campaign text, touched_at timestamptz NOT NULL, created_by varchar NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER crm_keep_attribution BEFORE UPDATE OR DELETE ON crm_attribution_touches FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence();
