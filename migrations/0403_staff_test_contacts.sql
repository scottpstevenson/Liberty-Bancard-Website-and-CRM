-- Additive. A staff member's own contact (made by a staff test such as a booking) can be marked as a staff test so it stays
-- out of cold-outreach recommendations, revenue and pipeline counts. The contact keeps its record class and its history;
-- classification stays with the governed review workflow. Only the allowed marker kinds are widened.
ALTER TABLE staff_test_records DROP CONSTRAINT IF EXISTS staff_test_records_kind_check;
ALTER TABLE staff_test_records ADD CONSTRAINT staff_test_records_kind_check CHECK (source_kind IN ('forms','merchants','applications','introductions','referrals','merchant_referrals','contacts'));
