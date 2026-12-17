// Read bounded MIME parts from a single already-received DSN. No polling, cursor changes or SMTP.
// Dry run by default. Apply requires the exact original Message-ID and a unique staff receipt.
import { pool } from "../server/db";
import { createSalesImapClient, salesImapConfig, SALES_MESSAGE_HEADERS, readPart } from "../server/services/sfp-sales-imap-reader";
import { finalDsnFailures, imapMessageMetadata } from "../server/services/sfp-imap-message";
import { classifyMailboxMessage } from "../server/services/website-email-contracts";
import { recordSeedBounce } from "../server/services/sfp-seed-authority";

async function main() {
  const [uidArg, expected, mode, ...extra] = process.argv.slice(2);
  if (!/^[1-9]\d{0,9}$/.test(uidArg ?? "") || !/^<[^<>\s]+@[^<>\s]+>$/.test(expected ?? "") ||
      (mode !== undefined && mode !== "--apply") || extra.length) {
    throw new Error("Expected INBOX UID, quoted original <Message-ID> and optional --apply");
  }
  const config = salesImapConfig();
  if (!config) throw new Error("Missing Sales IMAP configuration");
  const client = createSalesImapClient(config);
  await client.connect();
  try {
    await client.mailboxOpen("INBOX", { readOnly: true });
    const msg = await client.fetchOne(uidArg, { bodyStructure: true, internalDate: true, headers: SALES_MESSAGE_HEADERS }, { uid: true });
    if (!msg || !msg.headers || !(msg.internalDate instanceof Date) ||
        classifyMailboxMessage(imapMessageMetadata(msg.headers)).kind !== "bounce") throw new Error("Expected a bounce");
    const parts = msg.bodyStructure?.childNodes ?? [];
    const report = parts.find(p => p.type === "message/delivery-status");
    const original = parts.find(p => p.type === "message/rfc822");
    if (!report || !original) throw new Error("Missing delivery report or original");
    const failures = finalDsnFailures(await readPart(client, msg.uid, report.part), await readPart(client, msg.uid, original.part));
    if (failures.length !== 1 || failures[0].messageId !== expected || failures[0].sender !== config.account) {
      throw new Error("Expected one matching final failure");
    }
    const failure = failures[0];
    console.log(failure.rejection ?? failure.status, mode === "--apply"
      ? await recordSeedBounce({ ...failure, receivedAt: msg.internalDate }) : "dry run, no writes");
  } finally {
    await client.logout();
  }
}
main().catch(() => { console.error("Staff bounce reconciliation failed. Check arguments, access and DSN match."); process.exitCode = 1; })
  .finally(() => pool.end());
