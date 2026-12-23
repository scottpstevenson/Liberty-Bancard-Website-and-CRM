# Independent follow-up on application6e97d300

Confirmed defect: LB-UX-11 field history omits two shared profile fields. Actual authorized contact update of `title` and `leadSource` returns200 and persists both values. The following authorized field-history request returns200 but excludes those changes. `readContactFieldHistory` omits both keys from its field allowlist. The independent regression fails at the missing `title` assertion. No application code was changed by QA; the test intentionally remains failing until the product correction lands. It is a focused acceptance case, not added to unrelated CI.

Regression: `scripts/qa/test-pr17-contact-history-independent.ts`, invoked through `scripts/run-pr17-qa-runtime.ts --case=contact-history` with an external `PR17_QA_OUTPUT` directory. This uses private PostgreSQL/Redis and actual authenticated handlers, verifies the database write, and does not infer history from source strings. Product owner should preserve existing authorization/redaction, include supported editable fields, and rerun this exact test.

Closed product gap: LB-UX-40 Trash dates pass independently using the real registered handler. The case proves future/past exclusion, impossible date400, reversed range400, agent403, administrator/manager scoped search, deletion actor/time projection and25+4 pagination. Human recovery-period/protection-list approval and broader restore conflicts remain separate.

Counts remain findings3 Passed/57 Partly/6 Unverified/2 Changed by decision and acceptance4 Passed/13 Partly. New execution strengthens or narrows each row; absence of unrelated retesting is not a failure. Detailed outputs remain outside the repository.
