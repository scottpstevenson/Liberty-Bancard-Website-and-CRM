import type { Express } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { requireRole } from "../replit_integrations/auth";
import { serverError } from "../utils/server-error";

const sources = ["sequence", "campaign"] as const;
const filterSchema = z.object({
  search: z.string().trim().max(160).default(""),
  status: z.enum(["all", "replied", "bounced", "failed"]).default("all"),
  before: z.string().max(250).optional(),
}).strict();
const cursorSchema = z.object({
  time: z.string().datetime({ offset: true }),
  source: z.enum(sources),
  id: z.number().int().positive().max(2147483647),
});
type Cursor = z.infer<typeof cursorSchema>;
const PAGE_SIZE = 40;

type SentEmailRow = {
  id: number;
  source: typeof sources[number];
  contactId: number | null;
  recipient: string | null;
  sender: string | null;
  subject: string | null;
  status: string;
  sortTime: string;
  sentAt: Date | null;
  deliveredAt: Date | null;
  openedAt: Date | null;
  bouncedAt: Date | null;
  repliedAt: Date | null;
  groupName: string | null;
  step: number | null;
};

function decodeCursor(value: string): Cursor {
  return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
}

export function registerSentEmailRoutes(app: Express) {
  app.get("/api/inbox/sent-email", requireRole("admin", "manager"), async (req, res) => {
    const parsed = filterSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ message: "Invalid sent email filters." });
    const { search, status, before } = parsed.data;
    const actor = req.user as { role: "admin" | "manager"; id?: string; email?: string };
    const allowedOwner = actor.role === "admin" ? sql`` : sql`AND (
      receipt.owner = ${actor.id || null} OR receipt.owner = ${actor.email || null}
    )`;
    let cursor: Cursor | undefined;
    try {
      cursor = before ? decodeCursor(before) : undefined;
    } catch {
      return res.status(400).json({ message: "Invalid sent email page." });
    }
    const term = search.toLowerCase();
    const searchClause = term ? sql`AND (
      strpos(lower(coalesce(receipt.recipient, '')), ${term}) > 0
      OR strpos(lower(coalesce(receipt.sender, '')), ${term}) > 0
      OR strpos(lower(coalesce(receipt.subject, '')), ${term}) > 0
    )` : sql``;
    const statusClause = {
      all: sql``, replied: sql`AND receipt."repliedAt" IS NOT NULL`,
      bounced: sql`AND (receipt.status = 'bounced' OR receipt."bouncedAt" IS NOT NULL)`,
      failed: sql`AND receipt.status = 'failed'`,
    }[status];
    const beforeClause = cursor ? sql`AND (receipt.sort_time, receipt.source, receipt.id)
      < (${cursor.time}::timestamptz, ${cursor.source}, ${cursor.id})` : sql``;

    try {
      const result = await db.execute<SentEmailRow>(sql`
        SELECT receipt.id, receipt.source, receipt."contactId", receipt.recipient, receipt.sender,
          receipt.subject, receipt.status, receipt."sentAt", receipt."deliveredAt", receipt."openedAt",
          receipt."bouncedAt", receipt."repliedAt", receipt."groupName", receipt.step,
          to_char(receipt.sort_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "sortTime"
        FROM (
          SELECT l.id, 'sequence'::text AS source, l.contact_id AS "contactId",
            l.to_address AS recipient, l.from_address AS sender, l.subject, l.status,
            coalesce(l.sent_at, l.failed_at, l.created_at) AS sort_time,
            l.sent_at AS "sentAt", l.delivered_at AS "deliveredAt",
            NULL::timestamptz AS "openedAt", CASE WHEN l.status = 'bounced' THEN l.failed_at END AS "bouncedAt",
            (SELECT max(e.created_at) AT TIME ZONE 'UTC' FROM communication_events e
              WHERE e.contact_id = l.contact_id AND e.direction = 'inbound' AND e.channel = 'email'
                AND e.automation_stop_reason = 'sfp_sales_reply'
                AND e.metadata->'sfp'->>'sendId' = l.id::text) AS "repliedAt",
            CASE WHEN l.idempotency_key LIKE 'sales-inbox:%' THEN 'Sales Inbox' ELSE s.name END AS "groupName",
            l.step_order AS step, s.created_by AS owner
          FROM outbound_send_log l
          LEFT JOIN follow_up_sequences s ON s.id = l.sequence_id
          WHERE l.channel IN ('email_gmail', 'email_ghl', 'email_smtp')
            AND (l.sent_at IS NOT NULL OR l.status IN ('sent', 'delivered', 'bounced', 'failed', 'complained')
              OR (l.idempotency_key LIKE 'sales-inbox:%' AND l.status = 'dispatching'))

          UNION ALL

          SELECT m.id, 'campaign'::text, m.contact_id, m.to_email, NULL::text,
            coalesce(m.personalized_subject, m.subject), coalesce(m.status, 'unknown'),
            coalesce(m.sent_at, m.created_at) AT TIME ZONE 'UTC', m.sent_at AT TIME ZONE 'UTC',
            NULL::timestamptz, m.opened_at AT TIME ZONE 'UTC', m.bounced_at AT TIME ZONE 'UTC',
            m.replied_at AT TIME ZONE 'UTC', c.name, NULL::integer, c.created_by
          FROM outbound_messages m
          LEFT JOIN campaigns c ON c.id = m.campaign_id
          WHERE m.channel = 'email' AND m.to_email IS NOT NULL
            AND (m.sent_at IS NOT NULL OR m.status IN ('sent', 'delivered', 'opened', 'clicked', 'replied', 'bounced', 'failed', 'complained'))
            AND coalesce(m.sent_at, m.created_at) IS NOT NULL
        ) receipt
        WHERE TRUE ${allowedOwner} ${searchClause} ${statusClause} ${beforeClause}
        ORDER BY receipt.sort_time DESC, receipt.source DESC, receipt.id DESC
        LIMIT ${PAGE_SIZE + 1}
      `);
      const rows = result.rows.slice(0, PAGE_SIZE);
      const last = rows.at(-1);
      const nextPage = result.rows.length > PAGE_SIZE && last
        ? Buffer.from(JSON.stringify({ time: last.sortTime, source: last.source, id: last.id })).toString("base64url")
        : null;
      res.setHeader("Cache-Control", "private, no-store");
      res.json({ items: rows.map(({ sortTime, ...row }) => row), nextPage });
    } catch (error) {
      serverError(res, error);
    }
  });
}
