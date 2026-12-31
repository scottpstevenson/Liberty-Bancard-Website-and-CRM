import { detectColumnMap } from "../services/statement-columns";
import { createHash } from "node:crypto";
import type { Express } from "express";
import { z } from "zod";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { db } from "../db";
import { uploadCsv } from "./helpers";
import { parse } from "csv-parse/sync";
import { auditLogs } from "@shared/schema";
import { sendGhlInternalNotification } from "../services/ghl";
import { sql, eq, inArray, isNotNull } from "drizzle-orm";
import { serverError } from "../utils/server-error";
import { applyPercentToMinor, minorToCurrency, parseCurrencyToMinor } from "../services/money";
import { readResidualGroupScope, readUncountedLines } from "../services/revenue-read-authority";
import { registerStatementMid, readStatementMidOwner } from "../services/merchant-mid-service";
import { countedResidual, earlierOverlaps, lockStatementMonth, overlapQuestion, overlappingStatements, readOverlapAnswer, recordOverlapChoice, undecidedStatements } from "../services/statement-overlap";
import {projectPayoutLedger} from "../services/payout-ledger-projection";


/** Postgres 42P10: the unique rule named by ON CONFLICT is not in this database (see migration 0476). */
function missingUniqueRule(err: any): boolean {
  return (err?.code ?? err?.cause?.code) === "42P10";
}
const OWN_PAYOUT = { code: "OWN_PAYOUT", message: "You cannot approve or pay your own payout. Ask another admin or manager to do it." };
/** Yours as the agent, as the named partner user, or through a partner organization that carries your email. */
async function isOwnPayout(payout: { agentUserId: string; partnerUserId: string | null; partnerOrgId: number | null }, user: { id: string; email?: string | null }) {
  if (payout.agentUserId === user.id || payout.partnerUserId === user.id) return true;
  const email = user.email?.trim().toLowerCase();
  if (!payout.partnerOrgId || !email) return false;
  const found = await db.execute(sql`SELECT 1 FROM partner_organizations o WHERE o.id=${payout.partnerOrgId} AND (lower(btrim(o.email))=${email}
    OR EXISTS(SELECT 1 FROM partner_org_users u WHERE u.partner_org_id=o.id AND lower(btrim(u.email))=${email})
    OR EXISTS(SELECT 1 FROM partners p WHERE p.id=o.partner_id AND lower(btrim(p.email))=${email}))`);
  return found.rows.length > 0;
}
const MISSING_RULE = { code: "DATABASE_RULE_MISSING", message: "Something is missing on our side, so nothing was saved. Tell an admin that the statement and payout rules need checking." };

function parseNum(v: any): number {
  if (v === null || v === undefined || v === "") return 0;
  const s = String(v).replace(/[$,\s]/g, "");
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

/** A money cell from a statement file: null when it is blank or not a plain amount, never 0. */
function statementMoney(v: unknown): bigint | null {
  try { return parseCurrencyToMinor(v == null ? null : String(v)); } catch { return null; }
}

/** Sum of a column, or null when any line has no amount (a partial sum would look complete). */
function sumOrNull(values: (bigint | null)[]): string | null {
  if (!values.length || values.some(v => v === null)) return null;
  return minorToCurrency((values as bigint[]).reduce((a, b) => a + b, 0n));
}

/** Compares a statement amount with what the CRM expected. Unknown on either side means nothing to compare. */
function compareResidual(net: bigint | null, expected: bigint | null, thresholdPct: number, thresholdAmtMinor: bigint) {
  if (net === null || expected === null) return { variance: null, variancePct: null, varianceStatus: "in_range" };
  const variance = net - expected, abs = variance < 0n ? -variance : variance;
  const variancePct = percentFromMinor(variance, expected);
  const outside = (expected !== 0n && Math.abs(variancePct) > thresholdPct) || abs > thresholdAmtMinor;
  return { variance, variancePct, varianceStatus: !outside ? "in_range" : variance < 0n ? "under" : "over" };
}
const moneyText = (v: bigint | null) => v === null ? null : minorToCurrency(v);

function parseMoneyMinor(v: unknown): bigint {
  if (v === null || v === undefined || String(v).trim() === "") return 0n;
  return parseCurrencyToMinor(String(v));
}

// This is a percentage display/rule value, never a currency operation.
function percentFromMinor(numerator: bigint, denominator: bigint): number {
  if (denominator === 0n) return 0;
  return Number((numerator * 10_000n) / denominator) / 100;
}

function parseFileBuffer(buffer: Buffer): Record<string, string>[] {
  const records = parse(buffer, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  }) as Record<string, string>[];
  return records;
}

