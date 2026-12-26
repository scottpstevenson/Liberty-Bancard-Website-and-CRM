-- Records, when two statements of one month hold the same merchant accounts, whether the later one replaces the earlier one or adds to it.
-- Additive. Empty means nobody has said, and payouts for that month then wait for an answer instead of guessing.
ALTER TABLE residual_imports ADD COLUMN IF NOT EXISTS overlap_choice text;
