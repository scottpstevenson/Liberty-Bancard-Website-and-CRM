import { traceDelivery, type TraceTarget } from "../services/mailforge-diagnostics";
import type { Express, Request } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { requireRole } from "../replit_integrations/auth";
import { serverError } from "../utils/server-error";
import type { SentEmailContent, SmtpAcceptanceReceipt } from "../services/outbound-send-log";
import { decodeEngagementDestination, recordEmailEngagement } from "../services/email-engagement";

const sources = ["sequence", "campaign", "seed"] as const;
const receiptIdSchema = z.coerce.number().int().positive().max(2147483647);
const filterSchema = z.object({
  search: z.string().trim().max(160).default(""),
  status: z.enum(["all", "opened", "clicked", "replied", "bounced", "failed"]).default("all"),
  receipt: receiptIdSchema.optional(),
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
  sentAt: string | null;
  deliveredAt: Date | null;
  openedAt: Date | null;
  clickedAt: Date | null;
  bouncedAt: string | null;
  repliedAt: Date | null;
  salesMessageId: string | null;
  groupName: string | null;
  step: number | null;
};

function decodeCursor(value: string): Cursor {
  return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
}

function isEngagementRequest(req: Request) {
  const purpose = req.get("Sec-Purpose") ?? req.get("Purpose") ?? "";
  return req.method === "GET" && !/prefetch|prerender/i.test(purpose);
}

export function registerEmailEngagementRoutes(app: Express) {
  const pixel = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
  app.get("/api/email-engagement/open/:token", async (req, res) => {
    res.set({
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    const match = /^(.{1,80})\.gif$/.exec(String(req.params.token));
    if (match && isEngagementRequest(req)) {
      await recordEmailEngagement(match[1], "open").catch(() => console.warn("[Email engagement] Open signal unavailable"));
    }
    res.type("gif").send(pixel);
  });
  app.get("/api/email-engagement/click/:token/:target", async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
    const target = String(req.params.target);
    const destination = decodeEngagementDestination(target);
    if (!destination) return res.sendStatus(404);
    if (isEngagementRequest(req)) {
      await recordEmailEngagement(String(req.params.token), "click", target).catch(() => console.warn("[Email engagement] Click signal unavailable"));
    }
    return res.redirect(302, destination);
  });
}

type SentEmailActor = { role: "admin" | "manager"; id?: string; email?: string };

function restrictToOwner(actor: SentEmailActor, owner: ReturnType<typeof sql>) {
  return actor.role === "admin" ? sql`` : sql`AND (
    ${owner} = ${actor.id || null} OR ${owner} = ${actor.email || null}
  )`;
}

export function registerSentEmailRoutes(app: Express) {
  const canRead = requireRole("admin", "manager");

  app.get("/api/inbox/sent-email/:id/content", canRead, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const id = receiptIdSchema.safeParse(req.params.id);
    const source = z.enum(["sequence", "seed"]).default("sequence").safeParse(req.query.source);
    if (!id.success || !source.success) return res.status(400).json({ message: "Invalid sent email." });

    const actor = req.user as SentEmailActor;
    if (source.data === "seed" && actor.role !== "admin") {
      return res.status(404).json({ message: "Sent email could not be found." });
    }

    const ownerFilter = restrictToOwner(actor, sql`s.created_by`);
    try {
      const lookup = source.data === "seed" ? sql`
        SELECT e.content, e.smtp_receipt AS "smtpReceipt", e.sender, e.recipient, e.sent_at AS sent,
          (SELECT min(r.value->>'messageId') FROM system_settings r
           WHERE starts_with(r.key,'sfp_seed_test_receipt:') AND r.value->>'occurrenceId'=e.occurrence_id::text
           HAVING count(*)=1) AS message FROM sfp_seed_sent_emails e WHERE e.id = ${id.data}
      ` : sql`
        SELECT l.from_address AS sender,l.to_address AS recipient,l.sent_at AS sent,l.provider_message_id AS message,
          CASE WHEN l.sent_at IS NOT NULL THEN l.sent_content END AS content,
          CASE WHEN l.sent_at IS NOT NULL THEN l.smtp_receipt END AS "smtpReceipt"
        FROM outbound_send_log l
        LEFT JOIN follow_up_sequences s ON s.id = l.sequence_id
        WHERE l.id = ${id.data}
          AND l.channel IN ('email_gmail', 'email_ghl', 'email_smtp')
          AND l.idempotency_key NOT LIKE 'scott-gmail:%'
          AND (l.sent_at IS NOT NULL OR l.status IN ('sent', 'delivered', 'bounced', 'failed', 'complained')
            OR (l.idempotency_key LIKE 'sales-inbox:%' AND l.status = 'dispatching'))
          ${ownerFilter}
      `;
      const { rows } = await db.execute<TraceTarget & { content: SentEmailContent | null; smtpReceipt: SmtpAcceptanceReceipt | null }>(lookup);
      if (!rows.length) return res.status(404).json({ message: "Sent email could not be found." });
      const {content,smtpReceipt,...target}=rows[0];
      if (req.query.trace==="1") {
        if (actor.role!=="admin" || !smtpReceipt) return res.sendStatus(404);
        return res.json({messageId:target.message,trace:await traceDelivery(target,smtpReceipt.queueId)});
      }
      return res.json({content,smtpReceipt});
    } catch (error) {
      return serverError(res, error);
    }
  });

  app.get("/api/inbox/sent-email", canRead, async (req, res) => {
    const parsed = filterSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ message: "Invalid sent email filters." });
    const { search, status, before, receipt } = parsed.data;
    const actor = req.user as SentEmailActor;
    const allowedOwner = restrictToOwner(actor, sql`receipt.owner`);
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
      OR lower(receipt.queue_id) = ${term}
      OR strpos(lower(coalesce(receipt.subject, '')), ${term}) > 0
    )` : sql``;
    const statusClause = {
      all: sql``, replied: sql`AND receipt."repliedAt" IS NOT NULL`,
      opened: sql`AND coalesce(receipt."openedAt", open_signal.observed_at) IS NOT NULL`,
      clicked: sql`AND coalesce(receipt."clickedAt", click_signal.observed_at) IS NOT NULL`,
      bounced: sql`AND (receipt.status = 'bounced' OR receipt."bouncedAt" IS NOT NULL)`,
      failed: sql`AND receipt.status = 'failed'`,
    }[status];
    const beforeClause = cursor ? sql`AND (receipt.sort_time, receipt.source, receipt.id)
      < (${cursor.time}::timestamptz, ${cursor.source}, ${cursor.id})` : sql``;

    try {
      const result = await db.execute<SentEmailRow>(sql`
        SELECT receipt.id, receipt.source, receipt."contactId", receipt.recipient, receipt.sender,
          receipt.subject, receipt.status, receipt.rejection,
          to_char(receipt."sentAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sentAt", receipt."deliveredAt",
          least(receipt."openedAt", open_signal.observed_at) AS "openedAt",
          least(receipt."clickedAt", click_signal.observed_at) AS "clickedAt",
          to_char(receipt."bouncedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "bouncedAt", receipt."repliedAt",
          CASE WHEN ${actor.role === "admin"} THEN receipt."salesMessageId" ELSE NULL END AS "salesMessageId",
          receipt."groupName", receipt.step,
          to_char(receipt.sort_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "sortTime"
        FROM (
          SELECT l.id, 'sequence'::text AS source, l.contact_id AS "contactId",
            l.to_address AS recipient, l.from_address AS sender, l.subject, l.status,
            coalesce(l.sent_at, l.failed_at, l.created_at) AS sort_time,
            l.sent_at AS "sentAt", l.delivered_at AS "deliveredAt",
            provider_engagement.opened_at AS "openedAt", provider_engagement.clicked_at AS "clickedAt",
            CASE WHEN l.status = 'bounced' THEN l.failed_at END AS "bouncedAt",
            (SELECT max(e.created_at) AT TIME ZONE 'UTC' FROM communication_events e
              WHERE e.contact_id = l.contact_id AND e.direction = 'inbound' AND e.channel = 'email'
                AND e.automation_stop_reason = 'sfp_sales_reply'
                AND e.metadata->'sfp'->>'sendId' = l.id::text) AS "repliedAt",
            (SELECT e.metadata->'sfp'->>'salesMessageId' FROM communication_events e
              WHERE e.contact_id=l.contact_id AND e.direction='inbound' AND e.channel='email'
                AND e.automation_stop_reason='sfp_sales_reply' AND e.metadata->'sfp'->>'sendId'=l.id::text
                AND e.metadata->'sfp'->>'salesMessageId' IS NOT NULL ORDER BY e.created_at DESC,e.id DESC LIMIT 1) AS "salesMessageId",
            CASE WHEN l.idempotency_key LIKE 'sales-inbox:%' THEN 'Sales Inbox' ELSE s.name END AS "groupName",
            l.step_order AS step, s.created_by AS owner, NULL::text AS rejection, l.smtp_receipt->>'queueId' AS queue_id
          FROM outbound_send_log l
          LEFT JOIN follow_up_sequences s ON s.id = l.sequence_id
          LEFT JOIN LATERAL (
            SELECT min(receipt.occurred_at) FILTER (WHERE receipt.kind='open') AS opened_at,
              min(receipt.occurred_at) FILTER (WHERE receipt.kind='click') AS clicked_at
            FROM cro07_receipt_exposures x JOIN cro07_verified_outcomes receipt ON receipt.exposure_id=x.id
            WHERE x.outbound_log_id=l.id AND receipt.receipt_kind='signed_provider' AND receipt.kind IN ('open','click')
          ) provider_engagement ON true
          WHERE l.channel IN ('email_gmail', 'email_ghl', 'email_smtp')
            AND l.idempotency_key NOT LIKE 'scott-gmail:%'
            AND (l.sent_at IS NOT NULL OR l.status IN ('sent', 'delivered', 'bounced', 'failed', 'complained')
              OR (l.idempotency_key LIKE 'sales-inbox:%' AND l.status = 'dispatching'))

          UNION ALL

          SELECT m.id, 'campaign'::text, m.contact_id, m.to_email, NULL::text,
            coalesce(m.personalized_subject, m.subject), coalesce(m.status, 'unknown'),
            coalesce(m.sent_at, m.created_at) AT TIME ZONE 'UTC', m.sent_at AT TIME ZONE 'UTC',
            NULL::timestamptz, m.opened_at AT TIME ZONE 'UTC', NULL::timestamptz, m.bounced_at AT TIME ZONE 'UTC',
            m.replied_at AT TIME ZONE 'UTC', NULL::text, c.name, NULL::integer, c.created_by, NULL::text, NULL::text
          FROM outbound_messages m
          LEFT JOIN campaigns c ON c.id = m.campaign_id
          WHERE m.channel = 'email' AND m.to_email IS NOT NULL
            AND (m.sent_at IS NOT NULL OR m.status IN ('sent', 'delivered', 'opened', 'clicked', 'replied', 'bounced', 'failed', 'complained'))
            AND coalesce(m.sent_at, m.created_at) IS NOT NULL

          ${actor.role === "admin" ? sql`
            UNION ALL
            SELECT e.id, 'seed'::text, NULL::integer, e.recipient, e.sender,
              e.subject, CASE WHEN r.value ? 'bouncedAt' THEN 'bounced' ELSE 'sent' END,
              e.sent_at, e.sent_at, NULL::timestamptz,
              (r.value->>'openedAt')::timestamptz, (r.value->>'clickedAt')::timestamptz,
              (r.value->>'bouncedAt')::timestamptz, (r.value->>'replyReceivedAt')::timestamptz,
              NULL::text, 'SFP staff test'::text, e.step, NULL::text, r.value->>'rejection', e.smtp_receipt->>'queueId'
            FROM sfp_seed_sent_emails e
            LEFT JOIN system_settings r ON starts_with(r.key,'sfp_seed_test_receipt:')
              AND r.value->>'occurrenceId'=e.occurrence_id::text
          ` : sql``}
        ) receipt
        LEFT JOIN email_engagement_signals open_signal ON open_signal.source=receipt.source
          AND open_signal.message_id=receipt.id AND open_signal.signal='open'
        LEFT JOIN email_engagement_signals click_signal ON click_signal.source=receipt.source
          AND click_signal.message_id=receipt.id AND click_signal.signal='click'
        WHERE TRUE ${allowedOwner} ${searchClause} ${statusClause} ${beforeClause}
          ${receipt ? sql`AND receipt.source='sequence' AND receipt.id=${receipt}` : sql``}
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
