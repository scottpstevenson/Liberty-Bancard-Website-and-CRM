import {searchPreviewFacts} from '../services/search-preview';
import {z} from "zod";
import {searchWorkspaceEntities} from "../services/workspace-search-entities";
import {WorkCommandError} from "../services/work-item-command";
import { registerLibertyMcp } from "./liberty-mcp";
import type { Express } from "express";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { closeSpellings } from "../services/search-match";
import { searchWorkspace,workspaceQuery } from "../services/workspace-search";
import { COMPANY_SEARCH_MAX_LIMIT, searchCompanies } from "../services/company-authority";
import { searchRequests } from "../services/workspace-search-requests";
import { formatPhone } from "@shared/crm-format";
import { bindWorkActor } from "../services/work-item-command";
import { serverError } from "../utils/server-error";



const searchTypes = ["shared record", "company", "contact", "deal", "request", "ticket", "task", "prospect", "location", "conversation", "mid"] as const;
type SearchType = (typeof searchTypes)[number];
const QUICK_LIMIT = 5, SEE_ALL_LIMIT = 50;
/** "needs_info" reads as "Needs info". */
const label = (code: string | null | undefined) => { const text = code?.replaceAll("_", " ").trim(); return text ? text[0].toUpperCase() + text.slice(1) : null; };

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
  // Without `type`: the best five of every type. With `type`: "See all" for that one type, under the same access rules.
  app.get("/api/search", isDashboardUser, async (req, res) => {
    res.set("Cache-Control","no-store");
    try {
      if(req.query.q!==undefined&&typeof req.query.q!=="string")return res.status(400).json({message:"Use a single search query."});
      const only=req.query.type===undefined?undefined:z.enum(searchTypes).safeParse(req.query.type);
      if(only&&!only.success)return res.status(400).json({message:"That search type is not available."});
      const rawQuery=(typeof req.query.q==="string"?req.query.q:"").trim();
      const q=rawQuery.toLowerCase();
      if (!q || (q.length < 2 && !/^[1-9]\d*$/.test(q))) return res.json({ results: [], more: [] });

      const user = req.user as any;
      const role = user?.role;
      const isPrivileged = role === "admin" || role === "manager";
      if (!isPrivileged && (role !== "agent" || typeof user.email !== "string" || !user.email.trim())) {
        return res.json({ results: [], more: [] });
      }
      if(q.length>250)return res.status(400).json({message:"Use a shorter search."});
      const type=only?.data, shown=type?SEE_ALL_LIMIT:QUICK_LIMIT;
      // One more than shown tells the page whether there is more, without counting every match.
      const limit=shown+1, types=type?[type]:searchTypes, wants=(name:SearchType)=>!type||type===name;
      let [{contacts,deals,tickets,tasks:allTasks,prospects},companies,entities,requests,shares]=await Promise.all([
        searchWorkspace(user,{q},true,limit,types),
        wants("company")?searchCompanies(bindWorkActor(user),{q,limit:COMPANY_SEARCH_MAX_LIMIT}):null,
        ["location","conversation","mid"].some(name=>types.includes(name as SearchType))?searchWorkspaceEntities(bindWorkActor(user),rawQuery,undefined,{limit,types}):[],
        wants("request")?searchRequests(user,q,limit):[],
        wants("shared record")?import("./collaboration").then(({searchShares})=>searchShares(bindWorkActor(user),q)):[],
      ]);
      // Nothing at all: look again for people and deals whose names are one letter away from what was typed.
      let close=false;
      if(closeSpellings(q)&&(!type||type==="contact"||type==="deal")&&![contacts,deals,tickets,allTasks,prospects,companies?.items??[],entities,requests,shares].some(found=>found.length)){
        ({contacts,deals}=await searchWorkspace(user,{q},true,limit,type?[type]:["contact","deal"],true));
        close=contacts.length+deals.length>0;
      }
      const results: Array<{ type: string; id: number|string; title: string; subtitle: string; href: string;ownerName?:string|null;lastAction?:{label:string;at:string|null} }> = [];
      const add=(name:SearchType,id:number|string,title:string,preview:ReturnType<typeof searchPreviewFacts>,about:Array<string|null|undefined>,href:string)=>
        results.push({type:name,id,title,...preview,subtitle:[...about,preview.summary].filter(Boolean).join(' · '),href});

      for(const share of shares)
        add("shared record",Number(share.id),String(share.label),searchPreviewFacts(typeof share.owner==='string'&&!share.owner.includes('@')?share.owner:null,true,'Sharing granted',share.grantedAt as string),['Shared with me'],"/dashboard/shared?grantId="+share.id);
      // The company service sorts by name, so put an exact name first here.
      const companyRank=(c:{legalName:string;dba:string|null;id:number})=>[c.legalName,c.dba,String(c.id)].some(v=>v?.trim().toLowerCase()===q)?0:c.legalName.toLowerCase().startsWith(q)?1:2;
      for (const company of (companies?.items??[]).map(c=>({...c,rank:companyRank(c)})).sort((a,b)=>a.rank-b.rank).slice(0,limit))
        add("company",company.id,company.legalName,searchPreviewFacts(company.workspaceSteward,!!company.workspaceSteward,'Opportunity updated',company.lastActionAt),
          [company.dba?`DBA ${company.dba}`:null,company.latestOpportunityStage?`Latest opportunity ${company.latestOpportunityStage}`:null],'/dashboard/companies/'+company.id);
      for(const c of contacts)
        add("contact",c.id,[c.firstName,c.lastName].filter(Boolean).join(' ')||c.companyName||c.email||'Unnamed contact',searchPreviewFacts(c.ownerName,c.hasOwner,'Contact updated',c.lastActionAt),[c.companyName||c.email||(c.phone&&formatPhone(c.phone))],`/dashboard/contacts/${c.id}`);
      for(const d of deals)
        add("deal",d.id,d.name||d.business||`Deal #${d.id}`,searchPreviewFacts(d.ownerName,d.hasOwner,'Opportunity updated',d.lastActionAt),[d.name&&d.business!==d.name?d.business:null,d.stage,label(d.offerPath||d.pipeline)],`/dashboard/pipeline?id=${d.id}`);
      for(const r of requests)
        add("request",`${r.kind}:${r.id}`,r.name||r.person||'Unnamed request',searchPreviewFacts(null,!!r.owner,'Received',r.receivedAt),[r.name&&r.person?r.person:null,label(r.sourceType),`Reference ${r.reference}`],r.href);
      for(const t of tickets)
        add("ticket",t.id,t.subject,searchPreviewFacts(t.ownerName,t.hasOwner,'Ticket updated',t.lastActionAt),[label(t.status),label(t.category)||'General'],`/dashboard/tickets?id=${t.id}`);
      for(const t of allTasks)
        add("task",t.id,t.title,searchPreviewFacts(t.ownerName,t.hasOwner,'Task action recorded',t.lastActionAt),[label(t.status||'pending')],taskSelectionHref(t.id));
      for(const p of prospects)
        add("prospect",p.id,p.companyName||"Unnamed lead",searchPreviewFacts(null,false,'Lead updated',p.lastActionAt),[label(p.vertical),label(p.score)],`/dashboard/prospects?leadSearch=${encodeURIComponent(p.companyName||rawQuery)}`);
      results.push(...entities as typeof results);

      const kept:typeof results=[],counts=new Map<string,number>();
      for(const row of results){const n=(counts.get(row.type)??0)+1;counts.set(row.type,n);if(n<=shown)kept.push(row);}
      // A type holding exactly what was typed (a name, or a request reference) comes before the others.
      const named=new Set(results.filter(row=>row.title.toLowerCase()===q||(row.type!=="mid"&&String(row.id)===q)).map(row=>row.type));
      if(requests.some(r=>r.reference.toLowerCase()===q.replace(/^#/,"")))named.add("request");
      kept.sort((a,b)=>Number(named.has(b.type))-Number(named.has(a.type)));
      const more=[...counts].filter(([name,n])=>n>shown||(name==="company"&&!!companies?.nextCursor)).map(([name])=>name);
      res.json({results:kept,more,close,coverage:{perTypeLimit:shown,note:type
        ?more.length?`Showing the best ${shown}. Add a word to narrow the list.`:null
        :"Searches people, companies, deals, requests, leads, saved messages, site chats and work."}});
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
