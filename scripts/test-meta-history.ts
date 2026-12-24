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
    updated.last_contacted_at,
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
