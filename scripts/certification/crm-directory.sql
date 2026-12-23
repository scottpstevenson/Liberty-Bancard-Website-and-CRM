-- Disposable PostgreSQL fixture only. Never load into an existing database.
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
