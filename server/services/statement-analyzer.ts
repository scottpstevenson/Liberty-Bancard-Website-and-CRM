// OUTBOUND CONTRACT: This service writes only to the database.
// It must never call: sendProposalEmail, sendSmtpEmail, autoGenerateProposal,
// autoEnrollFromTrigger, createGhlTask, sendGhlEmailForMerchant, or any sequence/workflow.
// Proposal generation is intentionally not launched by statement processing.

import { eq, and, desc, ne, sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { documents } from "@shared/schema";
import { getProtectedObject, getProtectedObjectMetadata } from "./protected-object";

const QUOTE_REQUIRED = "Enter a reviewed written quote to compare costs.";

async function readBufferText(buffer: Buffer, fileName: string): Promise<string | null> {
  const ext = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  if (ext === ".pdf") {
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(buffer), verbosity: 0 });
      try {
        return (await parser.getText()).text?.trim() || null;
      } finally {
        await parser.destroy();
      }
    } catch {
      console.warn("[StatementAnalyzer] PDF text is unavailable");
    }
  } else if ([".txt", ".csv"].includes(ext)) {
    return buffer.toString("utf8").trim() || null;
  }
  return null;
}

async function extractTextFromProtectedObject(objectRef: string | null, fileName: string, tenantScope: string | null): Promise<string | null> {
  if (!objectRef || !/^[0-9a-f-]{36}$/i.test(objectRef)) {
    throw new Error("LEGACY_LOCAL_PATH_UNRECOVERABLE");
  }
  if (!tenantScope) throw new Error("PROTECTED_OBJECT_TENANT_SCOPE_REQUIRED");
  try {
    const authorization = {
      tenantScope,
      environmentScope: process.env.NODE_ENV || "development",
    };
    const metadata = await getProtectedObjectMetadata(objectRef, authorization);
    if (!metadata) throw new Error("PROTECTED_OBJECT_SCOPE_MISMATCH");
    const bytes = await getProtectedObject(objectRef, authorization);
    return readBufferText(bytes, fileName);
  } catch (error) {
    console.warn("[StatementAnalyzer] Protected object unavailable");
    if (error instanceof Error && (
      error.message === "PROTECTED_OBJECT_SCOPE_MISMATCH" ||
      error.message === "LEGACY_LOCAL_PATH_UNRECOVERABLE"
    )) throw error;
    return null;
  }
}

/** Extract only explicitly labeled totals. Other layouts require staff review. */
function readStatementTotals(text: string) {
  const amount = String.raw`[ \t]*\$?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?)[ \t]*\r?$`;
  const read = (label: string) => {
    const matches = [...text.matchAll(new RegExp(`^[ \t]*${label}[ \t]*[:=]${amount}`, "gim"))];
    if (matches.length !== 1) return null;
    const value = Number(matches[0][1].replaceAll(",", ""));
    return Number.isSafeInteger(Math.round(value * 100)) ? value : null;
  };
  const monthlyVolume = read("(?:Monthly|Total Processing) Volume");
  const totalFees = read("(?:Total Processing Fees|Total Fees)");
  if (monthlyVolume === null || monthlyVolume <= 0 || totalFees === null) return null;
  return { monthlyVolume, totalFees, effectiveRate: totalFees / monthlyVolume };
}

/**
 * Records a failed structured analysis. When the failure belongs to one retained document the record names it, because that is
 * the only thing that ties a failure to a statement upload (the deal's analysis status is shared and is set by the blueprint).
 */
async function markFailed(dealId: number, reason: string, documentId?: number): Promise<void> {
  // Concurrency-safe upsert: unique partial index on deal_id WHERE deal_id IS NOT NULL.
  // If the upload chain already created a draft row, flip it to failed; otherwise create it.
  await db.execute(sql`
    INSERT INTO statement_proposals
      (deal_id, status, notes, plans, created_at, updated_at)
    VALUES
      (${dealId}, 'failed', ${reason}, ${'[]'}::jsonb, NOW(), NOW())
    ON CONFLICT (deal_id) WHERE deal_id IS NOT NULL
    DO UPDATE SET
      status     = 'failed',
      notes      = EXCLUDED.notes,
      updated_at = NOW()
  `);

  await storage.createAuditLog({
    action: "statement_analysis_failed",
    entityType: "deal",
    entityId: dealId,
    actorType: "system",
    details: { reason, ...(typeof documentId === "number" ? { documentId } : {}), timestamp: new Date().toISOString() },
  }).catch(() => {});
}

/** Property carried on an error thrown while analysing one retained document, so the worker can record which one. */
export const STATEMENT_ANALYSIS_DOCUMENT_ID = "statementDocumentId";

