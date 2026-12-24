import { merchantSavedAt, merchantSummary, merchantPage, merchantQueues } from "../services/merchant-opportunities";
import type { Express } from "express";
import { pool } from "../db";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { directoryPage, directoryFilters, saveDirectory } from "../services/crm-directory";

/** Totals change only when the scores are rebuilt, so they are counted once per saved_at instead of on every page or filter. */
let merchantTotals: { saved: string; groups: Promise<any[]> } | null = null;
async function merchantGroups(): Promise<any[]> {
  const saved: string | undefined = (await pool.query(merchantSavedAt)).rows[0]?.saved;
  if (!saved) return [];
  if (merchantTotals?.saved !== saved) {
    const entry = { saved, groups: pool.query(`select json_agg(g) as groups from (${merchantSummary}) g`).then(r => r.rows[0].groups ?? []) };
    merchantTotals = entry;
    entry.groups.catch(() => { if (merchantTotals === entry) merchantTotals = null; });
  }
  return merchantTotals!.groups;
}

export function registerDirectory(app: Express) {
  const path = "/api/admin/crm-directory";
  app.get(path+"/merchants", isDashboardUser, requireRole("admin"), async (req,res)=>{
    res.set("Cache-Control","private, no-store");
    const {queue="ranked",industry="",region="",search="",page="0"}=req.query;
    if(typeof queue!=="string" || !Object.hasOwn(merchantQueues,queue)
      || typeof page!=="string" || !/^\d{1,5}$/.test(page)
      || [industry,region,search].some(v=>typeof v!=="string" || v.length>100)) {
      return res.status(400).json({message:"Invalid merchant filters"});
    }
    try {
      const [groups, {rows:[data]}] = await Promise.all([
        merchantGroups(),
        pool.query(`select json_agg(item) as items from (${merchantPage(queue as keyof typeof merchantQueues)}) item`,[industry,region,search,Number(page)*50]),
      ]);
      res.json({ready:true,groups,items:data.items??[]});
    } catch(error:any) {
      if(error.code==="42P01" && error.message.includes("merchant_opportunities_v2"))
        return res.json({ready:false,groups:[],items:[]});
      console.error("Merchant inventory error",error.code);
      res.status(500).json({message:"Could not load merchant inventory"});
    }
  });
  app.get(path, isDashboardUser, requireRole("admin"), async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const { view = "priority", page = "0" } = req.query;
    if (typeof view !== "string" || !Object.hasOwn(directoryFilters, view)
      || typeof page !== "string" || !/^\d{1,6}$/.test(page)) {
      return res.status(400).json({ message: "Invalid directory query" });
    }
    try {
      // A directory may predate the first successful affiliation refresh.
      const load = (withAffiliations: boolean) =>
        pool.query(directoryPage(view as keyof typeof directoryFilters, withAffiliations), [Number(page)*25]);
      const {rows:[data]} = await load(true).catch(error => {
        if (error.code === "42P01" && error.message.includes("crm_affiliations_v1")) return load(false);
        throw error;
      });
      res.json(data);
    } catch (error: any) {
      if (error.code === "42P01" && error.message.includes("crm_directory_v2")) return res.json({saved:null,items:[]});
      res.status(500).json({message:"Directory unavailable"});
    }
  });
  app.post(path+"/refresh", isDashboardUser, requireRole("admin"), async (req,res) => {
    if (req.body?.action !== "refresh-directory-v1" || !req.is("application/json")) return res.sendStatus(400);
    try {
      if (!await saveDirectory(pool)) return res.status(409).json({message:"Refresh in progress"});
      res.json({saved:true});
    } catch (error: any) {
      console.error("CRM directory refresh failed",error.code,error.position);
      res.status(500).json({message:"Refresh failed. Previous snapshot preserved.",code:error.code});
    }
  });
}
