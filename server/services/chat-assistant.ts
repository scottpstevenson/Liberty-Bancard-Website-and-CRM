/**
 * Liberty Bancard AI Assistant — Core Orchestration Service
 *
 * Enforces audience boundaries, RAG retrieval, safety, audit logging.
 * The AI MUST NOT: send email/SMS, enroll contacts, approve merchants,
 * alter payments, mutate CRM data, or bypass outbound pauses.
 * All consequential actions are draft-only — never auto-executed.
 */

import { db } from "../db";
import { AI_MODELS } from "../config/ai-models";
import { sql } from "drizzle-orm";
import { retrieveChunks, type RetrievedChunk } from "./knowledge-base";
import {
  detectInjection,
  redactPii,
  detectPii,
  checkRateLimit,
  hashIp,
  MAX_USER_MESSAGE_LENGTH,
  MAX_CONTEXT_CHARS,
  MAX_HISTORY_TURNS,
  SAFE_ERRORS,
} from "./chat-safety";
import { logAiCall } from "./ai-audit-logger";
import crypto from "crypto";
import { buildSystemPrompt } from "./assistant-system-prompt";
import { buildSalesAdvisorContext, getSalesAdvisorGuidance, type AdvisorReference } from "@shared/sales-advisor-guidance";

export type Audience = "public" | "merchant" | "staff";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantResponse {
  answer: string;
  sources: Array<{ title: string; sourceId: number; chunkId: number; relevance: number }>;
  references?: AdvisorReference[];
  sessionId: string;
  messageId: number;
  lowConfidence: boolean;
  flaggedInjection: boolean;
  flaggedPii: boolean;
  handoffSuggested: boolean;
  error?: string;
}

// ── Session management ───────────────────────────────────────────────────────

export async function getOrCreateSession(opts: {
  sessionId?: string;
  audience: Audience;
  userId?: string;
  contactId?: number;
  ip?: string;
  authenticated?: boolean;
  capabilityToken?: string;
  advisorScope?: string;
}): Promise<{ sessionId: string; capabilityToken?: string } | null> {
  if (opts.sessionId) {
    const { rows } = await db.execute(sql`
      SELECT id, user_id, capability_token_hash, audience, expires_at, metadata->>'advisorScope' AS advisor_scope
      FROM assistant_sessions WHERE id = ${opts.sessionId}
    `);
    if (rows.length) {
      const session = rows[0] as any;
      if (session.advisor_scope !== (opts.advisorScope ?? null)) return null;
      if (opts.advisorScope !== undefined && (
        !opts.authenticated || opts.userId == null || String(session.user_id) !== opts.userId || session.audience !== opts.audience
      )) return null;
      if (opts.advisorScope !== undefined && session.expires_at && new Date(session.expires_at) <= new Date()) {
        return getOrCreateSession({ ...opts, sessionId: undefined });
      }
      if (opts.authenticated) {
        if (session.user_id != null && String(session.user_id) !== String(opts.userId)) return null;
        if (session.user_id == null && opts.userId != null) {
          await db.execute(sql`
            UPDATE assistant_sessions
            SET user_id = ${String(opts.userId)}, user_id_locked = TRUE
            WHERE id = ${opts.sessionId}
          `);
        }
      } else {
        const suppliedHash = opts.capabilityToken
          ? crypto.createHash("sha256").update(opts.capabilityToken).digest("hex")
          : null;
        if (!suppliedHash || suppliedHash !== session.capability_token_hash) {
          // An unauthenticated caller with an invalid capability gets a fresh session.
        } else {
          await db.execute(sql`
            UPDATE assistant_sessions SET last_active_at = NOW() WHERE id = ${opts.sessionId}
          `);
          return { sessionId: opts.sessionId };
        }
      }
      if (opts.authenticated) {
        await db.execute(sql`
          UPDATE assistant_sessions SET last_active_at = NOW() WHERE id = ${opts.sessionId}
        `);
        return { sessionId: opts.sessionId };
      }
    }
  }

  const ipHash = opts.ip ? hashIp(opts.ip) : null;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h
  const capabilityToken = opts.authenticated ? undefined : crypto.randomBytes(32).toString("hex");
  const capabilityTokenHash = capabilityToken
    ? crypto.createHash("sha256").update(capabilityToken).digest("hex")
    : null;

  const { rows } = await db.execute(sql`
    INSERT INTO assistant_sessions
      (id, audience, user_id, user_id_locked, capability_token_hash, contact_id, ip_hash, expires_at, metadata)
    VALUES (${crypto.randomUUID()}, ${opts.audience}, ${opts.authenticated ? opts.userId ?? null : null},
            ${opts.authenticated ?? false}, ${capabilityTokenHash},
            ${opts.contactId ?? null}, ${ipHash}, ${expiresAt.toISOString()},
            ${opts.advisorScope === undefined ? null : JSON.stringify({ advisorScope: opts.advisorScope })}::jsonb)
    RETURNING id
  `);
  return { sessionId: (rows[0] as any).id, capabilityToken };
}

