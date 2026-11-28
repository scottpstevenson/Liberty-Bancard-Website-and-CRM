---
name: Deployment error-count alerts
description: How to read "N error log entries" alerts for the published app; what is expected noise versus a fault.
---

The platform classifies everything written to stderr as ERROR, and every stack-trace line is its own entry. `console.warn`/`console.error(…, err)` therefore inflate the error count roughly tenfold; `console.log` is INFO.

Baseline in production is about 90 ERROR entries per 10 minutes, mostly slow-query diagnostics (`db:transaction_query`, `db:long_checkout`) from the canonical-import-recovery worker. An alert threshold of ~333 is crossed by any burst of logged stack traces.

A `healthcheck / returned status 500` burst of roughly a minute right after each publish is the platform probe hitting the new instance before the server listens (listening takes about a minute after start). It is not an application 5xx; the HTTP 5xx metric stays at zero.

A burst of "GHL CRM operation blocked: runtime_not_selected" from sequence enrollment means the local GHL write control refused the upsert. The enrollment is paused and audited; nothing was sent. Log expected holds as one INFO line, never with the stack.

**Why:** an alert fired at 752 entries while HTTP errors were zero; about two thirds of the entries were stack lines from held GHL enrollments.

**How to apply:** read logs with `getDeploymentLogs` at `minSeverity: "error"`, group by event, and compare with the baseline above before changing code. Check the 5xx metric first. A genuine canonical-import-recovery statement timeout (`sqlState 57014` in `import_cursor_claim`) is a separate performance problem, not noise.
