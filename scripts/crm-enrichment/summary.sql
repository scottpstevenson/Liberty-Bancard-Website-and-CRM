with b as (select industry,count(*) businesses,count(*) filter(where linked>0) businesses_with_contacts,
 count(*) filter(where leaders>0) businesses_with_named_leader,
 count(*)filter(where basis='name') name_only_labels from crm_evidence_businesses_v3 group by 1),
bo as (select old industry,count(*) businesses_before from crm_evidence_businesses_v3 group by 1),
c as (select industry,count(*) contacts,count(bid) linked_contacts,count(method) new_links,
 count(*) filter(where bid is null and scope='parent') parent_only,
 count(*)filter(where bid is null) without_direct_link from crm_evidence_contacts_v3 group by 1),
co as (select old industry,count(*) contacts_before,count(original) linked_before from crm_evidence_contacts_v3 group by 1)
select industry,coalesce(businesses_before,0) businesses_before,coalesce(businesses,0) businesses,
 coalesce(businesses_with_contacts,0) businesses_with_contacts,coalesce(businesses_with_named_leader,0) businesses_with_named_leader,
 coalesce(contacts_before,0) contacts_before,coalesce(contacts,0) contacts,coalesce(linked_before,0) linked_before,
 coalesce(linked_contacts,0) linked_contacts,coalesce(new_links,0) new_links,coalesce(parent_only,0) parent_only,
 coalesce(without_direct_link,0) without_direct_link,coalesce(name_only_labels,0) name_only_labels,coalesce(groups_n,0) contact_only_groups,coalesce(contacts_n,0) contacts_in_groups
 from b full join bo using(industry) full join c using(industry) full join co using(industry) full join crm_evidence_groups_v3 using(industry) order by businesses desc,industry
