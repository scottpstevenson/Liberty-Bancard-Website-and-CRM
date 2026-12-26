-- Finding everyone at one company by its website or email domain; without these each lookup reads every contact.
CREATE INDEX CONCURRENTLY IF NOT EXISTS contacts_company_website_idx ON contacts(crm_identity_domain(website)) WHERE archived_at IS NULL;
--> statement-breakpoint
CREATE INDEX CONCURRENTLY IF NOT EXISTS contacts_company_email_host_idx ON contacts(lower(split_part(btrim(email),'@',2))) WHERE archived_at IS NULL;