export function registerResidualsRoutes(app: Express) {
  // CRO-02 observation moved to the CRO02_OBSERVATION BullMQ job — not on HTTP requests.
  app.post("/api/residuals/import", requireRole("admin", "manager"), uploadCsv.single("file"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin" && user?.role !== "manager") {
        return res.status(403).json({ message: "Admin or manager role required" });
      }
      if (!req.file) {
        return res.status(400).json({ message: "Choose a CSV file first." });
      }

      const { month, varianceThresholdPct, varianceThresholdAmt } = req.body;
      const currency = String(req.body.currency ?? "").trim() || null;
      if (currency !== null && currency !== "USD") {
        return res.status(400).json({ message: "Choose US dollars, or say that you are not sure." });
      }
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month ?? ""))) {
        return res.status(400).json({ message: "Choose the statement month." });
      }

      const thresholdPct = String(varianceThresholdPct ?? "").trim() ? parseNum(varianceThresholdPct) : 5;
      const configuredThresholdAmtMinor = parseMoneyMinor(varianceThresholdAmt || "50");
      const thresholdAmtDecimal = minorToCurrency(configuredThresholdAmtMinor);

      let records: Record<string, string>[];
      try { records = parseFileBuffer(req.file.buffer); }
      catch { return res.status(400).json({ message: "This file could not be read as a CSV. Export the statement as CSV and try again." }); }
      if (records.length === 0) {
        return res.status(400).json({ message: "This file has no lines under its heading row." });
      }

      const headers = Object.keys(records[0]);
      const colMap = detectColumnMap(headers);
      const missing = [!colMap.mid && "MID", !colMap.grossResidual && !colMap.netResidual && "residual"].filter(Boolean);
      if (missing.length) {
        return res.status(400).json({ message: `No ${missing.join(" or ")} heading was found in this file, so nothing was imported. The first row needs a MID heading and a gross or net residual heading.` });
      }
      const midsInFile = records.map(r => (r[colMap.mid] || "").trim()).filter(Boolean);
      if (!midsInFile.length) {
        return res.status(400).json({ message: `Every line is missing its MID, so nothing was imported.` });
      }
      // Only one line per account and statement can be counted when the statement is confirmed.
      const repeated = [...new Set(midsInFile.filter((m, i) => midsInFile.findIndex(x => x.toLowerCase() === m.toLowerCase()) !== i))];
      if (repeated.length) {
        return res.status(400).json({ message: `MID ${repeated.slice(0, 3).join(", ")}${repeated.length > 3 ? ` and ${repeated.length - 3} more` : ""} appears on more than one line. Combine those lines into one per MID, then import again.` });
      }

      // Statements imported before fingerprints were stored are compared by month, file name, lines and net total.
      const fileSha256 = createHash("sha256").update(req.file.buffer).digest("hex");
      if (String(req.body.uploadAgain ?? "") !== "true") {
        const netTotal = sumOrNull(records.filter(r => (r[colMap.mid] || "").trim()).map(r => statementMoney(r[colMap.netResidual || colMap.grossResidual])));
        const { rows: [same] } = await db.execute(sql`
          SELECT id, month, file_name AS "fileName", status, created_at AS "createdAt" FROM residual_imports
          WHERE file_sha256 = ${fileSha256}
            OR (file_sha256 IS NULL AND month = ${month} AND file_name = ${req.file.originalname}
              AND total_rows = ${midsInFile.length} AND total_net_residual IS NOT DISTINCT FROM ${netTotal}::text)
          ORDER BY (month = ${month}) DESC, id DESC LIMIT 1`);
        if (same) {
          return res.status(409).json({ code: "SAME_FILE", statement: same,
            message: `This file was already uploaded as "${same.fileName}" for ${same.month}. Uploading it again can count the same amounts twice.` });
        }
      }

      const { merchantProfiles, merchantResiduals, deals, agentMerchants, companies, merchantMids } = await import("@shared/schema");

      const [allProfiles, allMerchants, allDeals, allAgentMerchants, allCompanies, registeredMids] = await Promise.all([
        db.select().from(merchantProfiles),
        db.select().from(merchantResiduals).where(countedResidual),
        db.select().from(deals),
        db.select().from(agentMerchants),
        db.select().from(companies),
        db.select({ mid: merchantMids.mid, dealId: merchantMids.dealId }).from(merchantMids).where(isNotNull(merchantMids.dealId)),
      ]);
      // MIDs added on a merchant's record. Without this they showed as "needs a match".
      const midToRegisteredDeal = new Map(registeredMids.map(m => [m.mid.trim().toLowerCase(), m.dealId]));

      const dealMap = new Map<number, typeof allDeals[0]>();
      for (const d of allDeals) {
        dealMap.set(d.id, d);
      }

      // dealId -> agentMerchant record for agent attribution on deals without residual history
      const dealToAgentMerchant = new Map<number, typeof allAgentMerchants[0]>();
      for (const am of allAgentMerchants) {
        dealToAgentMerchant.set(am.dealId, am);
      }

      // companyId -> company for merchant name lookups
      const companyMap = new Map<number, typeof allCompanies[0]>();
      for (const c of allCompanies) {
        companyMap.set(c.id, c);
      }

      const midToProfile = new Map<string, typeof allProfiles[0]>();
      for (const p of allProfiles) {
        if (p.merchantMid) midToProfile.set(p.merchantMid.trim().toLowerCase(), p);
      }

      const midToResidual = new Map<string, typeof allMerchants[0][]>();
      for (const r of allMerchants) {
        if (r.merchantMid) {
          const key = r.merchantMid.trim().toLowerCase();
          if (!midToResidual.has(key)) midToResidual.set(key, []);
          midToResidual.get(key)!.push(r);
        }
      }

      // Index deals and agentMerchants by MID for direct matches when there
      // is no merchantProfile or residual history yet.
      const midToDeal = new Map<string, typeof allDeals[0]>();
      for (const d of allDeals) {
        if (d.mid) midToDeal.set(d.mid.trim().toLowerCase(), d);
      }

      const midToAgentMerchant = new Map<string, typeof allAgentMerchants[0]>();
      for (const am of allAgentMerchants) {
        if (am.mid) midToAgentMerchant.set(am.mid.trim().toLowerCase(), am);
      }

      const importRecord = await storage.createResidualImport({
        month,
        fileName: req.file.originalname,
        status: "pending",
        importedBy: user.id || user.email || "admin",
        totalRows: 0,
        matchedRows: 0,
        unmatchedRows: 0,
        flaggedRows: 0,
        totalGrossResidual: null,
        totalNetResidual: null,
        totalVariance: null,
        varianceThresholdPct: thresholdPct,
        varianceThresholdAmtDecimal: thresholdAmtDecimal,
        currency,
        fileSha256,
      });

      const rowsToInsert: import("@shared/schema").InsertResidualImportRow[] = [];
      let matched = 0;
      let unmatched = 0;
      let flagged = 0;
      const thresholdAmtMinor = parseMoneyMinor(thresholdAmtDecimal);

      for (const record of records) {
        const mid = colMap.mid ? (record[colMap.mid] || "").trim() : "";
        if (!mid) continue;

        const merchantName = colMap.merchantName ? record[colMap.merchantName] || "" : "";
        // Financial cells are strict: a blank or malformed cell stays unknown.
        const volume = colMap.volume ? statementMoney(record[colMap.volume]) : null;
        const grossResidual = colMap.grossResidual ? statementMoney(record[colMap.grossResidual]) : null;
        const netResidual = colMap.netResidual ? statementMoney(record[colMap.netResidual]) : grossResidual;

        // Parse transactions and processing cost from the file if available.
        // Absent or empty cells produce null.  Any cell that cannot be
        // interpreted as a complete valid number also produces null — we never
        // fabricate a count or cost from a prefix of a malformed value.

        // Transactions: must be a whole integer after stripping commas/spaces.
        // "12abc", "12.9", "N/A", "" → null.  "1,234" → 1234.
        const parsedTransactions: number | null = (() => {
          const rawTxn = colMap.transactions ? record[colMap.transactions] : undefined;
          if (rawTxn === undefined || rawTxn === null) return null;
          const trimmed = String(rawTxn).trim();
          if (trimmed === "") return null;
          const stripped = trimmed.replace(/[,\s]/g, "");
          // Accept only a complete signed integer — no decimal point, no trailing text.
          if (!/^-?\d+$/.test(stripped)) return null;
          const n = Number(stripped);
          return isFinite(n) ? n : null;
        })();

        // Processing cost: must be a complete decimal currency value after
        // normalising accounting-negative parentheses and stripping $, commas.
        // "123abc", "N/A", "1.2.3" → null.  "(123.45)" → "-123.45".
        const parsedProcessingCost: string | null = (() => {
          const rawCost = colMap.processingCost ? record[colMap.processingCost] : undefined;
          if (rawCost === undefined || rawCost === null) return null;
          const trimmed = String(rawCost).trim();
          if (trimmed === "") return null;
          // Normalise accounting-negative parentheses: (123.45) → -123.45
          const normalised = /^\([\d,.\s]+\)$/.test(trimmed)
            ? "-" + trimmed.slice(1, -1)
            : trimmed;
          const stripped = normalised.replace(/[$,\s]/g, "");
          // Accept only a complete signed decimal — no trailing text, no exponent form.
          if (!/^-?\d+(\.\d+)?$/.test(stripped)) return null;
          try {
            return minorToCurrency(parseCurrencyToMinor(stripped));
          } catch {
            return null;
          }
        })();

        const midKey = mid.toLowerCase();
        const matchedProfile = midToProfile.get(midKey);
        const matchedResiduals = midToResidual.get(midKey) || [];
        const latestResidual = matchedResiduals.sort((a, b) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        )[0];
        const matchedDeal = midToDeal.get(midKey);
        const matchedAgentMerchant = midToAgentMerchant.get(midKey);

        const registeredDealId = midToRegisteredDeal.get(midKey) ?? null;
        const isMatched = !!(matchedProfile || latestResidual || matchedDeal || matchedAgentMerchant || registeredDealId);

        // Compute expected residual: prefer deal.estimatedNetProfitMonthly from the
        // linked deal record; fall back to most recent residual history; else unknown.
        let expectedResidual: bigint | null = null;
        const linkedDealId =
          matchedProfile?.dealId ??
          latestResidual?.dealId ??
          matchedDeal?.id ??
          matchedAgentMerchant?.dealId ??
          registeredDealId;
        if (linkedDealId) expectedResidual = statementMoney(dealMap.get(linkedDealId)?.estimatedNetProfitMonthly);
        if (!expectedResidual && latestResidual) {
          expectedResidual = statementMoney(latestResidual.netRevenue) ?? expectedResidual;
        }

        const { variance, variancePct, varianceStatus } = compareResidual(netResidual, isMatched ? expectedResidual : null, thresholdPct, thresholdAmtMinor);
        if (varianceStatus !== "in_range") flagged++;

        // Agent attribution: prefer prior residual, then agentMerchants by deal, then 0
        let agentId: number | null = null;
        let agentName: string | null = null;
        const candidateAgentId = latestResidual?.agentId ??
          (linkedDealId ? dealToAgentMerchant.get(linkedDealId)?.agentId ?? null : null);
        if (candidateAgentId) {
          agentId = candidateAgentId;
          const agent = await storage.getAgent(candidateAgentId);
          if (agent) agentName = `${agent.firstName} ${agent.lastName}`;
        }

        // Merchant name: prefer file value, then company DBA/legal name from linked deal/profile, then MID
        let resolvedMerchantName = merchantName;
        if (!resolvedMerchantName && linkedDealId) {
          const linkedDeal = dealMap.get(linkedDealId);
          if (linkedDeal?.companyId) {
            const company = companyMap.get(linkedDeal.companyId);
            if (company) resolvedMerchantName = company.dba || company.legalName || "";
          }
        }
        if (!resolvedMerchantName && matchedProfile?.companyId) {
          const company = companyMap.get(matchedProfile.companyId);
          if (company) resolvedMerchantName = company.dba || company.legalName || "";
        }

        rowsToInsert.push({
          importId: importRecord.id,
          mid,
          merchantName: resolvedMerchantName || mid,
          volume: moneyText(volume),
          grossResidual: moneyText(grossResidual),
          netResidual: moneyText(netResidual),
          expectedResidual: moneyText(expectedResidual),
          variance: moneyText(variance),
          variancePct: variancePct === null ? null : String(variancePct),
          varianceStatus,
          isMatched,
          matchedDealId: linkedDealId,
          matchedProfileId: matchedProfile?.id ?? null,
          agentId,
          agentName,
          transactions: parsedTransactions,
          processingCost: parsedProcessingCost,
          rawData: record,
        });

        if (isMatched) matched++;
        else unmatched++;
      }

      await storage.createResidualImportRowsBulk(rowsToInsert);

      const updated = await storage.updateResidualImport(importRecord.id, {
        totalRows: rowsToInsert.length,
        matchedRows: matched,
        unmatchedRows: unmatched,
        flaggedRows: flagged,
        totalGrossResidual: sumOrNull(rowsToInsert.map(r => statementMoney(r.grossResidual))),
        totalNetResidual: sumOrNull(rowsToInsert.map(r => statementMoney(r.netResidual))),
        totalVariance: sumOrNull(rowsToInsert.map(r => statementMoney(r.variance)).filter(v => v !== null)),
      });

      res.status(201).json({ ...updated, skippedLines: records.length - rowsToInsert.length });
    } catch (err: any) {
      console.error("[Residuals Import]", err);
      serverError(res, err);
    }
  });

  app.get("/api/residuals/imports", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin" && user?.role !== "manager") {
        return res.status(403).json({ message: "Admin or manager role required" });
      }
      const imports = await storage.getResidualImports();
      const { users } = await import("@shared/schema");
      const ids = [...new Set(imports.map(i => i.importedBy).filter((v): v is string => !!v))];
      const people = ids.length ? await db.select({ id: users.id, first: users.firstName, last: users.lastName, email: users.email }).from(users).where(inArray(users.id, ids)) : [];
      const nameOf = new Map(people.map(p => [p.id, [p.first, p.last].filter(Boolean).join(" ") || p.email]));
      const questions = new Map<number, ReturnType<typeof overlapQuestion>>();
      for (const id of await undecidedStatements(db)) {
        const statement = imports.find(i => i.id === id);
        if (statement) questions.set(id, overlapQuestion(await earlierOverlaps(db, statement)));
      }
      res.json(imports.map(i => ({ ...i, overlapQuestion: questions.get(i.id) ?? null, importedByName: i.importedBy ? nameOf.get(i.importedBy) ?? (i.importedBy.includes("@") ? i.importedBy : null) : null })));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  /** Records the chosen statements as US dollars, or takes that mark off again (currency: null). Every change is in the audit log. */
  app.post("/api/residuals/imports/currency", requireRole("admin", "manager"), async (req, res) => {
    try {
      const ids = req.body?.ids;
      if ((req.body?.currency !== "USD" && req.body?.currency !== null) || !Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
        return res.status(400).json({ message: "Choose the statements that are in US dollars." });
      }
      const user = req.user as any, currency: "USD" | null = req.body.currency;
      const recorded = await db.transaction(async tx => {
        const { rows } = await tx.execute(sql`UPDATE residual_imports SET currency = ${currency}
          WHERE currency IS DISTINCT FROM ${currency}::text AND id IN (${sql.join(ids.map(id => sql`${id}`), sql`, `)}) RETURNING id`);
        const changed = rows.map(r => Number(r.id));
        if (changed.length) await tx.insert(auditLogs).values({ userId: user.id, actorId: user.id, action: currency ? "statement_currency_recorded" : "statement_currency_removed",
          entityType: "residual_import", details: { currency, ids: changed } });
        return changed;
      });
      res.json({ recorded: recorded.length });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/residuals/imports/:id", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin" && user?.role !== "manager") {
        return res.status(403).json({ message: "Admin or manager role required" });
      }
      const importRecord = await storage.getResidualImport(Number(req.params.id));
      if (!importRecord) return res.status(404).json({ message: "Not found" });
      const rows = await storage.getResidualImportRows(importRecord.id);
      res.json({ ...importRecord, rows });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/residuals/imports/:id/confirm", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin" && user?.role !== "manager") {
        return res.status(403).json({ message: "Admin or manager role required" });
      }

      const importRecord = await storage.getResidualImport(Number(req.params.id));
      if (!importRecord) return res.status(404).json({ message: "Not found" });
      if (importRecord.status === "confirmed") {
        return res.status(400).json({ message: "Import already confirmed" });
      }
      if (importRecord.status !== "pending") return res.status(400).json({ message: "This statement can no longer be confirmed. Import the file again." });

      // The same account in two statements of one month is either corrected or extra money. Ask which.
      const overlaps = await overlappingStatements(db, importRecord);
      const answer = readOverlapAnswer(req.body, overlaps);
      if (overlaps.length && !answer) return res.status(409).json(overlapQuestion(overlaps));

      // ── Compute commissions before entering the lock (reads only, no writes) ──
      const rows = await storage.getResidualImportRows(importRecord.id);
      // An unknown amount must not become a zero commission.
      const withoutAmount = rows.filter(r => r.isMatched && statementMoney(r.netResidual) === null);
      if (withoutAmount.length) {
        return res.status(400).json({ message: `MID ${withoutAmount.slice(0, 3).map(r => r.mid).join(", ")}${withoutAmount.length > 3 ? ` and ${withoutAmount.length - 3} more` : ""} has no residual amount in this file. Correct the file, delete this statement and import it again.` });
      }

      // Cache agent and deal/partnerOrg lookups to avoid redundant DB hits per row
      const agentCache = new Map<number, { commissionSplitPercent: number } | null>();
      const dealCache = new Map<number, { partnerOrgId: number | null } | null>();
      const partnerOrgCache = new Map<number, { commissionRate: number | null } | null>();

      type ResidualPayload = { row: typeof rows[0]; agentCommission: string; partnerCommission: string | null };
      const residualsToInsert: ResidualPayload[] = [];

      for (const row of rows) {
        if (row.isMatched && row.matchedDealId) {
          // --- Agent commission ---
          const net = statementMoney(row.netResidual), gross = statementMoney(row.grossResidual);
          let agentCommission = "0";
          if (row.agentId) {
            if (!agentCache.has(row.agentId)) {
              const agent = await storage.getAgent(row.agentId);
              agentCache.set(row.agentId, agent ? { commissionSplitPercent: agent.commissionSplitPercent ?? 50 } : null);
            }
            const agentData = agentCache.get(row.agentId);
            if (agentData) {
              const computed = applyPercentToMinor(net!, agentData.commissionSplitPercent);
              agentCommission = minorToCurrency(computed > 0n ? computed : 0n);
            }
          }

          // --- Partner org commission ---
          let partnerCommission: string | null = "0";
          if (!dealCache.has(row.matchedDealId)) {
            const deal = await storage.getDeal(row.matchedDealId);
            dealCache.set(row.matchedDealId, deal ? { partnerOrgId: deal.partnerOrgId ?? null } : null);
          }
          const dealData = dealCache.get(row.matchedDealId);
          if (dealData?.partnerOrgId) {
            const orgId = dealData.partnerOrgId;
            if (!partnerOrgCache.has(orgId)) {
              const org = await storage.getPartnerOrg(orgId);
              partnerOrgCache.set(orgId, // A connected partner record without agreed terms has an unknown share, never an assumed one.
                org ? { commissionRate: org.commissionRate ?? (org.partnerId ? null : 10) } : null);
            }
            const orgData = partnerOrgCache.get(orgId);
            if (orgData && (gross === null || orgData.commissionRate === null)) partnerCommission = null;
            else if (orgData) {
              const computed = applyPercentToMinor(gross!, orgData.commissionRate!);
              partnerCommission = minorToCurrency(computed > 0n ? computed : 0n);
            }
          }

          residualsToInsert.push({ row, agentCommission, partnerCommission });
        }
      }

      // ── Serialized, atomic write phase ─────────────────────────────────────────
      // pg_advisory_xact_lock serializes concurrent confirmation requests for this import.
      // It is transaction-scoped: automatically released when the transaction commits or rolls
      // back — no separate unlock call needed, no pool-connection mismatch risk.
      // All writes (residual inserts + status flip) are inside the same transaction, so a
      // partial failure leaves no orphaned rows.
      const { db: dbConn } = await import("../db");
      const userId = user.id || user.email || "admin";

      const confirmed = await dbConn.transaction(async (tx) => {
        // Acquire xact-level advisory lock — blocks until no other tx holds it.
        await tx.execute(lockStatementMonth(importRecord.month));
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${importRecord.id})`);

        // Re-verify status inside the lock (catches the race between initial check and lock).
        const { rows: statusRows } = await tx.execute(sql`
          SELECT status FROM residual_imports WHERE id = ${importRecord.id} FOR UPDATE
        `);
        if ((statusRows[0] as any)?.status === "confirmed") {
          throw Object.assign(new Error("Import already confirmed"), { alreadyConfirmed: true });
        }
        // Another statement may have been confirmed since the question was asked: then the answer was about something else.
        const current = await overlappingStatements(tx, importRecord);
        if (current.map(row => row.id).join() !== overlaps.map(row => row.id).join()) throw Object.assign(new Error("Statements changed"), { overlapsChanged: current });
        if (current.length) await recordOverlapChoice(tx, importRecord, current, answer!, user.id ?? null);

        // Insert residuals idempotently within the transaction.
        // ON CONFLICT DO NOTHING on the (import_id, merchant_mid) partial unique index
        // is the last line of defence against duplicate rows.
        const unlinked: string[] = rows.filter(r => r.isMatched && !r.matchedDealId).map(r => r.mid);
        for (const { row, agentCommission, partnerCommission } of residualsToInsert) {
          // Revenue counts a line only through its registered merchant account, so register it with the confirmation.
          const registeredMid = await registerStatementMid(tx, { dealId: row.matchedDealId!, mid: row.mid, actorId: user.id ?? null, actorEmail: user.email ?? null });
          // Use parsed transactions/cost from the import row; keep NULL when the
          // processor file omitted the column rather than forcing a zero.
          const txnCount: number | null = (row as any).transactions ?? null;
          const procCost: string | null = (row as any).processingCost ?? null;

          await tx.execute(sql`
            INSERT INTO merchant_residuals
              (report_id, import_id, deal_id, contact_id, merchant_mid, merchant_name, month,
               volume, transactions, revenue, cost, net_revenue, agent_id, agent_commission,
               partner_commission, volume_change, revenue_change, flags, created_at)
            VALUES
              (NULL, ${importRecord.id}, ${row.matchedDealId}, NULL, ${registeredMid ?? row.mid}, ${row.merchantName || ""},
               ${importRecord.month}, ${row.volume}, ${txnCount}, ${row.grossResidual}, ${procCost},
               ${row.netResidual}, ${row.agentId || null}, ${agentCommission}, ${partnerCommission},
               NULL, NULL, ${row.varianceStatus !== "in_range" ? sql`ARRAY[${row.varianceStatus ?? "flagged"}]::text[]` : sql`'{}'::text[]`},
               NOW())
            ON CONFLICT (import_id, merchant_mid) WHERE import_id IS NOT NULL DO NOTHING
          `);
        }

        // Conditionally flip status to confirmed (WHERE status = 'pending' as safety net).
        await tx.execute(sql`
          UPDATE residual_imports
          SET status = 'confirmed', confirmed_at = NOW(), confirmed_by = ${userId}
          WHERE id = ${importRecord.id} AND status = 'pending'
        `);

        // Return the updated record from within the transaction.
        const { rows: updatedRows } = await tx.execute(sql`
          SELECT * FROM residual_imports WHERE id = ${importRecord.id}
        `);
        const uncounted = await readUncountedLines(tx, importRecord.id);
        return updatedRows[0] ? { ...updatedRows[0], uncountedMids: [...unlinked, ...uncounted.map((line) => line.mid || line.merchantName || "A line with no account number")] } : null;
      }).catch((err: any) => {
        if (err?.alreadyConfirmed) {
          return { __alreadyConfirmed: true } as const;
        }
        if (err?.overlapsChanged) return { __overlapsChanged: err.overlapsChanged as Awaited<ReturnType<typeof overlappingStatements>> } as const;
        throw err;
      });

      if (confirmed && (confirmed as any).__alreadyConfirmed) {
        return res.status(400).json({ message: "Import already confirmed" });
      }

      if (confirmed && "__overlapsChanged" in confirmed) {
        const now = (confirmed as { __overlapsChanged: Awaited<ReturnType<typeof overlappingStatements>> }).__overlapsChanged;
        return now.length ? res.status(409).json(overlapQuestion(now))
          : res.status(409).json({ code: "STATEMENTS_CHANGED", message: "The statements of this month just changed. Reload the page and confirm again." });
      }

      const flaggedRows = rows.filter(r => r.varianceStatus !== "in_range" && r.isMatched);

      if (flaggedRows.length > 0) {
        const flaggedSummary = flaggedRows.slice(0, 10).map(r =>
          `<tr>
            <td style="padding:4px 8px;border:1px solid #ddd;">${r.mid}</td>
            <td style="padding:4px 8px;border:1px solid #ddd;">${r.merchantName || "—"}</td>
            <td style="padding:4px 8px;border:1px solid #ddd;">$${minorToCurrency(parseMoneyMinor(r.expectedResidual || "0"))}</td>
            <td style="padding:4px 8px;border:1px solid #ddd;">$${minorToCurrency(parseMoneyMinor(r.netResidual || "0"))}</td>
            <td style="padding:4px 8px;border:1px solid #ddd;color:${r.varianceStatus === "under" ? "#dc2626" : "#ea580c"};">
              ${parseMoneyMinor(r.variance || "0") >= 0n ? "+" : ""}$${minorToCurrency(parseMoneyMinor(r.variance || "0"))} (${r.variancePct || "0"}%)
            </td>
            <td style="padding:4px 8px;border:1px solid #ddd;">${r.varianceStatus === "under" ? "Under" : "Over"}</td>
          </tr>`
        ).join("");

        const emailBody = `
          <h2 style="color:#1e3a5f;">Residual Variance Alert — ${importRecord.month}</h2>
          <p>${flaggedRows.length} MID(s) exceeded variance thresholds
            (>${importRecord.varianceThresholdPct}% or >$${importRecord.varianceThresholdAmtDecimal ?? importRecord.varianceThresholdAmt})
            in the <strong>${importRecord.month}</strong> reconciliation
            (<em>${importRecord.fileName}</em>).</p>
          <table style="border-collapse:collapse;width:100%;font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">MID</th>
                <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Merchant</th>
                <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Expected</th>
                <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Actual</th>
                <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Variance</th>
                <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Status</th>
              </tr>
            </thead>
            <tbody>${flaggedSummary}</tbody>
          </table>
          ${flaggedRows.length > 10 ? `<p style="color:#666;font-size:12px;">...and ${flaggedRows.length - 10} more. Log in to review the full reconciliation.</p>` : ""}
          <p style="margin-top:16px;color:#666;font-size:12px;">
            This alert was generated by Liberty Bancard Residual Reconciliation.
          </p>
        `;

        const adminEmail = process.env.ADMIN_EMAIL || "scott@libertybancard.com";

        await Promise.allSettled([
          storage.createNotification({
            channel: "internal",
            recipientId: user.id || "admin",
            title: `Residual Variance Alert — ${importRecord.month}`,
            message: `${flaggedRows.length} MID(s) exceeded variance thresholds in the ${importRecord.month} reconciliation.`,
            type: "warning",
            read: false,
            metadata: { importId: importRecord.id, month: importRecord.month, flaggedCount: flaggedRows.length },
          }),
          sendGhlInternalNotification({
            email: adminEmail,
            subject: `[Liberty Bancard] Residual Variance Alert — ${importRecord.month} (${flaggedRows.length} flagged)`,
            body: emailBody,
          }).catch(err => {
            console.warn("[Residuals] Variance alert email failed:", err.message);
          }),
        ]);
      }

      res.json(confirmed);
    } catch (err: any) {
      console.error("[Residuals Confirm]", err);
      if (missingUniqueRule(err)) return res.status(409).json(MISSING_RULE);
      serverError(res, err);
    }
  });

  /** Says what an already confirmed statement does to an earlier one with the same accounts, when nobody was asked at the time. */
  app.post("/api/residuals/imports/:id/overlap", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any, choice = req.body?.overlap;
      if (choice !== "replace" && choice !== "add") return res.status(400).json({ message: "Say whether this statement replaces the earlier one or adds to it." });
      const statement = await storage.getResidualImport(Number(req.params.id));
      if (!statement) return res.status(404).json({ message: "Not found" });
      const saved = await db.transaction(async (tx) => {
        await tx.execute(lockStatementMonth(statement.month));
        if (!(await undecidedStatements(tx, statement.month)).includes(statement.id)) return "answered";
        const overlaps = await earlierOverlaps(tx, statement), answer = readOverlapAnswer(req.body, overlaps);
        if (!answer) return "unclear";
        await recordOverlapChoice(tx, statement, overlaps, answer, user.id ?? null);
        return "saved";
      });
      if (saved === "unclear") return res.status(409).json({ message: "Say which of the earlier statements this one replaces. If the list has changed, reload the page." });
      if (saved === "answered") return res.status(409).json({ message: "Someone has already answered this. Reload the page." });
      res.json({ overlap: choice });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  /** Confirmed statement lines that Revenue leaves out, each with the reason. */
  app.get("/api/residuals/uncounted", requireRole("admin", "manager"), async (_req, res) => {
    try {
      const lines = await readUncountedLines(db);
      res.json(lines.map((line) => ({ ...line, mid: line.mid?.trim() ? `••••${line.mid.slice(-4)}` : null, canRegister: line.reason === "not_registered" })));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  /** Registers the account number of already confirmed lines, so Revenue counts them. */
  app.post("/api/residuals/uncounted/register", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      const result = await db.transaction(async (tx) => {
        const { rows } = await tx.execute(sql`
          SELECT DISTINCT ON (r.merchant_mid) r.merchant_mid AS mid, r.deal_id AS "dealId"
          FROM merchant_residuals r JOIN deals d ON d.id = r.deal_id AND d.contact_id IS NOT NULL
          WHERE nullif(trim(r.merchant_mid), '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM merchant_mids m WHERE m.mid = r.merchant_mid)
          ORDER BY r.merchant_mid, r.id DESC LIMIT 200`);
        let registered = 0;
        for (const line of rows as Array<{ mid: string; dealId: number }>) {
          const mid = await registerStatementMid(tx, { dealId: Number(line.dealId), mid: line.mid, actorId: user.id ?? null, actorEmail: user.email ?? null });
          if (!mid) continue;
          // Only the spelling can differ here: the same number, ignoring letter case and outer spaces.
          if (mid !== line.mid) await tx.execute(sql`UPDATE merchant_residuals r SET merchant_mid = ${mid} WHERE r.merchant_mid = ${line.mid}
            AND NOT EXISTS (SELECT 1 FROM merchant_residuals o WHERE o.import_id = r.import_id AND o.merchant_mid = ${mid})`);
          registered++;
        }
        return { registered };
      });
      res.json(result);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  /**
   * GET /api/residuals/imports/:id/reconciliation
   * #1445 — Compare the CSV row count (stored at import time) against the actual DB row count.
   * Returns a ✓ reconciled badge or a mismatch warning for display in the import history table.
   */
  app.get("/api/residuals/imports/:id/reconciliation", requireRole("admin", "manager"), async (req, res) => {
    try {
      const importId = Number(req.params.id);
      if (!Number.isFinite(importId) || importId <= 0) {
        return res.status(400).json({ message: "Invalid import ID" });
      }

      const importRecord = await storage.getResidualImport(importId);
      if (!importRecord) return res.status(404).json({ message: "Import not found" });

      // Count actual rows stored for this import
      const countResult = await db.execute(
        sql`SELECT COUNT(*) AS cnt FROM residual_import_rows WHERE import_id = ${importId}`,
      );
      const dbRowCount = Number((countResult.rows?.[0] as any)?.cnt ?? 0);
      const csvRowCount = importRecord.totalRows ?? 0;

      res.json({
        importId,
        csvRowCount,
        dbRowCount,
        reconciled: dbRowCount === csvRowCount && csvRowCount > 0,
        difference: dbRowCount - csvRowCount,
        status: importRecord.status,
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.delete("/api/residuals/imports/:id", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin" && user?.role !== "manager") {
        return res.status(403).json({ message: "Admin or manager role required" });
      }
      const importRecord = await storage.getResidualImport(Number(req.params.id));
      if (!importRecord) return res.status(404).json({ message: "Not found" });
      // Deleting it would cut its lines loose from the statement, and they would count again.
      if (importRecord.status === "replaced") return res.status(409).json({ message: "A replaced statement is kept for reference and is not counted anywhere." });
      await storage.deleteResidualImport(importRecord.id);
      res.status(204).send();
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.patch("/api/residuals/imports/:importId/rows/:rowId/match", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin" && user?.role !== "manager") {
        return res.status(403).json({ message: "Admin or manager role required" });
      }

      const importId = Number(req.params.importId);
      const rowId = Number(req.params.rowId);
      const { dealId } = req.body;
      if (!dealId || isNaN(Number(dealId))) {
        return res.status(400).json({ message: "Choose a deal first." });
      }

      const importRecord = await storage.getResidualImport(importId);
      if (!importRecord) return res.status(404).json({ message: "Import not found" });
      if (importRecord.status === "confirmed" || importRecord.status === "replaced") {
        return res.status(400).json({ message: "Cannot modify a confirmed import" });
      }

      const row = await storage.getResidualImportRow(rowId);
      if (!row || row.importId !== importId) {
        return res.status(404).json({ message: "Row not found" });
      }

      const deal = await storage.getDeal(Number(dealId));
      if (!deal) return res.status(404).json({ message: "Deal not found" });

      // One account number belongs to one merchant. Linking it to another would split its revenue and commission.
      const owner = await readStatementMidOwner(db, row.mid);
      if (owner && owner.contactId !== deal.contactId) {
        return res.status(409).json({ code: "MID_OTHER_MERCHANT", message: "This account number already belongs to another merchant in the CRM. Choose one of that merchant’s deals." });
      }

      const { merchantProfiles, agentMerchants, companies } = await import("@shared/schema");
      const { eq } = await import("drizzle-orm");

      const [profile] = await db.select().from(merchantProfiles).where(eq(merchantProfiles.dealId, deal.id));
      const [agentMerchant] = await db.select().from(agentMerchants).where(eq(agentMerchants.dealId, deal.id));

      let merchantName = row.merchantName || "";
      if (deal.companyId) {
        const [company] = await db.select().from(companies).where(eq(companies.id, deal.companyId));
        if (company) merchantName = company.dba || company.legalName || merchantName;
      }

      const expectedResidual = statementMoney(deal.estimatedNetProfitMonthly);
      const { variance, variancePct, varianceStatus } = compareResidual(statementMoney(row.netResidual), expectedResidual,
        importRecord.varianceThresholdPct ?? 5, parseMoneyMinor(importRecord.varianceThresholdAmtDecimal));

      let agentId: number | null = null;
      let agentName: string | null = null;
      if (agentMerchant?.agentId) {
        agentId = agentMerchant.agentId;
        const agent = await storage.getAgent(agentMerchant.agentId);
        if (agent) agentName = `${agent.firstName} ${agent.lastName}`;
      }

      const updatedRow = await storage.updateResidualImportRow(rowId, {
        isMatched: true,
        matchedDealId: deal.id,
        matchedProfileId: profile?.id ?? null,
        merchantName: merchantName || row.mid,
        expectedResidual: moneyText(expectedResidual),
        variance: moneyText(variance),
        variancePct: variancePct === null ? null : String(variancePct),
        varianceStatus,
        agentId,
        agentName,
      });

      // Persist the MID on the merchant profile so future imports auto-match
      // via the midToProfile lookup. Always overwrite — the admin's manual
      // link is the source of truth for this profile's MID going forward.
      if (profile) {
        await db.update(merchantProfiles).set({ merchantMid: row.mid, updatedAt: new Date() }).where(eq(merchantProfiles.id, profile.id));
      }
      // The confirm step registers the account number to this deal's merchant, which
      // is what Revenue and later imports read. Until then the link can still be changed.

      // Recompute import-level aggregate counts based on previous row state
      const wasFlagged = row.varianceStatus && row.varianceStatus !== "in_range" && row.isMatched;
      const isFlaggedNow = varianceStatus !== "in_range";
      const variances = (await storage.getResidualImportRows(importId)).map(r => statementMoney(r.isMatched ? r.variance : null));

      await storage.updateResidualImport(importId, {
        matchedRows: (importRecord.matchedRows ?? 0) + (row.isMatched ? 0 : 1),
        unmatchedRows: Math.max(0, (importRecord.unmatchedRows ?? 0) - (row.isMatched ? 0 : 1)),
        flaggedRows: (importRecord.flaggedRows ?? 0) + (isFlaggedNow ? 1 : 0) - (wasFlagged ? 1 : 0),
        totalVariance: sumOrNull(variances.filter(v => v !== null)),
      });

      res.json(updatedRow);
    } catch (err: any) {
      console.error("[Residuals Match]", err);
      serverError(res, err);
    }
  });

  app.patch("/api/residuals/imports/:id/settings", requireRole("admin", "manager"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin") {
        return res.status(403).json({ message: "Admin role required" });
      }
      const { varianceThresholdPct, varianceThresholdAmt } = req.body;
      const updated = await storage.updateResidualImport(Number(req.params.id), {
        varianceThresholdPct: varianceThresholdPct !== undefined ? Number(varianceThresholdPct) : undefined,
        ...(varianceThresholdAmt !== undefined
          ? { varianceThresholdAmtDecimal: minorToCurrency(parseMoneyMinor(varianceThresholdAmt)) }
          : {}),
      });
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // ── Payout Ledger Routes ────────────────────────────────────────────────

  // Agent sees their own payouts
  app.get("/api/payouts/my", isAuthenticated, async (req, res) => {
    try {
      const user = req.user as any;
      const rows = await storage.getAgentPayoutsForUser(user.id);
      res.json(rows);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Admin/manager sees all payouts (filterable by month and status)
  app.get("/api/payouts", requireRole("admin", "manager"), async (req, res) => {
    const VALID_STATUSES = new Set(["pending", "approved", "paid"]);
    try {
      for(const key of ["status","month","read"])
        if(req.query[key]!==undefined&&typeof req.query[key]!=="string")
          return res.status(400).json({message:`Invalid ${key}: one scalar value is required`});
      if(req.query.read!==undefined&&req.query.read!=="1")
        return res.status(400).json({message:"Invalid read metadata selection"});
      const statusRaw = typeof req.query.status === "string" ? req.query.status : undefined;
      if (statusRaw && !VALID_STATUSES.has(statusRaw)) {
        return res.status(400).json({ message: "Invalid status filter. Must be one of: pending, approved, paid" });
      }
      const month = typeof req.query.month === "string" ? req.query.month : undefined;
      if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        return res.status(400).json({ message: "Invalid month filter. Must be YYYY-MM format" });
      }
      const rows = await storage.getAgentPayouts({
        status: statusRaw || undefined,
        periodMonth: month || undefined,
      });
      rows.sort((a,b)=>b.periodMonth.localeCompare(a.periodMonth)||a.id-b.id);
      const read=projectPayoutLedger(rows,{month:month||null,status:statusRaw||null},new Date().toISOString());
      res.set("X-CRM-Read-Snapshot",read.read.snapshotIdentity);
      res.set("X-CRM-Read-AsOf",read.read.asOf);
      res.json(req.query.read==="1"?read:rows);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Admin generates payout rows for a given YYYY-MM period
  app.post("/api/payouts/generate/:month", requireRole("admin"), async (req, res) => {
    try {
      const user = req.user as any;
      if (user?.role !== "admin") {
        return res.status(403).json({ message: "Admin role required" });
      }
      const month = String(req.params.month ?? "");
      if (!/^\d{4}-\d{2}$/.test(month)) {
        return res.status(400).json({ message: "month must be YYYY-MM format" });
      }
      const rows = await storage.generatePayoutsForMonth(month);
      res.status(201).json({ generated: rows.length, rows });
    } catch (err: any) {
      if (err?.overlapUndecided) return res.status(409).json({ code: "STATEMENT_OVERLAP_UNDECIDED",
        message: "Two statements of this month have the same merchant accounts. Open Processor statements, find the one marked “Replaces or adds?” and answer it, then create the payouts." });
      console.error("[Payouts Generate]", err);
      if (missingUniqueRule(err)) return res.status(409).json(MISSING_RULE);
      serverError(res, err);
    }
  });

  // Admin approves a payout — enforces pending → approved atomically.
  // The WHERE id=? AND status='pending' predicate is part of the UPDATE itself,
  // so concurrent requests cannot both pass validation.
  app.patch("/api/payouts/:id/approve", requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid payout id" });
      // Verify row exists first so we can distinguish 404 from 409.
      const payout = await storage.getAgentPayout(id);
      if (!payout) return res.status(404).json({ message: "Payout not found" });
      const actorId = (req.user as any).id as string;
      if (await isOwnPayout(payout, req.user as any)) return res.status(403).json(OWN_PAYOUT);
      // Atomic conditional update: only succeeds if status is still 'pending'.
      const updated = await storage.transitionPayoutStatus(id, "pending", "approved", {}, actorId);
      if (!updated) {
        return res.status(409).json({
          message: `Cannot approve: payout is already '${payout.status}'. Only pending payouts can be approved.`,
          currentStatus: payout.status,
        });
      }
      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Admin marks a payout as paid — enforces approved → paid atomically.
  app.patch("/api/payouts/:id/mark-paid", requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid payout id" });
      // Verify row exists first so we can distinguish 404 from 409.
      const payout = await storage.getAgentPayout(id);
      if (!payout) return res.status(404).json({ message: "Payout not found" });
      // The page sends no body, and an absent body is undefined, not {}.
      const parsed = z.object({ notes: z.string().trim().max(2000).optional() }).safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ message: "The note must be text of 2,000 characters or fewer." });
      const { notes } = parsed.data;
      const actorId = (req.user as any).id as string;
      if (await isOwnPayout(payout, req.user as any)) return res.status(403).json(OWN_PAYOUT);
      // Atomic conditional update: only succeeds if status is still 'approved'.
      const updated = await storage.transitionPayoutStatus(id, "approved", "paid", {
        paidAt: new Date(),
        notes: notes || payout.notes || undefined,
      }, actorId);
      if (!updated) {
        return res.status(409).json({
          message: `Cannot mark as paid: payout is '${payout.status}'. Only approved payouts can be marked paid.`,
          currentStatus: payout.status,
        });
      }
      res.json(updated);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/residuals/by-partner", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      // Compatibility entrance retains its default all-period array contract.
      // The Reports child consumes this same A projection with its exact
      // selected parent/search/period, not this unfiltered compatibility URL.
      const read=await readResidualGroupScope(req.user as any);
      res.set("X-CRM-Read-Snapshot",read.snapshotIdentity);
      res.set("X-CRM-Read-AsOf",read.asOf);
      res.set("X-CRM-Observation-Cohort","locally-confirmed-import-records");
      res.set("X-CRM-Count-Unit","registered-mid-ids-not-active-merchants");
      res.json(read.observationPartners.rows.map(row=>({
        ...row,activeMerchants:row.registeredMidCount,
        totalGrossResidual:row.totalGrossResidual?.toString()??null,
        totalNetResidual:row.totalNetResidual?.toString()??null,
        totalPartnerCommission:row.totalPartnerCommission?.toString()??null,
      })));
    } catch (err: any) {
      console.error("[Residuals ByPartner]", err);
      serverError(res, err);
    }
  });
}
