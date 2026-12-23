import {searchPreviewFacts} from '../services/search-preview';
import {z} from "zod";
import {searchWorkspaceEntities} from "../services/workspace-search-entities";
import {WorkCommandError} from "../services/work-item-command";
import { registerLibertyMcp } from "./liberty-mcp";
import type { Express } from "express";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { searchWorkspace,workspaceQuery } from "../services/workspace-search";
import { searchCompanies } from "../services/company-authority";
import { bindWorkActor } from "../services/work-item-command";
import { serverError } from "../utils/server-error";



/** Exact Work destination for a task; the destination authorizes the id itself. */
const taskSelectionHref = (id: number) => `/dashboard/tasks-appointments?tab=tasks&taskId=${id}`;

export function registerSearchRoutes(app: Express) {
  registerLibertyMcp(app);
  // Search selections reuse the same role/record projection as discovery; no raw MID detail endpoint.
  app.get("/api/search/records/:type/:id",isDashboardUser,async(req,res)=>{
    res.set("Cache-Control","no-store");
    try{
      const type=z.enum(["location","mid"]).parse(req.params.type),id=z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
      const businessId=req.query.businessId===undefined?undefined:z.coerce.number().int().positive().max(2147483647).parse(req.query.businessId);
      const [record]=await searchWorkspaceEntities(bindWorkActor(req.user),"",{type,id,businessId});
      res.json(record);
    }catch(error){
      if(error instanceof WorkCommandError)return void res.status(error.status).json({message:"Search record unavailable"});
      if(error instanceof z.ZodError)return void res.status(400).json({message:"Invalid search selection"});
      serverError(res,error);
    }
  });
  // === UNIVERSAL SMART SEARCH ===
  app.get("/api/search", isDashboardUser, async (req, res) => {
    res.set("Cache-Control","no-store");
    try {
      if(req.query.q!==undefined&&typeof req.query.q!=="string")return res.status(400).json({message:"Use a single search query."});
      const rawQuery=(typeof req.query.q==="string"?req.query.q:"").trim();
      const q=rawQuery.toLowerCase();
      if (!q || (q.length < 2 && !/^[1-9]\d*$/.test(q))) return res.json({ results: [] });

      const user = req.user as any;
      const role = user?.role;
      const isPrivileged = role === "admin" || role === "manager";
      if (!isPrivileged && (role !== "agent" || typeof user.email !== "string" || !user.email.trim())) {
        return res.json({ results: [] });
      }
      if(q.length>250)return res.status(400).json({message:"Use a shorter search."});
      const [{contacts,deals,tickets,tasks:allTasks,prospects},companies,entities]=await Promise.all([
        searchWorkspace(user,{q},true),searchCompanies(bindWorkActor(user),{q,limit:5}),searchWorkspaceEntities(bindWorkActor(user),rawQuery)
      ]);
      const results: Array<{ type: string; id: number|string; title: string; subtitle: string; href: string;ownerName?:string|null;lastAction?:{label:string;at:string|null} }> = [];

      const {searchShares}=await import("./collaboration");
      for(const share of await searchShares(bindWorkActor(user),q)){
        results.push({type:"shared record",id:Number(share.id),title:String(share.label),...searchPreviewFacts(typeof share.owner==='string'&&!share.owner.includes('@')?share.owner:null,true,'Sharing granted',share.grantedAt as string),subtitle:'Shared with me · '+searchPreviewFacts(typeof share.owner==='string'&&!share.owner.includes('@')?share.owner:null,true,'Sharing granted',share.grantedAt as string).summary,href:"/dashboard/shared?grantId="+share.id});
      }
      for (const company of companies.items) {
        const preview=searchPreviewFacts(company.workspaceSteward,!!company.workspaceSteward,'Opportunity updated',company.lastActionAt);
        results.push({type:'company',id:company.id,title:company.legalName,...preview,
          subtitle:[company.dba?`DBA ${company.dba}`:'Company',company.latestOpportunityStage?`Latest opportunity ${company.latestOpportunityStage}`:null,preview.summary].filter(Boolean).join(' · '),href:'/dashboard/companies/'+company.id});
      }
      contacts.forEach(c => {
        results.push({ type: "contact", id: c.id, title: `${c.firstName} ${c.lastName}`, ...searchPreviewFacts(c.ownerName,c.hasOwner,'Contact updated',c.lastActionAt),subtitle: [c.companyName||c.email||c.phone,searchPreviewFacts(c.ownerName,c.hasOwner,'Contact updated',c.lastActionAt).summary].filter(Boolean).join(' · '), href: `/dashboard/contacts/${c.id}` });
      });

      deals.forEach(d => {
        results.push({ type: "deal", id: d.id, title: d.name||`Deal #${d.id}`, ...searchPreviewFacts(d.ownerName,d.hasOwner,'Opportunity updated',d.lastActionAt),subtitle: `${d.stage} · ${d.offerPath || d.pipeline} · ${searchPreviewFacts(d.ownerName,d.hasOwner,'Opportunity updated',d.lastActionAt).summary}`, href: `/dashboard/pipeline?id=${d.id}` });
      });

      tickets.forEach(t => {
        results.push({ type: "ticket", id: t.id, title: t.subject, ...searchPreviewFacts(t.ownerName,t.hasOwner,'Ticket updated',t.lastActionAt),subtitle: `${t.status} · ${t.category || 'General'} · ${searchPreviewFacts(t.ownerName,t.hasOwner,'Ticket updated',t.lastActionAt).summary}`, href: `/dashboard/tickets?id=${t.id}` });
      });

      allTasks.forEach((t: any) => {
        results.push({ type: "task", id: t.id, title: t.title, ...searchPreviewFacts(t.ownerName,t.hasOwner,'Task action recorded',t.lastActionAt),subtitle: `${t.status||'pending'} · ${searchPreviewFacts(t.ownerName,t.hasOwner,'Task action recorded',t.lastActionAt).summary}`, href: taskSelectionHref(t.id) });
      });

      prospects.forEach(p => {
        results.push({ type: "prospect", id: p.id, title: p.companyName || "Unknown", ...searchPreviewFacts(null,false,'Prospect updated',p.lastActionAt),subtitle: `${p.vertical||'Unknown'} · ${p.score||'unscored'} · ${searchPreviewFacts(null,false,'Prospect updated',p.lastActionAt).summary}`, href: "/dashboard/prospects" });
      });

      results.push(...entities);
      res.set("Cache-Control","no-store").json({results,coverage:{perTypeLimit:5,note:"Up to five matches per type. Conversation results include saved messages and site chats."}});
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === ADVANCED SEARCH ===
  app.get("/api/search/advanced", isDashboardUser, async (req, res) => {
    const user=req.user as any;
    if(!["admin","manager","agent"].includes(user.role)||(user.role==="agent"&&!user.email?.trim()))
      return res.status(403).json({message:"Search access unavailable."});
    const parsed=workspaceQuery.safeParse(req.query);
    if(!parsed.success)return res.status(400).json({message:"Check the search filters and date range."});
    try{
      const {contacts,deals,tickets,tasks}=await searchWorkspace(user,parsed.data);
      res.set("Cache-Control","no-store").json({contacts:contacts.map(r=>({...r,preview:searchPreviewFacts(r.ownerName,r.hasOwner,'Contact updated',r.lastActionAt)})),deals:deals.map(r=>({...r,preview:searchPreviewFacts(r.ownerName,r.hasOwner,'Opportunity updated',r.lastActionAt)})),tickets:tickets.map(r=>({...r,preview:searchPreviewFacts(r.ownerName,r.hasOwner,'Ticket updated',r.lastActionAt)})),tasks:tasks.map(r=>({...r,preview:searchPreviewFacts(r.ownerName,r.hasOwner,'Task action recorded',r.lastActionAt)}))});
    }catch(err){serverError(res,err)}
  });

  // === AUTO-LEAD ROUTING ===
  // Prospects have no per-agent ownership model — match the admin/manager gate
  // used by /api/prospects and /api/prospects/:id (#2021).
  app.post("/api/ai/route-prospect", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const { prospectId } = req.body;
      if (!prospectId) return res.status(400).json({ message: "prospectId required" });

      const prospect = await storage.getProspect(Number(prospectId));
      if (!prospect) return res.status(404).json({ message: "Prospect not found" });

      const campaigns = await storage.getCampaigns();
      const activeCampaigns = campaigns.filter(c => c.name.startsWith("SDR-"));

      let bestCampaign = activeCampaigns[0];
      const vert = (prospect.vertical || "").toLowerCase();

      for (const camp of activeCampaigns) {
        const campVerticals = (camp.targetVerticals || []).join(" ").toLowerCase();
        const campName = camp.name.toLowerCase();
        if (campVerticals.includes(vert) || campName.includes(vert)) {
          bestCampaign = camp;
          break;
        }
        if (vert.includes("restaurant") && campName.includes("restaurant")) { bestCampaign = camp; break; }
        if ((vert.includes("medical") || vert.includes("dental") || vert.includes("healthcare")) && campName.includes("medical")) { bestCampaign = camp; break; }
        if ((vert.includes("retail") || vert.includes("ecommerce")) && campName.includes("retail")) { bestCampaign = camp; break; }
        if ((vert.includes("salon") || vert.includes("spa") || vert.includes("beauty")) && campName.includes("salon")) { bestCampaign = camp; break; }
        if ((vert.includes("auto") || vert.includes("trades")) && campName.includes("auto")) { bestCampaign = camp; break; }
        if ((vert.includes("professional") || vert.includes("legal") || vert.includes("accounting")) && campName.includes("professional")) { bestCampaign = camp; break; }
      }

      if (!bestCampaign) {
        bestCampaign = activeCampaigns.find(c => c.name.includes("Statement Review")) || activeCampaigns[0];
      }

      await storage.updateProspect(Number(prospectId), { status: "campaign_assigned" });

      res.json({ campaignId: bestCampaign?.id, campaignName: bestCampaign?.name, prospectId: prospect.id });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/ai/route-prospects-bulk", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      let { prospectIds } = req.body;
      if (prospectIds !== undefined && !Array.isArray(prospectIds)) {
        return res.status(400).json({ message: "prospectIds must be an array" });
      }

      // Auto-select a batch of unrouted prospects when no explicit selection is
      // provided (e.g. the AI Command Center "Run Now" button has no selection UI).
      if (!prospectIds || prospectIds.length === 0) {
        const rawProspects = await storage.getProspectsByStatus("raw");
        prospectIds = rawProspects.slice(0, 50).map(p => p.id);

        if (prospectIds.length === 0) {
          await storage.createAuditLog({
            action: "prospect_routed",
            entityType: "system",
            entityId: 0,
            details: {
              routed: 0,
              requested: 0,
              actorId: (req as any).user?.id,
              resultState: "no_op_with_reason",
              reason: "No unrouted prospects found to route.",
            },
          }).catch((err: any) => console.error("[AI] Failed to write prospect_routed audit log:", err.message));
          return res.json({ routed: 0, results: [], reason: "No unrouted prospects found to route." });
        }
      }

      const campaigns = await storage.getCampaigns();
      const sdrCampaigns = campaigns.filter(c => c.name.startsWith("SDR-"));
      const results: Array<{ prospectId: number; campaignId: number; campaignName: string }> = [];

      for (const pid of prospectIds.slice(0, 100)) {
        const prospect = await storage.getProspect(Number(pid));
        if (!prospect) continue;

        const vert = (prospect.vertical || "").toLowerCase();
        let matched = sdrCampaigns.find(c => {
          const name = c.name.toLowerCase();
          const verts = (c.targetVerticals || []).join(" ").toLowerCase();
          return verts.includes(vert) || name.includes(vert);
        });
        if (!matched) matched = sdrCampaigns.find(c => c.name.includes("Statement Review")) || sdrCampaigns[0];

        if (matched) {
          await storage.updateProspect(Number(pid), { status: "campaign_assigned" });
          results.push({ prospectId: prospect.id, campaignId: matched.id, campaignName: matched.name });
        }
      }

      const noOpReason = results.length === 0
        ? (sdrCampaigns.length === 0
          ? "No active SDR campaigns exist to route prospects into."
          : "None of the provided prospect IDs matched a valid, routable prospect.")
        : undefined;

      await storage.createAuditLog({
        action: "prospect_routed",
        entityType: "system",
        entityId: 0,
        details: {
          routed: results.length,
          requested: prospectIds.length,
          actorId: (req as any).user?.id,
          resultState: results.length > 0 ? (results.length < prospectIds.length ? "partial_success" : "success") : "no_op_with_reason",
          reason: noOpReason,
        },
      }).catch((err: any) => console.error("[AI] Failed to write prospect_routed audit log:", err.message));

      res.json({ routed: results.length, results, reason: noOpReason });
    } catch (err: any) {
      serverError(res, err);
    }
  });

}
