-- Single read-only statement. No CRM records returned.
select current_setting('transaction_read_only')='on' as readonly,
 s.enabled and s.state='closed' and p.enabled and p.circuit_state='closed' as enabled,
 -- With no canonical period the consumed counter is cumulative across months.
 -- Keep all pending reservations charged against the current gateway window.
 least(s.local_budget-s.window_calls-p.reserved_units,
       case when p.window_started_at is null and p.window_ends_at is null then
         coalesce(p.local_budget_units, s.local_budget)-s.window_calls-p.reserved_units
       when now() between p.window_started_at and p.window_ends_at then
         coalesce(p.local_budget_units, s.local_budget)-p.reserved_units-p.consumed_units
       else 0 end,
       coalesce(s.provider_balance,2147483647)) as remaining,
 (select count(*)>0 and bool_and(status is not distinct from 'paused') from follow_up_sequences
  where sequence_family like 'sfp-v2-cold-%') as paused,
 (select count(*)::int from sequence_enrollments e join follow_up_sequences q on q.id=e.sequence_id
  where q.sequence_family like 'sfp-v2-cold-%' and e.status='active') as active,
 (select (value #>> '{}')::int from system_settings where key='outboundDailyEmailCap') as account,
 (select daily_limit from sending_identities where email_address='sales@meetlibertybancard.com') as sender,
 (select count(*)::int from provider_operations o where o.provider='serper' and o.billing_state in ('ambiguous','reserved')
  and o.target_fingerprint !~ '^business:[1-9][0-9]*$' and not exists(select from sfp_stage_items i where i.provider_operation_id=o.id)) as unmapped
from serper_control s join provider_controls p on p.provider='serper' where s.id=1
