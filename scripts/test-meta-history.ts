import { classifyGhlOperation } from "../server/services/ghl-capability-policy";
import assert from "node:assert/strict";
import { pool } from "../server/db";
import {
  metaBatch,
  reconcileMetaLead,
} from "../server/services/meta-lead-reconciliation";
import {
  readMetaHistory,
  libertyLocation as locationId,
  type Identity,
} from "../server/services/meta-lead-history";
import { getContactCommunicationEvents } from "../server/services/communication-events";

export async function exerciseHistory(id: string) {
  const {
    rows: [r],
  } = await pool.query("SELECT * FROM inbound_requests WHERE id=$1", [id]);
  const cid = r.contact_id;
  const profile = async () =>
    (await pool.query("SELECT * FROM contacts WHERE id=$1", [cid])).rows[0];
  const task = async () =>
    (
      await pool.query(
        "SELECT t.* FROM tasks t JOIN inbound_request_work_links w ON w.task_id=t.id WHERE w.request_id=$1",
        [id],
      )
    ).rows[0];
  const remote = "remote" + cid;
  const msg = {
    contactId: remote,
    conversationId: "thread",
    locationId,
    id: "msg1",
    altId: "alt1",
    messageType: "TYPE_EMAIL",
    status: "sent",
    direction: "outbound",
    dateAdded: new Date().toISOString(),
    userId: "staff",
    meta: { email: { to: [r.submitted_email] } },
  };
  let single = false;
  const reader = (identity: Identity) =>
    readMetaHistory(identity, async (path) => {
      assert.equal(classifyGhlOperation("GET", path), "crm_read");
      if (path.startsWith("/conversations/messages/email/")) {
        assert.equal(classifyGhlOperation("POST", path), "communication");
        const id = path.split("/").pop();
        return {
          emailMessage: {
            ...msg,
            id,
            threadId: "group",
            direction: id === "reply" ? "inbound" : "outbound",
            meta: undefined,
            to: [r.submitted_email],
          },
        };
      }
      if (path.startsWith("/contacts/"))
        return {
          contact: {
            id: remote,
            locationId,
            email: identity.email,
            phone: identity.phone,
          },
        };
      if (path.startsWith("/conversations/search"))
        return {
          conversations: [{ id: "thread", contactId: remote, locationId }],
        };
      if (path.includes("lastMessageId=older"))
        return {
          messages: {
            messages: [
              {
                ...msg,
                id: "group",
                direction: single ? "outbound" : undefined,
                status: "sent",
                meta: {
                  email: { messageIds: single ? [msg.id] : [msg.id, "reply"] },
                },
              },
            ],
            nextPage: false,
          },
        };
      return {
        messages: {
          messages: [
            { ...msg, id: "incoming", direction: "inbound" },
            { ...msg, id: "draft", status: "pending" },
            { ...msg, id: "before", dateAdded: "2020-01-01T00:00:00Z" },
            {
              ...msg,
              id: "wrong",
              meta: { email: { to: ["wrong@example.invalid"] } },
            },
          ],
          nextPage: true,
          lastMessageId: "older",
        },
      };
    });
  await pool.query(
    "UPDATE contacts SET monthly_volume=NULL,need_terminal=false,assigned_to=NULL WHERE id=$1",
    [cid],
  );
  await pool.query("UPDATE deals SET owner=NULL WHERE id=$1", [r.deal_id]);
  const first = await profile();
  const preview = await reconcileMetaLead(id, false, reader);
  assert.equal(preview.matchedEmails, 1);
  assert.equal(preview.highLevelLink, "would_link");
  const { listSubmissions } = await import("../server/services/intake-center");
  const attention = async () => (await listSubmissions({type:"forms",view:"attention",page:1,includePrivacy:true})).rows.find(row => row.id === id);
  assert.equal((await attention())?.meta_issue, "unlinked");
  await pool.query("INSERT INTO staff_test_records(source_kind,source_id,reason,marked_by) VALUES ('forms',$1,'fixture','reviewer')",[id]);
  assert.ok((await reconcileMetaLead(id,true,async () => { throw Error("staff reader must not run"); })).skip);
  assert.equal(await attention(),undefined);
  await pool.query("DELETE FROM staff_test_records WHERE source_kind='forms' AND source_id=$1",[id]);
  await pool.query("UPDATE inbound_requests SET attribution_refs=attribution_refs || jsonb_build_object('submittedName','LIBERTY INTERNAL QA') WHERE id=$1",[id]);
  assert.ok((await reconcileMetaLead(id,false,reader)).skip);
  await pool.query("UPDATE inbound_requests SET attribution_refs=$2 WHERE id=$1",[id,r.attribution_refs]);
  const other = (await pool.query("SELECT id FROM contacts WHERE id<>$1 LIMIT 1",[cid])).rows[0];
  await pool.query("UPDATE contacts SET ghl_contact_id=$2 WHERE id=$1",[other.id,remote]);
  assert.equal((await reconcileMetaLead(id,false,reader)).historyIssue,"conflicting_link");
  await pool.query("UPDATE contacts SET ghl_contact_id=NULL WHERE id=$1",[other.id]);
  assert.equal(preview.historyIssue, "recipient_review");
  assert.ok(
    (await metaBatch(null, 25, false)).results.some((x) => x.id === id),
  );
  assert.deepEqual(await profile(), first);
  const original = await task();
  await pool.query(
    "UPDATE inbound_requests SET attribution_refs=attribution_refs-'submittedPhone' WHERE id=$1",
    [id],
  );
  assert.equal(
    (await reconcileMetaLead(id, true)).skip,
    "legacy_identity_review",
  );
  assert.ok(
    (
      await reconcileMetaLead(id, true, async () => {
        throw Error("offline");
      })
    ).skip,
  );
  await assert.rejects(
    readMetaHistory(
      {
        email: r.submitted_email,
        phone: "1234567890",
        since: new Date(),
        ghlId: null,
      },
      async () => ({
        contact: {
          id: remote,
          locationId,
          email: r.submitted_email,
          phone: "5555555555",
        },
      }),
    ),
    /identity_review/,
  );
  assert.deepEqual(await profile(), first);
  msg.status = "pending";
  assert.equal(
    (await reconcileMetaLead(id, false, reader)).pendingAttempts?.length,
    0,
  );
  single = true;
  const plan = await reconcileMetaLead(id, false, reader);
  assert.equal(plan.pendingAttempts?.length, 1);
  assert.equal(plan.identitySource, "highlevel_verified");
  assert.equal(plan.wouldAnnotateReview, true);
  assert.equal(plan.contactOwner, true);
  assert.equal(plan.dealOwner, true);
  assert.deepEqual(await profile(), first);
  assert.deepEqual(await task(), original);
  const attempt = await reconcileMetaLead(id, true, reader);
  assert.equal(attempt.imported, 0);
  assert.equal(attempt.highLevelLink, "link_disabled");
  assert.equal((await profile()).ghl_contact_id, null);
  assert.equal((await reconcileMetaLead(id,true,reader,true)).highLevelLink,"linked");
  assert.equal((await profile()).ghl_contact_id,remote);
  assert.ok(!(await attention())?.meta_issue);
  assert.equal(attempt.reviewUpdated, true);
  assert.equal((await profile()).last_contacted_at, first.last_contacted_at);
  assert.match((await task()).description, /Delivery unconfirmed/);
  assert.equal((await task()).status, original.status);
  assert.equal(
    (await reconcileMetaLead(id, true, reader)).reviewUpdated,
    false,
  );
  msg.status = "sent";
  const results = await Promise.all([
    reconcileMetaLead(id, true, reader),
    reconcileMetaLead(id, true, reader),
  ]);
  assert.equal(
    results.reduce((n, x) => n + (x.imported ?? 0), 0),
    1,
  );
  const updated = await profile();
  assert.equal(updated.monthly_volume, "Under $10,000");
  assert.equal(updated.need_terminal, true);
  assert.equal(updated.assigned_to, "scott@libertybancard.com");
  assert.ok(updated.last_contacted_at);
  assert.equal((await task()).status, original.status);
  assert.equal((await task()).authority_fence, original.authority_fence + 2);
  assert.match((await task()).description, /HighLevel email/);
  assert.doesNotMatch((await task()).description, /Delivery unconfirmed/);
  const events = await getContactCommunicationEvents(cid, 100, "meta-reviewer");
  assert.equal(events.filter((e) => e.ghlMessageId === msg.id).length, 1);
  assert.equal(
    events.find((e) => e.ghlMessageId === msg.id)?.direction,
    "outbound",
  );
  assert.deepEqual(
    await getContactCommunicationEvents(cid, 100, "unknown"),
    [],
  );
  msg.status = "pending";
  assert.equal(
    (await reconcileMetaLead(id, true, reader)).reviewUpdated,
    false,
  );
  assert.equal(
    (await reconcileMetaLead(id, false, reader)).pendingAttempts?.length,
    0,
  );
  assert.doesNotMatch((await task()).description, /Delivery unconfirmed/);
  msg.status = "bounced";
  assert.equal((await reconcileMetaLead(id, true, reader)).refreshed, 1);
  assert.equal(
    (await getContactCommunicationEvents(cid, 100, "meta-reviewer")).find(
      (e) => e.ghlMessageId === msg.id,
    )?.status,
    "bounced",
  );
  msg.status = "sent";
  msg.id = "msg2";
  msg.dateAdded = new Date(Date.now() + 1000).toISOString();
  assert.equal((await reconcileMetaLead(id, true, reader)).imported, 0);
  assert.deepEqual(
    (await profile()).last_contacted_at,
    updated.last_contacted_at,
  );
  const phoneReader = (identity: Identity) => readMetaHistory(identity, async path => {
    if (path.startsWith("/contacts/search")) return { contact: { id:remote,locationId,email:identity.email,phone:identity.phone } };
    if (path.startsWith("/conversations/search")) return {conversations:[{id:"thread",contactId:remote,locationId}]};
    const phoneEvent = {...msg, altId:undefined, to:identity.phone, meta:undefined};
    return {messages:{nextPage:false,messages:[
      {...phoneEvent,id:"sms1",messageType:"TYPE_CAMPAIGN_SMS",status:"delivered"},
      {...phoneEvent,id:"call1",messageType:"TYPE_CALL",meta:{call:{status:"no-answer"}}},
      {...phoneEvent,id:"call2",messageType:"TYPE_CALL",status:"completed"},
      {...phoneEvent,id:"skipphone",messageType:"TYPE_SMS",to:"5555555555"},
      {...phoneEvent,id:"inbound",messageType:"TYPE_CALL",direction:"inbound"},
      {...phoneEvent,id:"unknown",messageType:99},
      {...phoneEvent,id:"missing",messageType:"TYPE_SMS",to:undefined},
    ]}};
  });
  assert.equal((await phoneReader({email:r.submitted_email,phone:"3055550142",ghlId:remote,since:r.source_received_at})).unresolvedRecipients,3);
  const phonePlan = await reconcileMetaLead(id,false,phoneReader);
  assert.equal(phonePlan.matchedCalls,2);
  assert.equal(phonePlan.matchedSms,1);
  assert.equal(phonePlan.historyIssue,"recipient_review");
  assert.equal(phonePlan.highLevelLink,"existing");
  assert.equal((await reconcileMetaLead(id,true,phoneReader)).imported,3);
  assert.equal((await reconcileMetaLead(id,true,phoneReader)).imported,0);
  const phoneEvents = (await pool.query("SELECT channel,status,metadata->>'disposition' AS disposition FROM communication_events WHERE contact_id=$1 AND provider='ghl' AND channel IN ('call','sms') ORDER BY ghl_message_id",[cid])).rows;
  assert.deepEqual(phoneEvents,[
    {channel:"call",status:"failed",disposition:"no-answer"},
    {channel:"call",status:"sent",disposition:"completed"},
    {channel:"sms",status:"delivered",disposition:"delivered"},
  ]);
  const touched = (await profile()).last_contacted_at;
  const {rows:[call]}=await pool.query(`SELECT r.id,a.version,o.state FROM crm_communication_receipts r
    JOIN crm_communication_accounts a ON a.source=r.source AND a.account_id=r.account_id
    JOIN crm_communication_outbox o ON o.receipt_id=r.id
    WHERE r.source='call' AND r.account_id=$1 AND r.provider_message_id='call2'`,[locationId]);
  assert.equal(call.state,"applied");
  await pool.query("INSERT INTO crm_communication_upkeep_policy(source,account_id,enabled,field) VALUES('call',$1,true,'last_contacted_at')",[locationId]);
  const {applyCommunicationUpkeep}=await import("../server/services/communications/upkeep");
  const outcome=await applyCommunicationUpkeep(pool,{commandId:crypto.randomUUID(),receiptId:call.id,expectedSourceVersion:call.version,dryRun:false});
  assert.equal(outcome.status,"review");
  assert.ok("reason" in outcome && outcome.reason==="CALL_ATTEMPT_ONLY");
  assert.deepEqual((await profile()).last_contacted_at,touched);
  assert.equal((await task()).status, original.status);
  msg.altId = "conflict";
  await pool.query(
    "INSERT INTO communication_events(contact_id,direction,channel,provider,external_message_id) SELECT id,'outbound','email','ghl','conflict' FROM contacts WHERE id<>$1 LIMIT 1",
    [cid],
  );
  const conflict = await reconcileMetaLead(id, true, reader);
  assert.equal(conflict.historyIssue, "message_identity_conflict");
  assert.equal(conflict.imported, 0);
  assert.deepEqual(
    (await profile()).last_contacted_at,
    touched,
  );
  await pool.query(
    "UPDATE contacts SET monthly_volume='Verified' ,assigned_to='other@example.invalid' WHERE id=$1",
    [cid],
  );
  await reconcileMetaLead(id, true, reader);
  assert.equal((await profile()).assigned_to, "other@example.invalid");
  assert.equal((await profile()).monthly_volume, "Verified");
  await pool.query(
    "UPDATE inbound_requests SET caller_scope='public:unknown' WHERE id=$1",
    [id],
  );
  assert.ok((await reconcileMetaLead(id, true, reader)).skip);
  await pool.query(
    "UPDATE inbound_requests SET caller_scope='provider:liberty-meta' WHERE id=$1",
    [id],
  );
}

