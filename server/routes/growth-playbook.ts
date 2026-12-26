import type { Express } from "express";
import { sql } from "drizzle-orm";
import { playbookValueSchema, type PlaybookEntry } from "@shared/growth-playbook";
import { requireRole } from "../replit_integrations/auth";
import { db } from "../db";
import { serverError } from "../utils/server-error";

const COLUMNS = sql`e.key, e.value, e.version, e.updated_at AS "updatedAt",
  (SELECT coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email) FROM users u WHERE u.id = e.updated_by) AS "updatedByName"`;

/** The growth playbook's checks, weekly numbers and reviews, shared by everyone who can open the page. */
export function registerGrowthPlaybookRoutes(app: Express) {
  app.get("/api/growth-playbook", requireRole("admin", "manager"), async (_req, res) => {
    try {
      const { rows } = await db.execute(sql`SELECT ${COLUMNS} FROM growth_playbook_entries e ORDER BY e.key`);
      res.json({ entries: rows as unknown as PlaybookEntry[] });
    } catch (err) {
      serverError(res, err);
    }
  });

  /** Saves one item. `version` is the one the person was looking at (0 for a new item), so a save never hides someone else's. */
  app.put("/api/growth-playbook/:key", requireRole("admin", "manager"), async (req, res) => {
    try {
      const key = String(req.params.key);
      const schema = playbookValueSchema(key);
      if (!schema) return res.status(400).json({ message: "This item is not part of the growth playbook." });
      const value = schema.safeParse(req.body?.value);
      const version = req.body?.version;
      if (!value.success || !Number.isSafeInteger(version) || version < 0) return res.status(400).json({ message: "Check the values, then save again." });
      const userId = (req.user as any).id;
      const saved = version === 0
        ? await db.execute(sql`INSERT INTO growth_playbook_entries AS e (key, value, updated_by) VALUES (${key}, ${JSON.stringify(value.data)}::jsonb, ${userId})
            ON CONFLICT (key) DO NOTHING RETURNING ${COLUMNS}`)
        : await db.execute(sql`UPDATE growth_playbook_entries e SET value = ${JSON.stringify(value.data)}::jsonb, version = e.version + 1, updated_by = ${userId}, updated_at = now()
            WHERE e.key = ${key} AND e.version = ${version} RETURNING ${COLUMNS}`);
      if (saved.rows[0]) return res.json(saved.rows[0]);
      const { rows: [current] } = await db.execute(sql`SELECT ${COLUMNS} FROM growth_playbook_entries e WHERE e.key = ${key}`);
      res.status(409).json({ code: "CHANGED", current: current ?? null, message: "Someone else saved this item after you opened it. Their version is now shown." });
    } catch (err) {
      serverError(res, err);
    }
  });
}
