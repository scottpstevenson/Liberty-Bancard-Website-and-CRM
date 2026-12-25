export const directoryFixture = String.raw`-- Disposable PostgreSQL fixture only. Never load into an existing database.
create table outbound_send_log(contact_id int,to_address text,sent_at timestamp,status text);
create table email_domain_checks(domain text primary key,status text,mx_host_count int,detail text,checked_at timestamptz);
create table system_settings(key text primary key,value jsonb,updated_at timestamp);
create table contacts(id int primary key, business_id int, website text, company_name text, email text, title text, state text, vertical text, first_name text, last_name text, existing_merchant_customer bool, status text, do_not_contact bool, do_not_auto_contact bool, opted_out_email bool, suppression_reason text, bounced_at timestamp, bounce_date timestamp, contact_bounced_at timestamp, bounce_status text,email_status text,opt_out_status text,unsubscribe_status text,complaint_status text, archived_at timestamp,record_class text default 'production',address text,city text);
create table businesses(id int primary key, record_class text default 'canonical',website_domain text,canonical_name text,state text,street_address text,city text,google_place_id text,main_phone text);
create table deals(contact_id int,stage text);
create table consent_subjects(id int,normalized_email text);
create table consent_subject_global_suppressions(subject_id int,is_suppressed bool);
create table consent_subject_channel_states(id int,subject_id int,channel text,permission_state text);
insert into businesses(id,website_domain,canonical_name,state,street_address,city) values
(1,'mock.test','Shop','FL','11 Main','Miami'),(2,'mock.test','Shop','FL','12 Main','Miami'),(3,'mock.test','Shop','FL','11 Main','Miami'),(4,null,'Solo',null,null,null);
insert into contacts(id,business_id,website,company_name,email,title,state,first_name,last_name,address,city) values
(1,null,'https://www.mock.test/','Shop','amy@mock.test','Owner','FL','Amy','Smith','11 Main','Miami'),
(2,null,'mock.test','Shop','Lee@mock.test','CEO','FL','Lee','Jones','12 Main','Miami'),
(3,2,'mock.test','Shop','lee@mock.test','CEO','FL','Lee','Jones','12 Main','Miami'),
(4,null,'mock.test','Shop','sam@mock.test','CEO','FL','Sam','Hall',null,'Miami'),
(5,null,null,null,null,null,null,null,null,null,null),
(6,2,'mock.test','Shop','sue@mock.test','Owner','FL','Sue','Hall','11 Main','Miami');
update contacts set opted_out_email=true where id=3;
update contacts set archived_at=now() where id=5;
create table staff_test_records(source_kind text,source_id text);
alter table contacts add phone text, add phone_type text, add management_type text, add is_decision_maker boolean, add monthly_volume text, add estimated_processing_volume text, add volume_confidence text, add email_validation_updated_at timestamp, add last_contacted_at timestamp, add updated_at timestamp;
alter table businesses add vertical text, add industry_primary text, add free_enrichment_completed_at timestamp, add free_enrichment_evidence jsonb, add do_not_visit boolean, add updated_at timestamp;
update contacts set vertical='Auto Repair',monthly_volume='$100,000',phone_type='direct',phone='3051234567',management_type='independent',email_status='valid',email_validation_updated_at=now() where id=1;
update businesses set free_enrichment_completed_at=now(), free_enrichment_evidence='{"contactPageEmailCount":1}' where id=1;
alter table contacts add last_contact_channel text, add call_attempts integer;
alter table businesses add effective_vertical_status text,add effective_vertical_id text,add industry_secondary text,add sub_vertical text;
alter table contacts add effective_vertical_status text,add effective_vertical_id text;
create table sunbiz_entities(id integer primary key,entity_name text,principal_city text,principal_state text,principal_address text,vertical text);
create table sunbiz_bootstrap_claims(business_id int,sunbiz_entity_id int,status text);
create table contact_business_link_dispositions(contact_id int,outcome text);
create table business_locations(id int primary key,business_id int,street_address text,city text,state text,phone text,google_place_id text);
create table contact_business_link_candidates(contact_id int,business_id int);
create table contact_business_link_decisions(contact_id int,business_id int,decision text,superseded_at timestamp);
`;
