import {coverageQuery, importScreen} from "../services/merchant-coverage";
import { merchantSavedAt, merchantSummary, merchantPage, merchantQueues } from "../services/merchant-opportunities";
import type { Express } from "express";
import { pool } from "../db";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { directoryPage, directoryFilters, saveDirectory } from "../services/crm-directory";
import {directoryFreshness} from "../services/communications/directory-refresh";
import type {PoolClient} from "pg";

// Details, totals and freshness must describe one committed generation, including across a concurrent refresh.
async function readSnapshot<T>(read:(client:PoolClient)=>Promise<T>) {
  const client=await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const data=await read(client);
    const freshness=await directoryFreshness(client);
    await client.query("COMMIT");
    return {...data,freshness};
  } catch(error) {await client.query("ROLLBACK");throw error;}
  finally {client.release();}
}

/** Totals change only when the scores are rebuilt, so they are counted once per saved_at instead of on every page or filter. */
let merchantTotals: { saved: string; groups: Promise<any[]> } | null = null;
async function merchantGroups(client:PoolClient): Promise<any[]> {
  const saved: string | undefined = (await client.query(merchantSavedAt)).rows[0]?.saved;
  if (!saved) return [];
  if (merchantTotals?.saved !== saved) {
    const entry = { saved, groups: client.query(`select json_agg(g) as groups from (${merchantSummary}) g`).then(r => r.rows[0].groups ?? []) };
    merchantTotals = entry;
    entry.groups.catch(() => { if (merchantTotals === entry) merchantTotals = null; });
  }
  return merchantTotals!.groups;
}

export function registerDirectory(app: Express) {
  const path = "/api/admin/crm-directory";
  app.get(path+"/email-coverage",isDashboardUser,requireRole("admin"),async (_req,res)=>{
    res.set("Cache-Control","private, no-store");
    try {res.json((await pool.query(coverageQuery)).rows[0]);}
    catch {res.status(500).json({message:"Could not load email coverage"});}
  });
  app.post(path+"/email-coverage",isDashboardUser,requireRole("admin"),async (req,res)=>{
    try {res.json(await importScreen(pool,req.body?.archive));}
    catch {res.status(409).json({message:"Screening was not confirmed. Check the file and current cohort."});}
  });
  app.get(path+"/merchants", isDashboardUser, requireRole("admin"), async (req,res)=>{
    res.set("Cache-Control","private, no-store");
    const {queue="ranked",industry="",region="",search="",page="0"}=req.query;
    if(typeof queue!=="string" || !Object.hasOwn(merchantQueues,queue)
      || typeof page!=="string" || !/^\d{1,5}$/.test(page)
      || [industry,region,search].some(v=>typeof v!=="string" || v.length>100)) {
      return res.status(400).json({message:"Invalid merchant filters"});
    }
    try {
      const data=await readSnapshot(async client=>{
        if(!(await directoryFreshness(client)).definitionCurrent) return {ready:false,groups:[],items:[]};
        const groups=await merchantGroups(client);
        const {rows:[row]}=await client.query(`select json_agg(item) as items from (${merchantPage(queue as keyof typeof merchantQueues)}) item`,[industry,region,search,Number(page)*50]);
        return {ready:true,groups,items:row.items??[]};
      });
      res.json(data);
    } catch(error:any) {
      if(error.code==="42P01" && error.message.includes("merchant_opportunities_v2"))
        return res.json({ready:false,groups:[],items:[],freshness:await directoryFreshness(pool)});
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
      const data=await readSnapshot(async client=>{
        const {rows:[availability]}=await client.query(`select to_regclass('public.crm_affiliations_v1') is not null available,
          exists(select 1 from pg_attribute where attrelid=to_regclass('public.crm_directory_v2')
            and attname='direct_business_id' and not attisdropped) modern`);
        const {rows:[row]}=await client.query(directoryPage(view as keyof typeof directoryFilters,availability.available,availability.available&&availability.modern),[Number(page)*25]);
        return row;
      });
      res.json({...data,saved:data.saved??data.freshness.savedAt});
    } catch (error: any) {
      if (error.code === "42P01" && error.message.includes("crm_directory_v2")) return res.json({saved:null,items:[],freshness:await directoryFreshness(pool)});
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
