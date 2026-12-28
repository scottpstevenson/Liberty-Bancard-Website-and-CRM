/** Exercise the real monitor and mailbox stores, with no real Gmail transport. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { SCOTT_GMAIL_ADDRESS as account } from "@shared/scott-gmail";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";

const isolation = await assertDisposableTestInfrastructure({
  operation: "Gmail reply monitor", requireRedis: true, reserveRedisNamespace: true,
});
applyCertificationProviderDenyBoundary({ fatal: true });
const { pool } = await import("../../server/db");
const one = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
try {
  const { storage } = await import("../../server/storage");
  const { runGmailReplyMonitorTick } = await import("../../server/services/communications/gmail-reply-monitor");
  const { mailboxFingerprint, pollMailboxOnce, applyReaderMetadata } = await import("../../server/services/gmail-mailbox-reader");
  const { recoverGmailMetadata } = await import("../../server/services/communications/gmail-metadata-recovery");
  const owner = await one(`INSERT INTO users(id,email,role,auth_provider,email_verified)
    VALUES($1,$2,'admin','local',now()) RETURNING id, auth_epoch AS "authEpoch", account_version AS "accountVersion"`,
    [randomUUID(), account]);
  const state = () => one(`SELECT s.*,r.page_token,r.scanned,r.version,r.anchor_history_id
    FROM gmail_mailbox_reader_state s LEFT JOIN crm_gmail_metadata_recovery r USING (account_email)
    WHERE s.account_email=$1`, [account]);
  const evidence = async () => (await pool.query("SELECT provider_message_id FROM website_inbound_evidence WHERE account_email=$1 ORDER BY 1", [account])).rows.map(r => r.provider_message_id);
  let clients = 0, profile = account as string, anchor = "200";
  let fail = "", stale = false;
  const pages: string[] = [], cursors: string[] = [];
  const error = (code: number) => Object.assign(Error("fixture only, never log this raw provider error"), { code });
  const gmail = { users: {
    getProfile: async () => ({ data: { historyId: anchor, emailAddress: profile } }),
    messages: {
      list: async (args: any) => {
        assert.equal(args.maxResults, 100);
        assert.equal(args.includeSpamTrash, true);
        pages.push(args.pageToken ?? "start");
        if (args.pageToken && fail === "bad-page") throw error(400);
        if (args.pageToken && fail === "loop") return { data: { nextPageToken: args.pageToken } };
        return { data: args.pageToken
          ? { messages: [{ id: "second" }, { id: "vanished" }] }
          : { messages: [{ id: "first" }, { id: "draft" }, { id: "first" }], nextPageToken: "next" } };
      },
      get: async (args: any) => {
        assert.equal(args.format, "metadata");
        if (args.id === "vanished" || args.id === "deleted") throw error(404);
        if (fail === "metadata") throw error(400);
        if (fail === "close") await one("UPDATE gmail_mailbox_reader_state SET state='closed', lease_token=NULL,lease_expires_at=NULL WHERE account_email=$1", [account]);
        if (stale) await one("UPDATE gmail_mailbox_reader_state SET lease_token='other',lease_expires_at=now()+interval '1 minute' WHERE account_email=$1", [account]);
        return { data: { id: fail === "wrong-id" ? "substitute" : args.id, threadId: "thread",
          labelIds: args.id === "draft" ? ["DRAFT"] : ["INBOX"], internalDate: String(Date.now()),
          payload: { headers: [{ name: "From", value: "synthetic@example.test" }] } } };
      },
    },
    history: { list: async (args: any) => {
      cursors.push(args.startHistoryId);
      if (args.startHistoryId === "100") throw error(404);
      if (fail === "history") throw error(503);
      if (fail === "stale-history") return { data: { historyId: "100" } };
      if (fail === "many") {
        const n = Number(args.pageToken ?? 1);
        return { data: { history: [{ id: String(400 + n) }], historyId: "900", nextPageToken: String(n + 1) } };
      }
      return { data: { history: [{ id: "500", messagesAdded: [
        { message: { id: "new" } }, { message: { id: "deleted" } }, { message: { id: "first" } },
      ] }], historyId: "510" } };
    } },
  } };
  const deps = { getClient: async () => { clients++; return { ok: true as const, account, gmail: gmail as any }; }, now: () => new Date() };
  const tick = () => runGmailReplyMonitorTick(deps);
  const websitePoll = () => pollMailboxOnce({ ...deps, coalesceRecent: true });
  await storage.setSystemSetting("gmail_oauth_email", "different@example.test");
  assert.equal((await tick()).status, "closed");
  await one("INSERT INTO gmail_mailbox_reader_state(account_email,state,history_cursor) VALUES('different@example.test','active','70')");
  const unrelated = await pollMailboxOnce({coalesceRecent: true, getClient: async () => ({
    ok: true, account: "different@example.test", gmail: {users:{history:{list:async()=>({data:{historyId:"71"}})}}},
  })});
  assert.equal(unrelated.status, "polled");
  await storage.setSystemSetting("gmail_oauth_email", account);
  assert.equal((await tick()).status, "closed");
  await one("INSERT INTO gmail_mailbox_reader_state(account_email,state,account_fingerprint) VALUES($1,'closed',$2)", [account, mailboxFingerprint(account)]);
  assert.equal((await tick()).status, "closed");
  await one("UPDATE gmail_mailbox_reader_state SET state='revoked' WHERE account_email=$1", [account]);
  assert.equal((await tick()).status, "closed");
  await one("UPDATE gmail_mailbox_reader_state SET state='active' WHERE account_email=$1", [account]);
  assert.equal((await tick()).code, "READER_CURSOR_MISSING");
  await one("UPDATE gmail_mailbox_reader_state SET last_success_at=now() WHERE account_email=$1", [account]);
  assert.equal((await websitePoll()).code, "READER_CURSOR_MISSING");
  await one("UPDATE gmail_mailbox_reader_state SET history_cursor='100',account_fingerprint='wrong' WHERE account_email=$1", [account]);
  assert.equal((await tick()).code, "MAILBOX_ACCOUNT_CHANGED");
  await one("UPDATE gmail_mailbox_reader_state SET account_fingerprint=$2 WHERE account_email=$1", [account, mailboxFingerprint(account)]);
  await one("UPDATE users SET role='manager' WHERE id=$1", [owner.id]);
  assert.equal((await tick()).status, "closed");
  assert.equal((await websitePoll()).code, "READER_OR_OWNER_UNAVAILABLE");
  await one("UPDATE users SET role='admin' WHERE id=$1", [owner.id]);
  assert.equal(clients, 0);
  profile = "foreign@example.test";
  assert.equal((await tick()).code, "MAILBOX_PROFILE_MISMATCH");
  assert.equal((await websitePoll()).code, "MAILBOX_PROFILE_MISMATCH");
  assert.deepEqual(cursors, []);
  profile = account;
  assert.equal((await tick()).code, "HISTORY_CURSOR_EXPIRED");
  assert.equal((await state()).history_cursor, "100");
  await one("INSERT INTO crm_gmail_metadata_recovery(account_email,state,anchor_history_id,page_token,scanned) VALUES($1,'scanning','10','obsolete',30)", [account]);
  assert.equal((await tick()).status, "scanning");
  assert.deepEqual(pages, ["start"]);
  assert.deepEqual(await evidence(), ["first"]);
  const beforeOwnerChange = clients;
  await one("UPDATE crm_communication_accounts SET owner_user_id='different-fixture' WHERE source='gmail' AND account_id=$1", [account]);
  assert.equal((await tick()).code, "COMMUNICATION_CONTEXT_UNAVAILABLE");
  assert.equal(clients, beforeOwnerChange);
  await one("UPDATE crm_communication_accounts SET owner_user_id=NULL WHERE source='gmail' AND account_id=$1", [account]);
  const initial = await state();
  assert.equal(initial.scanned, 2);
  assert.equal(initial.phase7_history_complete, false);
  await assert.rejects(() => recoverGmailMetadata(owner, { accountId: account, expectedVersion: 0 }, deps), /RECOVERY_VERSION_CONFLICT/);
  profile = "foreign@example.test";
  assert.equal((await tick()).code, "MAILBOX_PROFILE_MISMATCH");
  assert.deepEqual(pages, ["start"]);
  profile = account;
  fail = "metadata";
  assert.equal((await tick()).code, "GMAIL_MONITOR_READ_FAILED");
  assert.equal((await state()).page_token, "next");
  fail = "wrong-id";
  assert.equal((await tick()).code, "GMAIL_MESSAGE_ID_MISMATCH");
  assert.deepEqual(await evidence(), ["first"]);
  fail = "bad-page";
  assert.equal((await tick()).code, "METADATA_PAGE_TOKEN_EXPIRED_SCAN_RESTARTED");
  assert.equal((await state()).page_token, null);
  assert.equal((await state()).scanned, 0);
  anchor = "300";
  fail = "";
  assert.equal((await tick()).status, "scanning");
  assert.equal((await state()).anchor_history_id, "300");
  fail = "loop";
  assert.equal((await tick()).code, "METADATA_PAGE_TOKEN_EXPIRED_SCAN_RESTARTED");
  fail = "";
  anchor = "400";
  assert.equal((await tick()).status, "scanning");
  stale = true;
  assert.equal((await tick()).code, "READER_LEASE_LOST");
  assert.equal((await state()).lease_token, "other");
  assert.deepEqual(await evidence(), ["first"]);
  assert.equal((await tick()).status, "leased_elsewhere");
  await one("UPDATE gmail_mailbox_reader_state SET lease_expires_at=now()-interval '1 second' WHERE account_email=$1", [account]);
  stale = false;
  anchor = "999";
  assert.equal((await tick()).status, "catchup");
  assert.equal((await state()).history_cursor, "400");
  assert.equal((await state()).phase7_history_complete, false);
  fail = "history";
  assert.equal((await tick()).status, "error");
  assert.equal((await state()).history_cursor, "400");
  fail = "stale-history";
  assert.equal((await tick()).code, "INVALID_HISTORY_PAGE");
  assert.equal((await websitePoll()).code, "INVALID_HISTORY_PAGE");
  assert.equal((await state()).history_cursor, "400");
  fail = "many";
  assert.equal((await tick()).hasMore, true);
  assert.deepEqual(cursors.slice(-5), Array(5).fill("400"));
  assert.equal((await state()).history_cursor, "405");
  assert.equal((await state()).phase7_history_complete, false);
  fail = "";
  assert.equal((await tick()).status, "polled");
  assert.equal(cursors.at(-1), "405");
  assert.equal((await state()).history_cursor, "510");
  assert.equal((await state()).phase7_history_complete, true);
  assert.equal((await state()).last_error, null);
  assert.deepEqual(await evidence(), ["first", "new", "second"]);
  const before = clients;
  assert.equal((await websitePoll()).status, "recently_polled");
  assert.equal((await tick()).status, "recently_polled");
  assert.equal(clients, before);
  await one("UPDATE gmail_mailbox_reader_state SET last_success_at=now()-interval '1 minute' WHERE account_email=$1", [account]);
  let release!: () => void, listed!: () => void;
  const started = new Promise<void>(resolve => { listed = resolve; });
  const hold = new Promise<void>(resolve => { release = resolve; });
  const racing = pollMailboxOnce({ ...deps, coalesceRecent: true, getClient: async () => ({
    ok: true, account, gmail: { users: { ...gmail.users, history: { list: async () => {
      listed();
      await hold;
      return { data: { historyId: "510" } };
    } } } },
  }) });
  await Promise.race([started, racing.then(() => { throw Error("website poll returned before history request"); })]);
  try { assert.equal((await tick()).status, "leased_elsewhere"); } finally { release(); }
  assert.equal((await racing).status, "polled");
  assert.equal((await state()).phase7_history_complete, true);
  console.log("PASS website caller and monitor share owner, profile, page validation, recent success and live lease");
  const health = await one("SELECT last_error,excluded,cursor FROM crm_communication_accounts WHERE source='gmail' AND account_id=$1", [account]);
  assert.deepEqual(health, { last_error: null, excluded: 2, cursor: "510" });
  await one("UPDATE gmail_mailbox_reader_state SET state='needs_resync',last_error='HISTORY_CURSOR_EXPIRED' WHERE account_email=$1", [account]);
  fail = "close";
  assert.equal((await tick()).code, "READER_LEASE_LOST");
  assert.equal((await state()).state, "closed");
  assert.equal((await tick()).status, "closed");
  assert.equal((await one("SELECT count(*)::int n FROM website_email_send_receipts")).n, 0);
  const { applyMailboxMessage, headersFrom } = await import("../../server/services/gmail-mailbox-reader");
  const person = async (email: string) => one("INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES('Synthetic','Monitor',$1,'','production') RETURNING id", [email]);
  const address = "sender@example.test";
  const recipient = await person(address);
  const reference = "<lbw.0123456789abcdef0123456789abcdef@example.test>";
  const receipt = await one(`INSERT INTO website_email_send_receipts(idempotency_key,contact_id,rfc_message_id,provider_account,
    from_address,purpose,recipient_token_hash,outcome) VALUES($1,$2,$3,$4,$4,'human_response',$5,'accepted') RETURNING id`,
    [randomUUID(),recipient.id,reference,account,"a".repeat(64)]);
  const reply = (id: string, from = address) => ({
    providerMessageId: id, threadId: "synthetic-thread", labelIds: ["INBOX"], receivedAt: new Date(),
    headers: headersFrom([{name: "From", value: from}, {name: "In-Reply-To", value: reference}], ["INBOX"]),
  });
  assert.equal(await applyMailboxMessage("another@example.test", reply("other-account")), "unapplied");
  assert.equal(await applyMailboxMessage(account, reply("different-person", "unrelated@example.test")), "unapplied");
  assert.equal(await applyMailboxMessage(account, reply("direct")), "applied");
  assert.equal(await applyMailboxMessage(account, reply("direct")), "duplicate");
  for (const folder of ["SPAM", "TRASH"]) {
    const id = "suspect-" + folder;
    assert.equal(await applyReaderMetadata(account, { data: { id, labelIds: [folder], internalDate: String(Date.now()),
      payload: { headers: [{name: "From", value: address}, {name: "In-Reply-To", value: reference}] } } }, id, new Date()), "unapplied");
    assert.deepEqual(await one("SELECT reason,contact_id FROM website_inbound_evidence WHERE provider_message_id=$1", [id]),
      {reason: "REPLY_UNTRUSTED_FOLDER", contact_id: null});
    assert.equal((await one("SELECT count(*)::int n FROM cro07_mailbox_receipts WHERE provider_message_id=$1", [id])).n, 0);
  }
  await person(address);
  assert.equal(await applyMailboxMessage(account, reply("shared")), "unapplied");
  assert.deepEqual(await one("SELECT state,reason,contact_id,send_receipt_id FROM website_inbound_evidence WHERE provider_message_id='shared'"),
    { state: "unapplied", reason: "REPLY_IDENTITY_CONFLICT", contact_id: null, send_receipt_id: null });
  assert.deepEqual(await one("SELECT contact_id,send_receipt_id FROM website_inbound_evidence WHERE provider_message_id='direct'"),
    {contact_id: recipient.id, send_receipt_id: receipt.id});
  assert.deepEqual((await pool.query("SELECT external_message_id FROM communication_events WHERE provider='gmail'")).rows,
    [{external_message_id:"direct"}]);
  // The fixture uses a closed configuration and an inactive revision. No
  // campaign or enrollment is started to exercise the existing reply stop.
  const activeAddress = "active@example.test";
  const active = await person(activeAddress);
  const config = await one(`INSERT INTO website_lifecycle_config_revisions(revision,sender_account,config_hash,created_by)
    VALUES(1,$1,$2,$3) RETURNING id`, [account, "b".repeat(64), owner.id]);
  const revision = await one(`INSERT INTO website_warm_revisions(program,communication_purpose,snapshot,snapshot_hash,created_by)
    VALUES('requested_followup','human_response','{}',$1,$2) RETURNING id`, ["c".repeat(64), owner.id]);
  const intent = await one(`INSERT INTO website_lifecycle_intents(occurrence_key,program,source_category,source_type,contact_id,manifest_version,manifest_hash)
    VALUES($1,'requested_followup','website_form','estimate_form',$2,'fixture',$3) RETURNING id`, [randomUUID(),active.id,"d".repeat(64)]);
  const admission = await one(`INSERT INTO website_lifecycle_admissions(intent_id,contact_id,program,request_id,warm_revision_id,warm_revision_hash,
    config_revision_id,email_token_hash,email_generation,consent_basis,created_at)
    VALUES($1,$2,'requested_followup',$3,$4,$5,$6,$7,1,'fixture',now()-interval '1 hour') RETURNING id`,
    [intent.id, active.id, randomUUID(), revision.id, "c".repeat(64), config.id, "e".repeat(64)]);
  const unreferenced = (id: string) => ({ ...reply(id), headers: headersFrom([{name: "From", value: activeAddress}], ["INBOX"]) });
  assert.equal(await applyMailboxMessage(account, {...unreferenced("before-admission"), receivedAt: new Date(Date.now()-86400_000)}), "unapplied");
  assert.equal(await applyMailboxMessage("another@example.test", unreferenced("another-reader")), "unapplied");
  assert.equal((await one("SELECT state FROM website_lifecycle_admissions WHERE id=$1", [admission.id])).state, "active");
  await person(activeAddress);
  assert.equal(await applyMailboxMessage(account, unreferenced("ambiguous-admission")), "unapplied");
  assert.equal((await one("SELECT revoked_reason FROM website_lifecycle_admissions WHERE id=$1", [admission.id])).revoked_reason, "REPLY_IDENTITY_CONFLICT");
  assert.equal((await one("SELECT count(*)::int n FROM communication_events WHERE contact_id=$1", [active.id])).n, 0);
  assert.equal(getBlockedCertificationNetworkAttemptCount(), 0);
  console.log("PASS pre-admission mail and foreign reader isolation, active shared-address stop without private event");
  console.log("PASS mailbox-scoped replies, shared address and conflicting sender isolation, exact replay once");
  console.log("PASS monitor identity, closed/revoked readers, expired history, stale page, page restart, lease loss, metadata IDs, drafts, bounded catch-up, missing records and no transport");
} finally {
  await pool.end();
  await isolation.releaseRedisReservation();
}
