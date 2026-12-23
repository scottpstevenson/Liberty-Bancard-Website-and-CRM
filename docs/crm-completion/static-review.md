# Why the 22 static checks failed

The initial local replay at `3300ba6b` continued past failures. It returned 87 passes and 22 failures. All 109 later passed in a continuing local run started at `55dda815`. The independent acceptance records have a different scope. A green source check alone cannot establish runtime behavior.

| Suite | Diagnosis and corrective evidence | Commit |
|---|---|---|
| check-dependency-policy | Local npm links do not carry registry provenance. Require a declared workspace and in-tree resolution. Negative fixtures still reject traversal, mismatched links and missing registry integrity. | db5c0118 |
| check-migration-seed-registration | The historical movement baseline was unregistered. Classify its installation write separately from repeatable seed writes. | e36dd012, 15bfdabc |
| check-queue-compliance | The local upkeep tick was missing from the queue inventory. Register its actual queue and logical job. | 9379a19b |
| test-stage3-c1-query-runtime | The wrapper changed abort behavior. Exercise the original caller signal, bounded reads and older browsers without AbortSignal.any. | 9ec8c526 |
| test-commercial-classification-static | Comparing literal local predicates missed the shared scope. Check the actual comparative route and scoped fixture populations. | 0000a5cc |
| test-reporting-boundaries | Route literals were obsolete after shared filtering. Verify authorized populations over HTTP and PostgreSQL. | 0000a5cc |
| test-stage3-c5-sidebar | The old sidebar is no longer the navigation owner. Check the current role-specific destinations. | 67290cfd |
| test-phase6-mounted | Old titles and task actions no longer described the mounted components. Assert the current visible titles and selected-record destinations. | 555bd613 |
| test-phase6-count-contract | Compare the displayed scope and drill-through with the current typed destination. | 555bd613 |
| test-phase6-contact-and-applications | Inline filter assumptions missed the shared contact and application authority. Exercise its production and all-record cases. | 0000a5cc |
| test-phase6-today-pipeline-reports | The current Home and report owners use scoped worklists. Check those readers and preserved filters. | 0000a5cc, d365d6c7 |
| test-phase6-workspace-identity | New Finance navigation and the movement report required consistent labels and actual destinations. A breadcrumb mismatch needed a UI fix. | e701723e, 85e8f424 |
| scan-tracked-files | Generated CSVs and a raw export were inappropriate repository inputs. Remove dumps and retain structured review records. | 242cdc6c |
| check-api-coverage | The scanner missed mounted installers and paired literal portal routes. Trace registration and reject unmounted handler files. | b6147ab0 |
| test-stage3-d-r2-contracts | Additional page headings bypassed the shared title owner. Repair the rendered hierarchy. | e3d9d502 |
| test-stage3-c1-foundation | The census omitted recruitment and misstated agent access. Align wrappers and navigation, with actor-scoped Trash verification. | 67290cfd |
| scan-paid-provider-adapters | A credit read bypassed the designated adapter. Move it under the same provider owner. | a92dc19b |
| cr06-promotional-boundary-inventory | String matching crossed handler boundaries. Inspect the actual guarded branch in the syntax tree. | 927a6e64 |
| check-cro02-authority | SQL predicates were interpreted as assignments. Parse the SET list and test escape literals and real writes. | 6022437b, 48522823 |
| test-cro03c-initial-continuation-static | The awaited worker alias hid the selection owner. Follow it to the actual selection call. | 82931ba0 |
| test-cro05a-static | Consent-gated public measurement was classified as an intake writer. Keep a separate measurement-boundary test. | dea435eb |
| test-website-email-contracts | Processor selection was counted as an email lane. Check the actual closed delivery paths separately. | 988c8d87 |
