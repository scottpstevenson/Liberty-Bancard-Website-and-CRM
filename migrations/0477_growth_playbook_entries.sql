-- Growth playbook checks, weekly numbers and reviews, saved for the whole team instead of in one person's browser.
-- Additive. One row per saved item, so two people working on different items never overwrite each other.
CREATE TABLE IF NOT EXISTS growth_playbook_entries (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
