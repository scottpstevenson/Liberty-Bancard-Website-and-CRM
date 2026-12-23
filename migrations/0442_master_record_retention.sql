-- Local CRM master visibility only. Never rewrites inventory/commercial identity,
-- ownership, child lifecycle, financial history, or provider state.
CREATE TABLE IF NOT EXISTS crm_master_record_retention (
 kind text NOT NULL CHECK(kind IN ('company','location')),
 record_id integer NOT NULL CHECK(record_id>0),
 state text NOT NULL CHECK(state IN ('active','archived')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 10 AND 2000),
 changed_by varchar NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(kind,record_id)
);
CREATE INDEX IF NOT EXISTS crm_master_retention_archive ON crm_master_record_retention(kind,record_id) WHERE state='archived';
