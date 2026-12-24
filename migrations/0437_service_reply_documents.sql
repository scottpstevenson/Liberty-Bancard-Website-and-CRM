-- References to existing approved merchant files only; this grants no file access.
CREATE TABLE crm_service_reply_documents (
 reply_id bigint NOT NULL REFERENCES crm_portal_replies(id), document_id integer NOT NULL REFERENCES documents(id),
 PRIMARY KEY(reply_id,document_id)
);