/** The retained document an analysis error was thrown for, or null when it is not attributable to one. */
export function analysisErrorDocumentId(error: unknown): number | null {
  const value = error && typeof error === "object" ? (error as Record<string, unknown>)[STATEMENT_ANALYSIS_DOCUMENT_ID] : undefined;
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

export async function analyzeStatementBuffer(
  buffer: Buffer,
  fileName: string,
): Promise<{
  processorDetected: string | null;
  effectiveRate: string | null;
  monthlyVolume: string | null;
  estimatedSavings: string | null;
  rawSummary: string;
  tokensUsed: number;
  durationMs: number;
}> {
  const startMs = Date.now();
  const statementText = await readBufferText(buffer, fileName);
  const totals = statementText ? readStatementTotals(statementText) : null;
  return {
    processorDetected: null,
    effectiveRate: totals ? `${(totals.effectiveRate * 100).toFixed(2)}%` : null,
    monthlyVolume: totals ? `$${totals.monthlyVolume.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null,
    estimatedSavings: null,
    rawSummary: totals
      ? `Statement totals found. ${QUOTE_REQUIRED}`
      : "Could not verify the statement totals from the file. Review the statement manually.",
    tokensUsed: 0,
    durationMs: Date.now() - startMs,
  };
}

export async function analyzeStatement(dealId: number): Promise<boolean> {
  console.log(`[StatementAnalyzer] Starting structured analysis for deal #${dealId}`);

  const statementDocs = await db
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.dealId, dealId),
        eq(documents.type, "merchant_statement"),
        ne(documents.status, "archived"),
      ),
    )
    .orderBy(desc(documents.createdAt))
    .limit(10);

  if (statementDocs.length === 0) {
    console.warn(`[StatementAnalyzer] No merchant_statement documents found for deal #${dealId}`);
    await markFailed(dealId, "No merchant statement document found for this deal.");
    return false;
  }

  const selectedDoc = statementDocs[0];

  try {
    return await analyzeSelectedDocument(dealId, selectedDoc);
  } catch (error) {
    // Name the document on the error so the worker's failure record is bound to it, then let the worker handle it as before.
    const tagged = error instanceof Error ? error : new Error(String(error));
    (tagged as unknown as Record<string, unknown>)[STATEMENT_ANALYSIS_DOCUMENT_ID] = selectedDoc.id;
    throw tagged;
  }
}

async function analyzeSelectedDocument(dealId: number, selectedDoc: typeof documents.$inferSelect): Promise<boolean> {
  const statementText = await extractTextFromProtectedObject(
    selectedDoc.storageKey,
    selectedDoc.fileName,
    selectedDoc.contactId ? `contact:${selectedDoc.contactId}` : null,
  );

  const extracted = statementText ? readStatementTotals(statementText) : null;
  if (!extracted) {
    await markFailed(dealId, "Could not verify the statement totals. Review the statement manually.", selectedDoc.id);
    return false;
  }

  const { effectiveRate } = extracted;
  const analysisPayload = JSON.stringify({
    extraction: extracted,
    computedMetrics: {
      effectiveRate,
      savingsMonthly: null,
      analyzedAt: new Date().toISOString(),
    },
    documentId: selectedDoc.id,
  });

  // Concurrency-safe upsert: unique partial index on deal_id WHERE deal_id IS NOT NULL.
  // If a draft row already exists (from the upload chain), update it with analysis results.
  const analyzeResult = await db.execute(sql`
    INSERT INTO statement_proposals
      (deal_id, status, effective_rate, savings_estimate, notes, plans, created_at, updated_at)
    VALUES
      (${dealId}, 'analyzed', ${`${(effectiveRate * 100).toFixed(2)}%`}, ${QUOTE_REQUIRED},
       ${analysisPayload}, ${'[]'}::jsonb, NOW(), NOW())
    ON CONFLICT (deal_id) WHERE deal_id IS NOT NULL
    DO UPDATE SET
      status           = 'analyzed',
      effective_rate   = EXCLUDED.effective_rate,
      savings_estimate = EXCLUDED.savings_estimate,
      notes            = EXCLUDED.notes,
      updated_at       = NOW()
    RETURNING id
  `);
  const analyzedRow = analyzeResult.rows[0] as { id: number } | undefined;
  console.log(`[StatementAnalyzer] Upserted statement_proposals row #${analyzedRow?.id} for deal #${dealId}`);

  await storage.createAuditLog({
    action: "statement_analysis_complete",
    entityType: "deal",
    entityId: dealId,
    actorType: "system",
    details: {
      documentId: selectedDoc.id,
      effectiveRate: `${(effectiveRate * 100).toFixed(2)}%`,
      analysisPolicy: "local-labeled-totals-v1",
      timestamp: new Date().toISOString(),
    },
  }).catch(() => {});

  return true;
}
