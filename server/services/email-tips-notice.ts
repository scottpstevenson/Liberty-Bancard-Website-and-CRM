import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { EMAIL_TIPS_NOTICE, META_EMAIL_TIPS_NOTICE } from "@shared/email-tips-notice";
import { auditChange } from "./audit-change";

export const EMAIL_TIPS_ACTION = "email_tips_notice_shown";

/** The line this request's form showed, or null. A website form names it; a Meta form counts only when it is on our own list. */
export function emailTipsNoticeFor(body: { emailNoticeId?: unknown; landingPage?: unknown } | null | undefined, fromMeta: boolean): { id: string; text: string } | null {
  if (!fromMeta) return body?.emailNoticeId === EMAIL_TIPS_NOTICE.id ? EMAIL_TIPS_NOTICE : null;
  const form = /^meta:instant-form\/(\d{6,24})$/.exec(String(body?.landingPage ?? ""))?.[1];
  const listed = (process.env.LIBERTY_META_TIPS_FORMS ?? "").split(",").map(id => id.trim());
  return form && listed.includes(form) ? META_EMAIL_TIPS_NOTICE : null;
}

/** The address the line was shown for, as a fingerprint. The tips are for that address only. */
export const tipsAddressHash = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** Keeps the words shown and the address they were for, once per request. A failure means no tips for this person; it never loses the lead. */
export async function recordEmailTipsNotice(input: { contactId: number; requestId: string; body: any; fromMeta?: boolean }): Promise<void> {
  const notice = emailTipsNoticeFor(input.body, input.fromMeta === true);
  const email = typeof input.body?.email === "string" ? input.body.email.trim() : "";
  if (!notice || !email) return;
  try {
    await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`email_tips:${input.requestId}`},0))`);
      const seen = await tx.execute(sql`SELECT 1 FROM audit_logs WHERE entity_type='contact' AND entity_id=${input.contactId} AND action=${EMAIL_TIPS_ACTION} AND details->>'requestId'=${input.requestId} LIMIT 1`);
      if (seen.rows.length) return;
      await auditChange({ actorType: "system", action: EMAIL_TIPS_ACTION, entityType: "contact", entityId: input.contactId,
        details: { requestId: input.requestId, noticeId: notice.id, noticeWording: notice.text, addressHash: tipsAddressHash(email) } }, tx);
    });
  } catch (error) { console.warn("[Email tips] Notice not recorded:", (error as Error)?.message); }
}