export async function getSessionHistory(sessionId: string, beforeMessageId?: number): Promise<ChatMessage[]> {
  const { rows } = await db.execute(sql`
    SELECT role, content FROM assistant_messages
    WHERE session_id = ${sessionId}
    AND flagged_injection = FALSE
    AND (${beforeMessageId ?? null}::integer IS NULL OR id < ${beforeMessageId ?? null}::integer)
    ORDER BY id DESC
    LIMIT ${MAX_HISTORY_TURNS * 2}
  `);
  return (rows as any[]).reverse().map(r => ({ role: r.role as "user" | "assistant", content: r.content }));
}

// ── Main chat function ────────────────────────────────────────────────────────

export async function assistantChat(opts: {
  sessionId: string;
  userMessage: string;
  audience: Audience;
  userId?: string;
  userRole?: string;
  ip?: string;
  advisor?: { department: string; vertical?: string };
}): Promise<AssistantResponse> {
  const { sessionId, audience, userId, userRole, ip } = opts;
  let { userMessage } = opts;

  // 1. Length guard
  if (userMessage.length > MAX_USER_MESSAGE_LENGTH) {
    userMessage = userMessage.slice(0, MAX_USER_MESSAGE_LENGTH);
  }

  // 2. Rate limit check
  const rl = checkRateLimit(sessionId, audience);
  if (!rl.allowed) {
    return errorResponse(sessionId, SAFE_ERRORS.rateLimited, false, false);
  }

  // 3. Prompt injection detection
  const injectionCheck = detectInjection(userMessage);
  if (injectionCheck.flagged) {
    await writeAuditableMessage(sessionId, "user", userMessage, { flaggedInjection: true });
    const msg = await writeAuditableMessage(sessionId, "assistant", SAFE_ERRORS.injectionDetected, {
      flaggedInjection: true,
    });
    return {
      answer: SAFE_ERRORS.injectionDetected,
      sources: [],
      sessionId,
      messageId: msg.id,
      lowConfidence: false,
      flaggedInjection: true,
      flaggedPii: false,
      handoffSuggested: false,
    };
  }

  // 4. PII redaction in user message (don't store raw PII)
  const { redacted: safeMessage, foundPii } = redactPii(userMessage);

  // 5. Store user message
  const userTurn = await writeAuditableMessage(sessionId, "user", safeMessage, { flaggedPii: foundPii });

  const salesAdvisor = audience === "staff" && opts.advisor?.department === "sales";
  const canUseScripts = audience === "staff" && (!opts.advisor || salesAdvisor);
  const historyForModel = await getSessionHistory(sessionId, userTurn.id);
  const priorQuestion = canUseScripts ? historyForModel.findLast(message => message.role === "user")?.content : undefined;
  const salesGuidance = canUseScripts
    ? getSalesAdvisorGuidance(safeMessage, opts.advisor?.vertical, priorQuestion)
    : undefined;
  if (salesGuidance) {
    const saved = await writeAuditableMessage(sessionId, "assistant", salesGuidance.answer);
    await recordAssistantTurn(sessionId);
    return {
      ...salesGuidance,
      sources: [],
      sessionId,
      messageId: saved.id,
      lowConfidence: false,
      flaggedInjection: false,
      flaggedPii: foundPii,
      handoffSuggested: false,
    };
  }

  const previousQuestion = salesAdvisor && /\b(?:shorter|rewrite|revise|previous|that draft|make it)\b/i.test(safeMessage)
    ? priorQuestion
    : undefined;
  const salesContext = salesAdvisor
    ? buildSalesAdvisorContext([previousQuestion, safeMessage].filter(Boolean).join("\n"), opts.advisor?.vertical)
    : "";

  // 6. Retrieve grounding chunks
  let chunks: RetrievedChunk[] = [];
  try {
    chunks = await retrieveChunks({
      query: previousQuestion ? previousQuestion + "\n" + safeMessage : safeMessage,
      audience,
      topK: 5,
      minRelevance: 0.22,
    });
  } catch (e: any) {
    console.warn("[Assistant] Knowledge retrieval failed:", e.message);
  }

  // 7. Build context string (capped)
  const contextParts: string[] = salesContext ? [salesContext] : [];
  let contextLen = salesContext.length;
  const usedChunks: RetrievedChunk[] = [];
  for (const chunk of chunks) {
    const part = `[Source: ${chunk.title}]\n${chunk.content}`;
    if (contextLen + part.length > MAX_CONTEXT_CHARS) break;
    contextParts.push(part);
    contextLen += part.length;
    usedChunks.push(chunk);
  }
  const context = contextParts.join("\n\n---\n\n");

  // 8. Build system prompt
  const systemPrompt = buildSystemPrompt(audience, userRole, context, salesAdvisor);

  const messages = [
    { role: "system" as const, content: systemPrompt },
    ...historyForModel.map(h => ({ role: h.role as "user" | "assistant", content: h.content })),
    { role: "user" as const, content: safeMessage },
  ];

  // 10. Call OpenAI with full audit logging
  let answer = "";
  let promptTokens = 0;
  let completionTokens = 0;
  let lowConfidence = false;

  try {
    const { OpenAI } = await import("openai");
    const openai = new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
      ...(process.env.AI_INTEGRATIONS_OPENAI_BASE_URL
        ? { baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL }
        : {}),
    });

    // ASSISTANT_MODEL may still hold the retired gpt-4o-mini, which the provider refuses.
    const override = salesAdvisor || process.env.ASSISTANT_MODEL?.startsWith("gpt-4o-mini") ? undefined : process.env.ASSISTANT_MODEL;
    const model = override || AI_MODELS.fast;

    const { completion } = await logAiCall(
      {
        triggerType: "assistant-chat" as any,
        actorType: userRole || audience,
        actorId: userId?.toString() || sessionId,
        targetId: sessionId,
        model,
        systemPromptSnippet: systemPrompt.slice(0, 200),
      } as any,
      () =>
        openai.chat.completions.create({
          model,
          messages,
          max_completion_tokens: 800,
          ...(model === AI_MODELS.fast ? { reasoning_effort: "low" as const } : { temperature: 0.2 }),
        })
    );

    answer = completion.choices[0]?.message?.content?.trim() ?? "";
    promptTokens = completion.usage?.prompt_tokens ?? 0;
    completionTokens = completion.usage?.completion_tokens ?? 0;

    if (!answer) {
      answer = SAFE_ERRORS.generic;
      lowConfidence = true;
    }

    // Low confidence signals
    if (
      /i don't have|not sure|can't find|unable to find|no information|not enough information/i.test(answer)
    ) {
      lowConfidence = true;
    }
  } catch (e: any) {
    console.error("[Assistant] OpenAI error:", e.message);
    const msg = await writeAuditableMessage(sessionId, "assistant", SAFE_ERRORS.openaiUnavailable, {
      lowConfidence: true,
    });
    return {
      answer: SAFE_ERRORS.openaiUnavailable,
      sources: [],
      sessionId,
      messageId: msg.id,
      lowConfidence: true,
      flaggedInjection: false,
      flaggedPii: foundPii,
      handoffSuggested: true,
    };
  }

  // 11. Store assistant message
  const sources = usedChunks.map(c => ({
    title: c.title,
    sourceId: c.sourceId,
    chunkId: c.chunkId,
    relevance: c.relevance,
  }));

  const savedMsg = await writeAuditableMessage(sessionId, "assistant", answer, {
    sources,
    promptTokens,
    completionTokens,
    lowConfidence,
    flaggedPii: detectPii(answer),
  });

  // 12. Log unanswered questions for review
  if (lowConfidence && chunks.length === 0) {
    await logUnanswered(sessionId, audience, safeMessage, answer);
  }

  // 13. Update session message count
  await recordAssistantTurn(sessionId);

  const handoffSuggested = lowConfidence || /contact.*support|call us|speak.*representative/i.test(answer);

  return {
    answer,
    sources,
    sessionId,
    messageId: savedMsg.id,
    lowConfidence,
    flaggedInjection: false,
    flaggedPii: foundPii,
    handoffSuggested,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function recordAssistantTurn(sessionId: string): Promise<void> {
  await db.execute(sql`
    UPDATE assistant_sessions
    SET message_count = message_count + 1, last_active_at = NOW()
    WHERE id = ${sessionId}
  `);
}

async function writeAuditableMessage(
  sessionId: string,
  role: "user" | "assistant",
  content: string,
  opts?: {
    sources?: Array<{ title: string; sourceId: number; chunkId: number; relevance: number }>;
    promptTokens?: number;
    completionTokens?: number;
    lowConfidence?: boolean;
    flaggedInjection?: boolean;
    flaggedPii?: boolean;
  }
): Promise<{ id: number }> {
  const { rows } = await db.execute(sql`
    INSERT INTO assistant_messages
      (session_id, role, content, sources, prompt_tokens, completion_tokens,
       low_confidence, flagged_injection, flagged_pii)
    VALUES (
      ${sessionId}, ${role}, ${content},
      ${opts?.sources ? JSON.stringify(opts.sources) : null}::jsonb,
      ${opts?.promptTokens ?? null},
      ${opts?.completionTokens ?? null},
      ${opts?.lowConfidence ?? false},
      ${opts?.flaggedInjection ?? false},
      ${opts?.flaggedPii ?? false}
    )
    RETURNING id
  `);
  return { id: (rows[0] as any).id };
}

async function logUnanswered(
  sessionId: string,
  audience: string,
  question: string,
  aiResponse: string
): Promise<void> {
  try {
    await db.execute(sql`
      INSERT INTO assistant_unanswered (session_id, audience, question, ai_response)
      VALUES (${sessionId}, ${audience}, ${question.slice(0, 500)}, ${aiResponse.slice(0, 1000)})
    `);
  } catch { /* non-critical */ }
}

function errorResponse(
  sessionId: string,
  message: string,
  flaggedInjection: boolean,
  flaggedPii: boolean
): AssistantResponse {
  return {
    answer: message,
    sources: [],
    sessionId,
    messageId: -1,
    lowConfidence: false,
    flaggedInjection,
    flaggedPii,
    handoffSuggested: false,
    error: message,
  };
}

// ── Feedback ──────────────────────────────────────────────────────────────────

export async function recordFeedback(opts: {
  messageId: number;
  sessionId: string;
  rating: "thumbs_up" | "thumbs_down";
  comment?: string;
}): Promise<void> {
  await db.execute(sql`
    INSERT INTO assistant_feedback (message_id, session_id, rating, comment)
    VALUES (${opts.messageId}, ${opts.sessionId}, ${opts.rating}, ${opts.comment ?? null})
    ON CONFLICT DO NOTHING
  `);
}

// ── Readiness probe (no secrets exposed) ─────────────────────────────────────

export function getAssistantReadiness(): {
  openaiConfigured: boolean;
  modelConfigured: boolean;
  status: "ready" | "degraded" | "unavailable";
} {
  const openaiConfigured = !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  const modelConfigured = true; // always has a fallback
  const status = openaiConfigured ? "ready" : "unavailable";
  return { openaiConfigured, modelConfigured, status };
}
