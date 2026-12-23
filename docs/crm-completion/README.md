# Liberty CRM draft review

The 13 workspaces include separate Partners and Service areas. Staff intake email goes only to Scott. Department queues stay in the CRM. Reps start with their own records. Sharing requires an explicit grant.

Archive, Trash and restore are local. Permanent deletion is disabled pending approval of the protected categories and recovery period. No automatic purge is planned.

See [findings](findings.json), [acceptance](acceptance.json), [navigation](navigation.json), [field routing](field-routing.json) and [local review](local-review.md). Screenshots and generated test output belong outside Git.

## Proposed Trash policy

Allow 30 days for recovery before considering manual deletion. This proposal awaits approval and is not an automatic countdown or purge. Keep `LIBERTY_PERMANENT_DELETE` unset. The separate administrator action requires a fresh preview, exact name and a reason. Holds, linked dependencies, submitted originals, signed applications, opt-outs, consent, financial and commission history are protected. User deletion follows transfer to an active replacement and deactivation. Historical activity retains a disabled identifier. GoHighLevel, Gmail and other provider copies remain unchanged. Approval still requires reviewing legacy relationships and retention rules.
