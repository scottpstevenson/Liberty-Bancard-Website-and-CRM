-- Positive allowlist. Exclude even expired search memory for this first pilot.
select b.id from businesses b join jsonb_to_recordset($1::jsonb) t(id int,name text,city text,state text)
 on b.id=t.id and trim(b.canonical_name)=t.name and trim(b.city)=t.city and upper(trim(b.state))=t.state
where b.record_class='canonical' and b.country='US' and not b.do_not_visit and b.status='new'
 and nullif(trim(b.website_domain),'') is null and nullif(trim(b.main_email),'') is null
 and not exists(select from sdr_merchants m where m.business_id=b.id and
  (m.last_serper_checked_at is not null or nullif(trim(m.domain),'') is not null or nullif(trim(m.website),'') is not null))
 and not exists(select from provider_operations o where o.provider='serper' and o.target_fingerprint='business:'||b.id::text)
 and not exists(select from sfp_identity_quarantines q where q.business_id=b.id and cleared_at is null)
 and not exists(select from serper_contact_page_lookups where business_id=b.id) and not exists(select from sfp_serper_lookup_memory m where m.business_id=b.id)
 and not exists(select from sfp_stage_items i left join provider_operations o on o.id=i.provider_operation_id
   where i.business_id=b.id and (o.provider='serper' or i.provider='serper'))
 and not exists(select from contacts c where c.business_id=b.id and
  (c.existing_merchant_customer or c.do_not_contact or c.do_not_auto_contact or c.opted_out_email
   or c.suppression_reason is not null or c.archived_at is not null or nullif(trim(c.website),'') is not null
   or exists(select from deals d where d.contact_id=c.id and d.stage is distinct from 'Closed Lost')))
