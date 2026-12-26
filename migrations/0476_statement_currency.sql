-- Records which currency a processor statement is in, and a fingerprint of the uploaded file so the same file is noticed at upload.
-- Additive. Both stay empty for statements imported earlier: a missing currency is unknown, never assumed to be US dollars.
ALTER TABLE residual_imports ADD COLUMN IF NOT EXISTS currency text;
--> statement-breakpoint
ALTER TABLE residual_imports ADD COLUMN IF NOT EXISTS file_sha256 text;