// Exercise the real scheduler entry point, provider adapter and PostgreSQL
// triggers together. Replace only HTTP, and reject all non-read requests.
export async function exerciseScheduledHistory(id: string) {
  const { tickMetaHistory } = await import("../server/services/meta-lead-reconciliation");
  const { rows: [contact] } = await pool.query(
    "SELECT c.* FROM contacts c JOIN inbound_requests r ON c.id=r.contact_id WHERE r.id=$1", [id]);
  const original = globalThis.fetch;
  const keys = ["GHL_PRIVATE_INTEGRATION_TOKEN","GHL_LOCATION_ID","META_LEAD_HISTORY_ENABLED","META_LEAD_LINKING_ENABLED"];
  const prior = keys.map(key => process.env[key]);
  const calls: string[] = [];
  const remote = "scheduledContact";
  try {
    Object.assign(process.env,{GHL_PRIVATE_INTEGRATION_TOKEN:"fixture", GHL_LOCATION_ID:locationId,
      META_LEAD_HISTORY_ENABLED:"false", META_LEAD_LINKING_ENABLED:"false"});
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      calls.push((init?.method ?? "GET")+" "+url.pathname);
      assert.equal(url.origin,"https://services.leadconnectorhq.com");
      assert.equal(init?.method,"GET");
      if (url.pathname === "/contacts/search/duplicate") {
        if (url.searchParams.get("email") !== contact.email) return Response.json({});
        return Response.json({contact:{id:remote,locationId,email:contact.email,phone:contact.phone}});
      }
      if (url.pathname === "/conversations/search")
        return Response.json({conversations:[{id:"scheduledThread",contactId:remote,locationId}]});
      assert.equal(url.pathname,"/conversations/scheduledThread/messages");
      return Response.json({messages:{nextPage:false,messages:[{id:"scheduledEmail",contactId:remote,
        locationId,conversationId:"scheduledThread",messageType:"TYPE_EMAIL",status:"opened",
        direction:"outbound",dateAdded:new Date().toISOString(),meta:{email:{to:[contact.email]}}}]}});
    };
    assert.equal(tickMetaHistory(),undefined);
    assert.equal(calls.length,0);
    process.env.META_LEAD_HISTORY_ENABLED="true";
    const tick=tickMetaHistory();
    assert.ok(tick);
    assert.equal(tickMetaHistory(),undefined);
    await tick;
    assert.ok(calls.length>=3 && calls.every(call=>call.startsWith("GET ")));
    const { rows } = await pool.query(`SELECT e.status,o.state,c.ghl_contact_id,t.authority_state,
        c.last_contacted_at=e.created_at AS touched
      FROM communication_events e JOIN contacts c ON c.id=e.contact_id
      JOIN crm_communication_identity_links l ON l.canonical_event_id=e.id
      JOIN crm_communication_receipts r ON r.id=l.observation_id
      JOIN crm_communication_outbox o ON o.receipt_id=r.id
      JOIN inbound_request_work_links w ON w.request_id=$2 JOIN tasks t ON t.id=w.task_id
      WHERE e.contact_id=$1 AND e.ghl_message_id='scheduledEmail' AND r.source='ghl'
        AND r.account_id=$3 AND o.applied_at IS NOT NULL`,[contact.id,id,locationId]);
    assert.deepEqual(rows,[{status:"opened",state:"applied",ghl_contact_id:null,authority_state:"open",touched:true}]);
    const outbox = "SELECT o.* FROM crm_communication_outbox o JOIN crm_communication_receipts r ON r.id=o.receipt_id WHERE r.provider_message_id='scheduledEmail'";
    const job=(await pool.query(outbox)).rows[0];
    await pool.query("UPDATE crm_communication_outbox SET state='pending',applied_at=NULL WHERE receipt_id=$1",[job.receipt_id]);
    assert.equal((await reconcileMetaLead(id,true,(await import("../server/services/meta-lead-history")).fetchMetaHistory)).imported,0);
    assert.equal((await pool.query("SELECT id FROM communication_events WHERE ghl_message_id='scheduledEmail'")).rowCount,1);
    assert.equal((await pool.query(outbox)).rows[0].state,"applied");
    console.log("PASS automatic HighLevel history, projection, contact timeline, review state and replay");
  } finally {
    globalThis.fetch=original;
    keys.forEach((key,i)=>{if(prior[i]===undefined)delete process.env[key];else process.env[key]=prior[i]});
  }
}
