import {readHomeTaskPriorities,readHomeAttention} from "../services/home-priorities";
import { contactReadPredicate } from "../services/revenue-read-authority";
import type { Express } from "express";
import { strictRecordId, taskEditCommand, ticketEditCommand, taskCreateCommand,ticketCreateCommand } from "@shared/work-item-commands";
import { commandWorkItems, WorkCommandError, bindWorkActor, createHumanTask,createHumanTicket } from "../services/work-item-command";
import { db,pool } from "../db";
import { and, asc, sql, desc, eq, like } from "drizzle-orm";
import { tasks,contacts,merchantProfiles, tickets } from "@shared/schema";
import { isAuthenticated, requireRole, isDashboardUser } from "../replit_integrations/auth";
import { storage } from "../storage";
import { z } from "zod";
import { insertTicketCommentSchema, insertTicketSchema } from "@shared/schema";
import { createPreferenceAwareNotification } from "../services/digest-service";
import { serverError } from "../utils/server-error";
import { authorizeContactAccess, authorizeDealAccess, denyCrmObject } from "../services/crm-object-access";
import { taskReadPredicate,readTaskMetrics } from "../services/task-read-authority";
import { readTaskEvidence } from "../services/task-evidence";
import { APP_TIMEZONE } from "../config";
import { ownerEmailText } from "../services/owner-email";

export async function authorizeTicketScope(req: any, res: any, ticket: { contactId: number | null }) {
  if (!ticket.contactId) return req.user?.role === "agent" ? denyCrmObject(res) : true;
  return !!await authorizeContactAccess(req, res, ticket.contactId);
}

