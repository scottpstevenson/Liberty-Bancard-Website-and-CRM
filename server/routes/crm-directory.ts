import type { Express } from "express";
import { pool } from "../db";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { directoryPage, directoryFilters, saveDirectory } from "../services/crm-directory";

export function registerDirectory(app: Express) {
  const path = "/api/admin/crm-directory";
  app.get(path, isDashboardUser, requireRole("admin"), async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const { view = "priority", page = "0" } = req.query;
    if (typeof view !== "string" || !Object.hasOwn(directoryFilters, view)
      || typeof page !== "string" || !/^\d{1,6}$/.test(page)) {
      return res.status(400).json({ message: "Invalid directory query" });
    }
    try {
      const {rows:[data]} = await pool.query(directoryPage(view as keyof typeof directoryFilters), [Number(page)*25]);
      res.json(data);
    } catch (error: any) {
      if (error.code === "42P01" && error.message.includes("crm_directory_v1")) return res.json({saved:null,items:[]});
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
