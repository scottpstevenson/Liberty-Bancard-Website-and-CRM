# Liberty CRM draft review

The 13 workspaces include separate Partners and Service areas. Staff intake email goes only to Scott. Department queues stay in the CRM. Reps start with their own records. Sharing requires an explicit grant.

Archive, Trash and restore are local. Matt approved the protected categories on December 23, 2026. Production remains unchanged. The administrator-only permanent action is exercised on disposable synthetic records. No automatic purge is planned.

See [findings](findings.json), [acceptance](acceptance.json), [navigation](navigation.json), [field routing](field-routing.json) and [local review](local-review.md). Screenshots and generated test output belong outside Git.

## Approved protections and proposed recovery period

Allow 30 days for recovery before considering manual deletion. This proposal awaits approval and is not an automatic countdown or purge. Keep `LIBERTY_PERMANENT_DELETE` unset. The separate administrator action requires a fresh preview, exact name and a reason. Holds, linked dependencies, submitted originals, signed applications, opt-outs, consent, financial and commission history are protected. User deletion follows transfer to an active replacement and deactivation. Historical activity retains a disabled identifier. GoHighLevel, Gmail and other provider copies remain unchanged. Unresolved links and protected history prevent removal. Audit legacy relationships before enabling this action outside the synthetic rehearsal.