export function registerTicketsTasksRoutes(app: Express) {
  app.get('/api/home/attention',isDashboardUser,async(req,res)=>{try{res.set('Cache-Control','no-store').json(await readHomeAttention(bindWorkActor(req.user)));}catch(error){serverError(res,error);}});
  app.get('/api/home/priorities/summary',isDashboardUser,async(req,res)=>{try{res.set('Cache-Control','no-store').json(await readHomeTaskPriorities(bindWorkActor(req.user)));}catch(error){if(error instanceof WorkCommandError)return res.status(error.status).json({message:error.message});serverError(res,error);}});
  app.get('/api/home/priorities',isDashboardUser,async(req,res)=>{try{const result=await readHomeTaskPriorities(bindWorkActor(req.user));res.set('Cache-Control','no-store').json(result.items);}catch(error){if(error instanceof WorkCommandError)return res.status(error.status).json({message:error.message});serverError(res,error);}});
  app.get("/api/task-options", isDashboardUser, async (req,res)=>{
    try {
      const actor=req.user as {role:string;email?:string;id:string};
      const {kind,q}=req.query;
      if(typeof q!=="string" || q.length>100 || !["contact","deal","ticket","owner"].includes(String(kind)))
        return res.status(400).json({message:"Choose a search type and a shorter name."});
      const management=["admin","manager"].includes(actor.role);
      if(!management && (actor.role!=="agent" || !actor.email?.trim())) return res.json([]);
      const term="%"+q.trim().replace(/[\\%_]/g,"\\$&")+"%";
      const statements:Record<string,string>={
        owner:`select email as id,concat_ws(' ',first_name,last_name) as title,email as detail from users
          where account_state='active' and role in ('admin','manager','agent') and email is not null
          and email not ilike '%libertybancard.internal' and ($2::text is null or ${ownerEmailText("email","$2")})`,
        contact:`select id,concat_ws(' ',first_name,last_name) as title,concat_ws(' · ',nullif(btrim(company_name),''),case when email not ilike '%@no-email.libertybancard.internal' then email end) as detail
          from contacts where archived_at is null and record_class='production' and ($2::text is null or ${ownerEmailText("assigned_to","$2")})`,
        deal:`select d.id,coalesce(nullif(btrim(c.company_name),''),nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Deal #'||d.id) as title,
          concat_ws(' · ',case when nullif(btrim(c.company_name),'') is not null then nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),'') end,d.stage) as detail
          from deals d left join contacts c on c.id=d.contact_id and c.archived_at is null and ($2::text is null or ${ownerEmailText("c.assigned_to","$2")})
          where d.archived_at is null and d.record_class='production' and ($2::text is null or ${ownerEmailText("d.owner","$2")})`,
        ticket:`select t.id,t.subject as title,t.status as detail from tickets t left join contacts c on c.id=t.contact_id
          where crm_work_is_active('ticket',t.id) AND ($2::text is null or (${ownerEmailText("c.assigned_to","$2")} and c.archived_at is null))`
      };
      const rows=await pool.query(`select * from (${statements[String(kind)]}) visible
        where concat_ws(' ',title,detail,id::text) ilike $1 order by (id::text=$3) desc,title,id limit 15`,[term,management?null:actor.email,q.trim()]);
      res.set("Cache-Control","no-store").json(rows.rows);
    } catch(error){serverError(res,error)}
  });
  // Only portal-originated cases belong in this projection. Internal staff tickets can contain private notes.
  // Priority is set by staff after triage, so it is not returned to the merchant.
  const portalFields = { id: tickets.id, subject: tickets.subject, status: tickets.status, createdAt: tickets.createdAt };
  const portalTicket = z.object({
    commandId: z.string().uuid(), subject: z.string().trim().min(1).max(180),
    description: z.string().trim().min(1).max(5000), priority: z.enum(["Low","Normal","High","Urgent"]),
  }).strict();
  app.get("/api/merchant-portal/tickets", isAuthenticated, requireRole("merchant"), async (req,res) => {
    try {
      const userId = (req.user as any).id;
      const profile = await storage.getMerchantProfileByUser(userId);
      if (!profile?.contactId) return denyCrmObject(res);
      const data = await db.select(portalFields).from(tickets)
        .innerJoin(merchantProfiles, eq(merchantProfiles.contactId,tickets.contactId))
        .where(and(sql`crm_work_is_active('ticket',${tickets.id})`,eq(merchantProfiles.userId,userId),eq(merchantProfiles.id,profile.id),
          eq(tickets.producer,"merchant_portal"),like(tickets.issueKey,`portal:${profile.id}:%`)))
        .orderBy(desc(tickets.id));
      res.set("Cache-Control","private, no-store").json({data,total:data.length});
    } catch (err) { serverError(res,err); }
  });
  app.post("/api/merchant-portal/tickets", isAuthenticated, requireRole("merchant"), async (req,res) => {
    const input = portalTicket.safeParse(req.body);
    if (!input.success) return res.status(400).json({message:"Invalid support request"});
    try {
      const {commandId,...fields}=input.data;
      const ticket=await db.transaction(async tx=>{
        const profiles=await tx.select().from(merchantProfiles).where(eq(merchantProfiles.userId,(req.user as any).id)).limit(2).for("update");
        const profile=profiles[0];
        if (profiles.length!==1 || !profile.contactId) return null;
        const key=`portal:${profile.id}:${profile.contactId}:${commandId}`;
        return storage.createAuthorityTicket({...fields,contactId:profile.contactId},
          {producer:"merchant_portal",issueKey:key,commandKey:key},tx);
      });
      if (!ticket) return denyCrmObject(res);
      if (ticket.subject!==fields.subject || ticket.description!==fields.description || ticket.priority!==fields.priority)
        return res.status(409).json({message:"Request already submitted with different fields"});
      res.status(201).json({id:ticket.id});
    } catch (err) { serverError(res,err); }
  });

  // === TICKETS ===
  app.get("/api/tickets", isDashboardUser, async (req, res) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const offset = req.query.offset ? Number(req.query.offset) : undefined;
      const user = req.user as any;
      if(req.query.scope==="production" || req.query.scope==="queue"){
        const page=z.object({
          view:z.enum(["all","urgent","waiting","breached","unassigned"]).default("all"),
          state:z.enum(["all","open","resolved"]).default("all"),sla:z.enum(["all","breached"]).default("all"),
          owner:z.enum(["any","mine","unassigned"]).default("any"),q:z.string().max(250).default(""),status:z.string().max(100).default(""),
          before:z.coerce.number().int().positive().max(2147483647).optional(),
          limit:z.coerce.number().int().min(1).max(500).default(100),offset:z.coerce.number().int().min(0).max(2147483647).default(0)
        }).safeParse(req.query);
        if(!page.success)return res.status(400).json({message:"Invalid ticket filters"});
        const {view,state,sla,owner,q,status,before,limit,offset}=page.data;
        const values:unknown[]=[limit+1,offset,before??null];
        const param=(value:string)=>"$"+values.push(value);
        const staff=["admin","manager"].includes(user.role);
        const visible=contactReadPredicate(user,{limit:1,offset:0,recordClass:"production"},values);
        const open="COALESCE(t.status,'New Ticket') NOT IN ('Resolved','Closed')";
        const where=[`crm_work_is_active('ticket',t.id)`,`((${visible}) OR (t.contact_id IS NULL AND ${staff?"TRUE":"FALSE"}))`];
        if(state==="open" || sla==="breached" || view!=="all")where.push(open);
        if(view==="urgent")where.push("t.priority='Urgent'");
        if(view==="waiting")where.push("EXISTS(SELECT 1 FROM crm_service_actions sa WHERE sa.ticket_id=t.id AND sa.waiting_on_merchant)");
        if(view==="breached")where.push("t.sla_deadline < NOW()");
        if(state==="resolved")where.push("NOT ("+open+")");
        if(sla==="breached")where.push("t.sla_deadline < NOW()");
        if(status)where.push("t.status="+param(status));
        if(q)where.push(`strpos(lower(concat_ws(' ',t.subject,t.description)),lower(${param(q)}::text))>0`);
        const assignee="NULLIF(btrim(COALESCE(t.canonical_assignee,t.assigned_to)), '')";
        if(owner==="mine")where.push(user.email?.trim()?ownerEmailText(assignee,param(user.email)):"FALSE");
        if(owner==="unassigned"||view==="unassigned")where.push(assignee+" IS NULL");
        const result=await pool.query(`WITH visible AS MATERIALIZED (
          SELECT t.id FROM tickets t LEFT JOIN contacts c ON c.id=t.contact_id WHERE ${where.join(" AND ")}
        ), page AS (
          SELECT id FROM visible WHERE $3::int IS NULL OR id<$3 ORDER BY id DESC LIMIT $1 OFFSET $2
        ) SELECT t.*,(SELECT count(*) FROM visible) AS matching_total,
          coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email) AS owner_name,
          c.company_name, (SELECT cc.company_id FROM contact_companies cc WHERE cc.contact_id=t.contact_id AND cc.is_primary ORDER BY cc.id LIMIT 1) AS company_id,
          (SELECT count(*)::int FROM ticket_comments tc WHERE tc.ticket_id=t.id) AS comment_count,
          (SELECT max(r.created_at) FROM crm_portal_replies r WHERE r.ticket_id=t.id) AS last_reply_at,
          sa.next_action,sa.version AS action_version,coalesce(sa.waiting_on_merchant,false) AS waiting_on_merchant
          FROM (SELECT 1) anchor LEFT JOIN page ON TRUE LEFT JOIN tickets t ON t.id=page.id
          LEFT JOIN contacts c ON c.id=t.contact_id LEFT JOIN crm_service_actions sa ON sa.ticket_id=t.id
          LEFT JOIN LATERAL (SELECT first_name,last_name,email FROM users WHERE lower(email)=lower(btrim(coalesce(t.canonical_assignee,t.assigned_to))) OR id=coalesce(t.canonical_assignee,t.assigned_to) ORDER BY id LIMIT 1) u ON TRUE ORDER BY t.id DESC`,values);
        const rows=result.rows.filter(row=>row.id!=null);
        const data=rows.slice(0,limit).map(({matching_total,...row})=>Object.fromEntries(Object.entries(row).map(([key,v])=>[key.replace(/_([a-z])/g,(_,letter)=>letter.toUpperCase()),v])));
        return res.set("Cache-Control","no-store").json({data,total:Number(result.rows[0].matching_total),limit,offset,next:rows.length>limit?rows[limit-1].id:null});
      }
      const result = user?.role === "agent"
        ? await storage.getTicketsForActor(user.email, { limit, offset })
        : await storage.getTickets({ limit, offset });
      res.json(result);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/tickets", isDashboardUser, async (req, res) => {
    try {
      const {commandId,expectedActorId,expectedAccountVersion,...fields}=ticketCreateCommand.parse(req.body);
      const result=await createHumanTicket({commandId,fields,
        actor:bindWorkActor(req.user,expectedActorId,expectedAccountVersion)});
      res.status(result.replayed||result.reused?200:201).json({...result.ticket,
        command:{id:commandId,replayed:result.replayed,reused:result.reused,nativeDelivery:"not_attempted"}});
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.get("/api/tickets/:id", isDashboardUser, async (req, res) => {
    try {
      const ticket = await storage.getTicket(Number(req.params.id));
      if (!ticket) return res.status(404).json({ message: "Not found" });
      if (!await authorizeTicketScope(req, res, ticket)) return;
      res.json(ticket);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.put("/api/tickets/:id", isDashboardUser, async (req, res) => {
    try {
      const ticketId = strictRecordId.parse(req.params.id);
      const { expectedFence, commandId, recordClass, expectedActorId,expectedAccountVersion, ...updates } = ticketEditCommand.parse(req.body);
      const user = req.user as any;
      const command = await commandWorkItems({ kind: "ticket", items: [{ id: ticketId, expectedFence }],
        commandId, recordClass, actor: bindWorkActor(user, expectedActorId,expectedAccountVersion), updates });
      const updated = command.results[0].item;
      const oldTicket = command.results[0].prior;
      if (command.replayed || !command.changed) return res.json(updated);

      if (oldTicket) {
        const changes: string[] = [];
        if (req.body.status && req.body.status !== oldTicket.status) changes.push(`status: ${oldTicket.status} → ${updated.status}`);
        if (req.body.assignedTo && req.body.assignedTo !== oldTicket.assignedTo) changes.push(`assigned to: ${updated.assignedTo}`);
        if (req.body.priority && req.body.priority !== oldTicket.priority) changes.push(`priority: ${updated.priority}`);
        if (changes.length > 0) {
          await createPreferenceAwareNotification({ channel: "internal", title: "Ticket Updated", message: `Ticket #${ticketId} "${updated.subject}" updated: ${changes.join(", ")}`, type: "info", metadata: { ticketId, eventType: "ticket_updated", changes } }, "ticket_updated");
        }
      }

      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err instanceof WorkCommandError) return res.status(err.status).json({ message: err.message });
      serverError(res, err);
    }
  });


  // === TASKS ===
  // #385 — Overdue task count for sidebar badge
  app.get("/api/tasks/overdue-count", isDashboardUser, async (req, res) => {
    try {
      const now = new Date();
      const metrics = await readTaskMetrics({ actor: req.user as any, assignedToActor: (req.user as any)?.role === "agent", asOf: now, timezone: APP_TIMEZONE });
      res.json({ count: Number(metrics.rows[0]?.overdue), meta: metrics.meta });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/tasks", isDashboardUser, async (req, res) => {
    try {
      const dealId = req.query.dealId ? Number(req.query.dealId) : undefined;
      if (dealId && !isNaN(dealId)) {
        if (req.query.source !== undefined) {
          return res.status(400).json({ message: "Cannot combine dealId and source filters" });
        }
        const tasks = await storage.getTasksByDeal(dealId, { actor: req.user as any, asOf: new Date(), timezone: APP_TIMEZONE });
        if (!await authorizeDealAccess(req, res, dealId)) return;
        return res.json(tasks);
      }
      let source: "sla" | "manual" | undefined;
      try {
        source = z.enum(["sla", "manual"]).optional().parse(req.query.source);
      } catch {
        return res.status(400).json({ message: "Invalid source filter. Allowed values: sla, manual" });
      }
      const tasks = await storage.getTasks({ source, scope: { actor: req.user as any, asOf: new Date(), timezone: APP_TIMEZONE } });
      res.json(tasks);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Exact selected-task read for a shared destination (`taskId`). It uses the
  // same actor-scoped read authority as the list, so a task the actor cannot
  // list is an indistinguishable 404 here rather than a broader exception.
  app.get("/api/tasks/:id", isDashboardUser, async (req, res) => {
    try {
      const parsed = strictRecordId.safeParse(req.params.id);
      if (!parsed.success || parsed.data > 2147483647) return res.status(400).json({ message: "Invalid task id" });
      const [task] = await storage.getTasks({
        taskId: parsed.data, limit: 1,
        scope: { intakeReviewTaskId: parsed.data, actor: req.user as any, asOf: new Date(), timezone: APP_TIMEZONE },
      });
      if (!task) return void denyCrmObject(res);
      res.setHeader("Cache-Control", "no-store");
      res.json(task);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Read-only evidence for ONE task: the website request (and retained file) recorded against it. The task is first
  // authorized through the same actor-scoped exact read as `GET /api/tasks/:id`, so a task the actor cannot read is an
  // indistinguishable 404 and no evidence is resolved. Evidence comes from recorded work links only, never description text.
  app.get("/api/tasks/:id/evidence", isDashboardUser, async (req, res) => {
    try {
      const parsed = strictRecordId.safeParse(req.params.id);
      if (!parsed.success || parsed.data > 2147483647) return res.status(400).json({ message: "Invalid task id" });
      const [task] = await storage.getTasks({
        taskId: parsed.data, limit: 1,
        scope: { intakeReviewTaskId: parsed.data, actor: req.user as any, asOf: new Date(), timezone: APP_TIMEZONE },
      });
      if (!task) return void denyCrmObject(res);
      const evidence = await readTaskEvidence({ taskId: task.id, taskContactId: task.contactId ?? null, role: (req.user as any)?.role });
      res.setHeader("Cache-Control", "no-store");
      res.json(evidence);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/tasks", isDashboardUser, async (req, res) => {
    try {
      const {expectedActorId,expectedAccountVersion,commandId,recordClass,...fields} = taskCreateCommand.parse(req.body);
      const result = await createHumanTask({actor:bindWorkActor(req.user,expectedActorId,expectedAccountVersion),commandId,recordClass,fields});
      res.status(result.replayed?200:201).json({...result.task,creationReplayed:result.replayed});
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.put("/api/tasks/:id", isDashboardUser, async (req, res) => {
    try {
      const taskId = strictRecordId.parse(req.params.id);
      const { expectedFence, commandId, recordClass, expectedActorId,expectedAccountVersion, ...updates } = taskEditCommand.parse(req.body);
      const user = req.user as any;
      const command = await commandWorkItems({ kind: "task", items: [{ id: taskId, expectedFence }],
        commandId, recordClass, actor: bindWorkActor(user, expectedActorId,expectedAccountVersion), updates });
      res.json(command.results[0].item);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err instanceof WorkCommandError) return res.status(err.status).json({ message: err.message });
      serverError(res, err);
    }
  });


  // === TICKET COMMENTS (Conversation Threading) ===
  app.get("/api/tickets/:id/comments", isDashboardUser, async (req, res) => {
    try {
      const ticket = await storage.getTicket(Number(req.params.id));
      if (!ticket) return res.status(404).json({ message: "Not found" });
      if (!await authorizeTicketScope(req, res, ticket)) return;
      const result = await storage.getTicketComments(ticket.id);
      res.json(result);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/tickets/:id/comments", isDashboardUser, async (req, res) => {
    try {
      const ticketId = Number(req.params.id);
      const ticket = await storage.getTicket(ticketId);
      if (!ticket) return res.status(404).json({ message: "Not found" });
      if (!await authorizeTicketScope(req, res, ticket)) return;
      const input = insertTicketCommentSchema.parse({
        ...req.body,
        ticketId,
      });
      const comment = await storage.createTicketComment({
        ...input,
        authorId: (req.user as any)?.id || null,
        authorName: (req.user as any)?.firstName ? `${(req.user as any).firstName} ${(req.user as any).lastName || ''}`.trim() : (req.user as any)?.email || 'System',
      });
      res.status(201).json(comment);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

}
