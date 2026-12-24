import {sentVisibilityFacts} from '../services/communications/message-visibility';
import {sentReportContract,sentReportCsv,sentReceiptWork} from "@shared/sent-report-contract";
import {sentEmailPopulation,sentEmailSummary,sentEmailPageWithTotals} from "../services/communications/sent-population";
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
  status: z.enum(["all", "opened", "clicked", "replied", "bounced", "failed","accepted","delivered","uncertain"]).default("all"),
  receipt: receiptIdSchema.optional(),
  before: z.string().max(250).optional(),
  campaignId:receiptIdSchema.optional(),sequenceId:receiptIdSchema.optional(),
  totals:z.enum(['true','false']).default('false'),
  mode:z.enum(['list','summary','export','work']).default('list'),
  from:z.string().datetime({offset:true}).optional(),until:z.string().datetime({offset:true}).optional(),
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
  repliedAt: string | null;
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
    ${owner} = ${actor.id || null} OR lower(${owner}::text) = lower(${actor.email || null}::text)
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
          AND (SELECT allowed FROM (${sentVisibilityFacts(sql`'sequence'::text`,sql`l.id`,actor.id??'')}) scope)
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
    const { search, status, before, receipt,mode,from,until,totals,campaignId,sequenceId } = parsed.data;
    if((totals==='true'||mode==='export'||mode==='work')&&(!from||!until||Date.parse(until)-Date.parse(from)>366*86400000))return res.status(400).json({message:'Dated totals require a period of at most 366 days.'});
    if(from&&until&&Date.parse(from)>=Date.parse(until))return res.status(400).json({message:'Invalid sent email period.'});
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
      accepted:sql`AND receipt."sentAt" IS NOT NULL`,delivered:sql`AND (receipt."deliveredAt" IS NOT NULL OR receipt.status='delivered')`,uncertain:sql`AND receipt.status='dispatching' AND receipt."sentAt" IS NULL`,
      all: sql``, replied: sql`AND receipt."repliedAt" IS NOT NULL`,
      opened: sql`AND receipt."openedAt" IS NOT NULL`,
      clicked: sql`AND receipt."clickedAt" IS NOT NULL`,
      bounced: sql`AND (receipt.status = 'bounced' OR receipt."bouncedAt" IS NOT NULL)`,
      failed: sql`AND receipt.status = 'failed'`,
    }[status];
    const beforeClause = cursor ? sql`AND (receipt.sort_time, receipt.source, receipt.id)
      < (${cursor.time}::timestamptz, ${cursor.source}, ${cursor.id})` : sql``;

    try {
      const population=sentEmailPopulation(actor);
      const periodClause=sql`${from ? sql`AND receipt.sort_time>=${from}::timestamptz` : sql``} ${until ? sql`AND receipt.sort_time<${until}::timestamptz` : sql``}`;
      const scopeClause=campaignId||sequenceId?sql`AND ((receipt.source='campaign' AND receipt.lineage->>'campaignId'=${campaignId?.toString()??''}) OR
        (receipt.source='sequence' AND receipt.lineage->>'sequenceId'=${sequenceId?.toString()??''}))`:sql``;
      const filters=sql`WHERE TRUE ${scopeClause} ${allowedOwner} ${searchClause} ${statusClause} ${periodClause}
        ${receipt ? sql`AND receipt.source='sequence' AND receipt.id=${receipt}` : sql``}`;
      res.setHeader("Cache-Control", "private, no-store");
      const definition=(asOf:string,sampleSize:number|null)=>sentReportContract({from,until,asOf,ownerScope:actor.role==='admin'?'all permitted senders':'current creator only',sampleSize,filters:Object.fromEntries(Object.entries({from,until,status,search,campaignId:campaignId?.toString(),sequenceId:sequenceId?.toString(),receipt:receipt?.toString()}).filter((e):e is [string,string]=>e[1]!==undefined))});
      if(mode==='summary'){
        const summary=await db.execute(sql`SELECT statement_timestamp() AS "asOf",${sentEmailSummary} FROM (${population}) receipt ${filters}`);
        const {asOf,...counts}=summary.rows[0] as any;return res.json({population:counts,contract:definition(new Date(asOf).toISOString(),counts.attempts),from:from??null,until:until??null,timeBasis:'sent_or_recorded_failure',delivery:'observed_or_unavailable'});
      }
      let allRows:Array<SentEmailRow & {sort_time:unknown;owner:unknown;queue_id:unknown}>;
      let populationTotals:Record<string,number>|undefined;let observedAt=new Date().toISOString();
      if(totals==='true'||mode==='work'||mode==='export'){
        const batch=await db.execute<{items:typeof allRows;population:Record<string,number>;asOf:string}>(sentEmailPageWithTotals(population,filters,mode==='export'?sql``:beforeClause,mode==='export'?10001:PAGE_SIZE+1));
        allRows=batch.rows[0].items;populationTotals=batch.rows[0].population;observedAt=new Date(batch.rows[0].asOf).toISOString();
      }else{
        const result=await db.execute<typeof allRows[number]>(sql`SELECT * FROM (${population}) receipt ${filters} ${beforeClause}
          ORDER BY receipt.sort_time DESC,receipt.source DESC,receipt.id DESC LIMIT ${PAGE_SIZE+1}`);
        allRows=result.rows;
      }
      if(mode==='export'){
       if(allRows.length>10000)return res.status(409).json({message:'Export exceeds 10,000 attempts. Narrow the dated scope; no truncated export was produced.'});
       res.set({'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="sent-receipts.csv"'});
       return res.send(sentReportCsv(allRows,populationTotals!,definition(observedAt,populationTotals!.attempts)));
      }
      const rows = allRows.slice(0, PAGE_SIZE);
      const last = rows.at(-1);
      const nextPage = allRows.length > PAGE_SIZE && last
        ? Buffer.from(JSON.stringify({ time: last.sortTime, source: last.source, id: last.id })).toString("base64url")
        : null;
      res.setHeader("Cache-Control", "private, no-store");
      res.json({ items: rows.map(({ sortTime,sort_time,owner,queue_id, ...row }) => row), nextPage,population:populationTotals,contract:definition(observedAt,populationTotals?.attempts??null),work:rows.map(sentReceiptWork) });
    } catch (error) {
      serverError(res, error);
    }
  });
}
