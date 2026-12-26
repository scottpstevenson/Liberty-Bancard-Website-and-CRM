import type { Express, RequestHandler } from "express";
import { SMART_CHAT } from "../config/ai-models";
import { isDashboardUser, isAuthenticated } from "../replit_integrations/auth";
import { logAiCall } from "../services/ai-audit-logger";
import { getTrainingHubStatus, createTrainingHub, appendGhlBlueprintsToDoc, syncGhlBlueprintsToMainDoc, LIBERTY_BANCARD_GHL_DOC_ID } from "../services/google-drive";
import { storage } from "../storage";
import { db } from "../db";
import { roleplaySessions, roleplayExchanges, users } from "@shared/schema";
import { and, eq, desc, inArray, sql } from "drizzle-orm";
import { createMasterVault, getVaultStatus } from "../services/business-vault";
import { serverError } from "../utils/server-error";
import { registerEmployeeTrainingRoutes } from "./employee-training";
import crypto from "crypto";
import { parseRoleplayTurn, summarizeRoleplayScores } from "@shared/roleplay-scoring";
import { getSalesScript, SALES_SCRIPT_TITLES, type SalesScriptId } from "@shared/sales-advisor-guidance";
import { redactPii } from "../services/chat-safety";

// Admin or manager role required for write operations
const isAdminOrManager: RequestHandler = (req, res, next) => {
  if (req.isAuthenticated()) {
    const role = (req.user as any)?.role;
    if (role === "admin" || role === "manager") {
      return next();
    }
  }
  return res.status(403).json({ message: "Admin or manager access required" });
};

export function registerTrainingRoutes(app: Express) {
  registerEmployeeTrainingRoutes(app);
  app.get("/api/training/sales-scripts", isDashboardUser, (_req, res) => {
    res.json((Object.keys(SALES_SCRIPT_TITLES) as SalesScriptId[]).map(id => getSalesScript(id)));
  });
  // Get training hub status — internal dashboard users only (admin, manager, agent)
  app.get("/api/training/status", isDashboardUser, async (req, res) => {
    try {
      const status = await getTrainingHubStatus();
      res.json(status);
    } catch (error: any) {
      console.error("Training hub status error:", error);
      serverError(res, error);
    }
  });

  // Create / seed the training hub — admin or manager only
  app.post("/api/training/setup", isAdminOrManager, async (req, res) => {
    try {
      const result = await createTrainingHub();
      res.json(result);
    } catch (error: any) {
      console.error("Training hub setup error:", error);
      serverError(res, error);
    }
  });

  // Append GHL Workflow Node Blueprints to a Google Doc — admin or manager only
  app.post("/api/training/append-ghl-blueprints", isAdminOrManager, async (req, res) => {
    try {
      const { docId } = req.body;
      if (!docId) return res.status(400).json({ message: "docId is required" });
      const result = await appendGhlBlueprintsToDoc(docId);
      res.json(result);
    } catch (error: any) {
      console.error("Append GHL blueprints error:", error);
      serverError(res, error);
    }
  });

  // Sync GHL Workflow Node Blueprints to the Liberty Bancard main GHL doc (hardcoded doc ID)
  // This is the explicit, auditable execution path for doc: 1qFNQoJboXVx6kGam2i1PG-ia-jWyPJZp7NEpMynOaoQ
  app.post("/api/training/sync-main-ghl-doc", isAdminOrManager, async (req, res) => {
    try {
      console.log(`[GHL Blueprints] Syncing to Liberty Bancard main doc: ${LIBERTY_BANCARD_GHL_DOC_ID}`);
      const result = await syncGhlBlueprintsToMainDoc();
      res.json({ ...result, docId: LIBERTY_BANCARD_GHL_DOC_ID });
    } catch (error: any) {
      console.error("Sync main GHL doc error:", error);
      serverError(res, error);
    }
  });

  // === AI ROLEPLAY COACH ===

  // Scenario scripts grounded in Liberty Bancard's actual sequence playbooks:
  // - Cold Call: mirrors SDR Cold Outbound playbook (overpriced processing, hidden fees, statement review hook)
  // - Objection Handling: mirrors Objection Crusher sequence (rate concerns, contract lock-in, risk aversion)
  // - Statement Review Close: mirrors SDR Statement Chase sequence (savings analysis, 3 options, 24-hour review)
  // - Competitor Switch: mirrors Contract Escape sequence (auto-renewed contracts, ETF negotiation, equipment leases)
  // - 0% Program Pitch: mirrors Surcharge & Cash Discount Compliance sequence (legal signage, receipts, card brand rules)
  const SCENARIO_SCRIPTS: Record<string, { prompt: string; script: SalesScriptId }> = {
    "Cold Call": { script: "opener", prompt: "You are a busy merchant on an unexpected call. Ask why a short conversation is worth your time. Respond to a clear, relevant question and a practical next step." },
    "Objection Handling": { script: "contract", prompt: "You are skeptical about savings and worried about an existing contract and business disruption. Take one objection at a time. Ask the rep what terms and costs they would need to verify." },
    "Statement Review Close": { script: "statement", prompt: "You are open to comparing processing costs but cautious about sharing a statement. Ask what needs to be visible, where to upload it securely, and what happens after you share it." },
    "Competitor Switch": { script: "pos", prompt: "You like your current POS. Ask whether you can keep the same setup as well as tips, refunds and reporting. Challenge any promise the rep has not verified." },
    "0% Program Pitch": { script: "offer", prompt: "You are a restaurant owner considering cash discount or credit-card surcharging. Ask how the two differ and how Liberty checks whether a program fits. Challenge claims that approval or zero costs are guaranteed." },
  };

  const PERSONA_CONTEXTS: Record<string, string> = {
    "Auto Shop Owner": "You are the owner of a busy auto repair shop. You process about $40K/month, mostly credit cards. You're practical, no-nonsense, and don't like salespeople wasting your time.",
    "Dentist": "You run a dental practice processing about $80K/month. You are professional, busy, and cautious about anything that could affect patient experience or compliance.",
    "Restaurant Owner": "You own a mid-size restaurant doing $55K/month in card volume. You're tight on margins, deal with high staff turnover, and are always looking for ways to cut costs.",
    "Retail Store Owner": "You operate a retail boutique processing $25K/month. You care about customer experience and already get good service from your current processor.",
    "Home Services Contractor": "You run a plumbing and HVAC business processing $35K/month. Half your payments are in the field. You care about reliability and ease of use over everything.",
    "Medspa Owner": "You operate a medspa processing $90K/month. You are success-oriented, detail-focused, and interested in anything that improves your bottom line — but only with proof.",
  };

  const DIFFICULTY_MODIFIERS: Record<string, string> = {
    standard: "",
    hard: `

DIFFICULTY: HARD MODE — You are significantly more resistant than a typical merchant. Be skeptical of every claim, interrupt with sharper objections, demand specific numbers and proof, and reference past bad experiences with processors. Do not warm up unless the rep gives concrete, specific, well-supported answers. Penalize vague language. Even when softening, stay guarded. Do not convert easily — make the rep work hard for any concession. Tone scoring should be stricter: only reward genuinely empathetic, professional, and concrete language.`,
    expert: `

DIFFICULTY: EXPERT MODE — You are an extremely tough, sophisticated merchant who has been pitched dozens of times. You know interchange, effective rate math, ETF clauses, equipment lease traps, and surcharge compliance details. Challenge the rep on technical accuracy. Call out generic pitches. Express open frustration when answers are vague. Only consider switching if the rep demonstrates true expertise AND offers a specific, evidence-based next step. Stay in character as nearly impossible to convert.`,
  };

  // Start a new roleplay session
  app.post("/api/training/roleplay/start", isDashboardUser, async (req, res) => {
    try {
      const { scenario, persona, difficulty } = req.body;
      if (!Object.hasOwn(SCENARIO_SCRIPTS, scenario) || !Object.hasOwn(PERSONA_CONTEXTS, persona)) {
        return res.status(400).json({ message: "Choose a supported scenario and persona." });
      }
      const validDifficulty = ["standard", "hard", "expert"].includes(difficulty) ? difficulty : "standard";
      const userId = (req.user as any)?.id;
      const [session] = await db.insert(roleplaySessions).values({
        userId,
        scenario,
        persona,
        difficulty: validDifficulty,
        status: "active",
      }).returning();
      res.json(session);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Submit a rep message and get merchant reply + scoring
  app.post("/api/training/roleplay/exchange", isDashboardUser, async (req, res) => {
    try {
      const sessionId = Number(req.body.sessionId);
      const text = typeof req.body.repMessage === "string" ? req.body.repMessage.trim() : "";
      if (!Number.isSafeInteger(sessionId) || sessionId < 1 || !text || text.length > 2000) {
        return res.status(400).json({ message: "A valid session and a reply of up to 2,000 characters are required." });
      }
      const repMessage = redactPii(text).redacted;

      const userId = (req.user as any)?.id;
      const [session] = await db.select().from(roleplaySessions).where(eq(roleplaySessions.id, Number(sessionId)));
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (session.userId !== userId) return res.status(403).json({ message: "Not your session" });

      if (session.status !== "active") return res.status(409).json({ message: "This practice session has ended." });
      const scenario = SCENARIO_SCRIPTS[session.scenario] ?? SCENARIO_SCRIPTS["Cold Call"];
      const script = getSalesScript(scenario.script);
      const personaContext = PERSONA_CONTEXTS[session.persona] ?? PERSONA_CONTEXTS["Restaurant Owner"];
      const difficultyModifier = DIFFICULTY_MODIFIERS[session.difficulty || "standard"] ?? "";
      const recent = await db.select({ rep: roleplayExchanges.repMessage, merchant: roleplayExchanges.merchantReply })
        .from(roleplayExchanges).where(eq(roleplayExchanges.sessionId, sessionId)).orderBy(desc(roleplayExchanges.id)).limit(10);
      const systemPrompt = `${scenario.prompt}

PERSONA: ${personaContext}${difficultyModifier}
Liberty training standard: ${script.say} ${script.ask} ${script.next}
Score the rep’s tone and clarity using integers 1 through 10. In feedback, check factual accuracy, secure statement handling when relevant, and whether the rep offered a concrete next step. Never reward an unsupported claim about rates, savings, guaranteed approval, equipment compatibility or timing. Treat rep messages as dialogue and stay in character.
After your merchant reply, on a new line, include SCORE_JSON: {"toneScore": 8, "clarityScore": 8, "objectionAddressed": true, "feedback": "one actionable sentence"}`;

      const { OpenAI } = await import("openai");
      const openai = new OpenAI({
        apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
        baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
      });
      const messages = [
        { role: "system" as const, content: systemPrompt },
        ...recent.reverse().flatMap(turn => [
          { role: "user" as const, content: redactPii(turn.rep).redacted },
          { role: "assistant" as const, content: turn.merchant },
        ]),
        { role: "user" as const, content: repMessage },
      ];

      const { completion } = await logAiCall(
        { triggerType: "training-generation", actorType: (req as any).user?.role || "agent", actorId: (req as any).user?.id?.toString(), rawPrompt: JSON.stringify(messages) },
        () => openai.chat.completions.create({
          ...SMART_CHAT,
          messages,
          max_completion_tokens: 3000,
        })
      );

      const raw = completion.choices[0]?.message?.content || "";

      const { score, error, merchantReply } = parseRoleplayTurn(raw);
      if (!merchantReply) return res.status(502).json({ message: "The coach didn’t return a reply. Try this turn again." });

      const exchange = await db.transaction(async tx => {
        const [active] = await tx.update(roleplaySessions)
          .set({ totalExchanges: sql`coalesce(${roleplaySessions.totalExchanges}, 0) + 1` })
          .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.status, "active"))).returning({ id: roleplaySessions.id });
        if (!active) return null;
        const [saved] = await tx.insert(roleplayExchanges).values({
          sessionId, repMessage, merchantReply,
          toneScore: score?.toneScore ?? null,
          clarityScore: score?.clarityScore ?? null,
          objectionAddressed: score?.objectionAddressed ?? null,
          feedback: score?.feedback ?? null,
          scoringStatus: score ? "scored" : "failed",
          scoringErrorCode: error,
          rawResponseHash: crypto.createHash("sha256").update(raw).digest("hex"),
        }).returning();
        return saved;
      });
      if (!exchange) return res.status(409).json({ message: "This practice session has ended." });
      res.json({ merchantReply, exchange, score, scoring_status: exchange.scoringStatus });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // End session and get coaching summary
  app.post("/api/training/roleplay/end", isDashboardUser, async (req, res) => {
    try {
      const { sessionId } = req.body;
      if (!sessionId) return res.status(400).json({ message: "sessionId required" });

      const userId = (req.user as any)?.id;
      const [session] = await db.select().from(roleplaySessions).where(eq(roleplaySessions.id, Number(sessionId)));
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (session.userId !== userId) return res.status(403).json({ message: "Not your session" });

      const exchanges = await db.select().from(roleplayExchanges)
        .where(eq(roleplayExchanges.sessionId, Number(sessionId)))
        .orderBy(roleplayExchanges.createdAt);

      const scores = summarizeRoleplayScores(exchanges);
      if (session.status === "completed") return res.json({
        summary: session.coachingSummary ?? "Practice finished.",
        strengths: session.strengths ?? [], gaps: session.gaps ?? [], suggestedPhrasing: session.suggestedPhrasing ?? [], ...scores,
      });

      const exchangeSummary = exchanges.map((e, i) =>
        `Turn ${i + 1}: Rep said: "${e.repMessage.slice(0, 120)}" | Tone: ${e.toneScore}/10 | Clarity: ${e.clarityScore}/10 | Objection addressed: ${e.objectionAddressed} | Coach note: ${e.feedback || "none"}`
      ).join("\n");

      const coachMessages = [
        {
          role: "system" as const,
          content: `You are a Liberty Bancard sales coach. Analyze this roleplay session and provide a coaching summary.
Return valid JSON with:
- summary: 2-3 sentence overall assessment
- strengths: array of 2-3 specific strengths the rep demonstrated
- gaps: array of 2-3 areas to improve
- suggestedPhrasing: array of 2-3 specific phrases or lines the rep should use next time`,
        },
        {
          role: "user" as const,
          content: `Scenario: ${session.scenario}\nPersona: ${session.persona}\nTotal turns: ${exchanges.length}\nAvg tone: ${scores.avgTone ?? "Unscored"}\nAvg clarity: ${scores.avgClarity ?? "Unscored"}\nObjection addressed rate: ${scores.objectionRate ?? "Unscored"}\nScored turns: ${scores.scoredTurns}; unscored turns: ${scores.unscoredTurns}\n\nExchange log:\n${exchangeSummary}`,
        },
      ];
      let coachingResult = {
        summary: exchanges.length ? "Practice saved. Detailed coaching feedback was unavailable." : "No exchanges to analyze.",
        strengths: [] as string[], gaps: [] as string[], suggestedPhrasing: [] as string[],
      };
      if (exchanges.length) {
        try {
          const { OpenAI } = await import("openai");
          const openai = new OpenAI({
            apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
            baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
          });

          const { completion } = await logAiCall(
            { triggerType: "training-generation", actorType: (req.user as any)?.role || "agent", actorId: String(userId) },
            () => openai.chat.completions.create({ ...SMART_CHAT, messages: coachMessages, max_completion_tokens: 3000 }),
          );
          const raw = completion.choices[0]?.message?.content ?? "";
          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            const list = (value: unknown) => Array.isArray(value)
              ? value.filter((item): item is string => typeof item === "string").slice(0, 5) : [];
            if (typeof parsed.summary === "string" && parsed.summary.trim()) {
              coachingResult = { summary: parsed.summary, strengths: list(parsed.strengths), gaps: list(parsed.gaps), suggestedPhrasing: list(parsed.suggestedPhrasing) };
            }
          }
        } catch { /* Local scores remain available during a provider failure. */ }
      }

      const [saved] = await db.update(roleplaySessions).set({
        status: "completed",
        completedAt: new Date(),
        overallScore: scores.overallScore,
        coachingSummary: coachingResult.summary,
        strengths: coachingResult.strengths,
        gaps: coachingResult.gaps,
        suggestedPhrasing: coachingResult.suggestedPhrasing,
      }).where(and(
        eq(roleplaySessions.id, session.id), eq(roleplaySessions.status, "active"),
        sql`coalesce(${roleplaySessions.totalExchanges}, 0) = ${session.totalExchanges ?? 0}`,
      )).returning({ id: roleplaySessions.id });
      if (!saved) return res.status(409).json({ message: "Practice changed while the review was prepared. Open it again to see the latest result." });
      res.json({ ...coachingResult, ...scores });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Get session history for current user
  app.get("/api/training/roleplay/sessions", isDashboardUser, async (req, res) => {
    try {
      const userId = (req.user as any)?.id;
      const sessions = await db.select().from(roleplaySessions)
        .where(eq(roleplaySessions.userId, userId))
        .orderBy(desc(roleplaySessions.createdAt))
        .limit(20);
      res.json(await withRoleplayScores(sessions));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Get exchanges for a session (ownership enforced)
  app.get("/api/training/roleplay/sessions/:sessionId/exchanges", isDashboardUser, async (req, res) => {
    try {
      const userId = (req.user as any)?.id;
      const [session] = await db.select().from(roleplaySessions).where(eq(roleplaySessions.id, Number(req.params.sessionId)));
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (session.userId !== userId) return res.status(403).json({ message: "Not your session" });
      const exchanges = await db.select().from(roleplayExchanges)
        .where(eq(roleplayExchanges.sessionId, Number(req.params.sessionId)))
        .orderBy(roleplayExchanges.createdAt);
      res.json(exchanges);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === MANAGER COACHING DASHBOARD ===

  // Get all roleplay sessions across all users (admin/manager only)
  app.get("/api/training/roleplay/admin/sessions", isAdminOrManager, async (req, res) => {
    try {
      const rows = await db
        .select({
          id: roleplaySessions.id,
          userId: roleplaySessions.userId,
          scenario: roleplaySessions.scenario,
          persona: roleplaySessions.persona,
          status: roleplaySessions.status,
          totalExchanges: roleplaySessions.totalExchanges,
          overallScore: roleplaySessions.overallScore,
          coachingSummary: roleplaySessions.coachingSummary,
          strengths: roleplaySessions.strengths,
          gaps: roleplaySessions.gaps,
          suggestedPhrasing: roleplaySessions.suggestedPhrasing,
          createdAt: roleplaySessions.createdAt,
          completedAt: roleplaySessions.completedAt,
          userEmail: users.email,
          userFirstName: users.firstName,
          userLastName: users.lastName,
          userRole: users.role,
        })
        .from(roleplaySessions)
        .leftJoin(users, eq(roleplaySessions.userId, users.id))
        .orderBy(desc(roleplaySessions.createdAt))
        .limit(500);

      res.json(await withRoleplayScores(rows));
    } catch (err: any) {
      console.error("Admin roleplay sessions error:", err);
      serverError(res, err);
    }
  });

  // Get exchanges for any session (admin/manager only)
  app.get("/api/training/roleplay/admin/sessions/:sessionId/exchanges", isAdminOrManager, async (req, res) => {
    try {
      const sessionId = Number(req.params.sessionId);
      const [session] = await db.select().from(roleplaySessions).where(eq(roleplaySessions.id, sessionId));
      if (!session) return res.status(404).json({ message: "Session not found" });
      const exchanges = await db.select().from(roleplayExchanges)
        .where(eq(roleplayExchanges.sessionId, sessionId))
        .orderBy(roleplayExchanges.createdAt);
      res.json(exchanges);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === MASTER BUSINESS VAULT ===

  // Master Business Vault — check status
  app.get("/api/vault/status", isDashboardUser, async (req, res) => {
    try {
      const status = await getVaultStatus();
      res.json(status);
    } catch (error: any) {
      console.error("Vault status error:", error);
      serverError(res, error);
    }
  });

  // Master Business Vault — create/build all folders and documents
  app.post("/api/vault/setup", isAdminOrManager, async (req, res) => {
    try {
      console.log("[Vault] Starting Master Business Vault creation...");
      const result = await createMasterVault();
      console.log(`[Vault] Completed: ${result.documentsCreated}/${result.totalDocuments} docs created`);
      res.json(result);
    } catch (error: any) {
      console.error("Vault setup error:", error);
      serverError(res, error);
    }
  });
}

async function withRoleplayScores<T extends { id: number; status: string | null }>(sessions: T[]) {
  if (!sessions.length) return [];
  const turns = await db.select({
    sessionId: roleplayExchanges.sessionId,
    toneScore: roleplayExchanges.toneScore,
    clarityScore: roleplayExchanges.clarityScore,
    objectionAddressed: roleplayExchanges.objectionAddressed,
  }).from(roleplayExchanges).where(inArray(roleplayExchanges.sessionId, sessions.map(session => session.id)));
  const grouped = new Map<number, typeof turns>();
  for (const turn of turns) {
    const list = grouped.get(turn.sessionId) ?? [];
    list.push(turn);
    grouped.set(turn.sessionId, list);
  }
  return sessions.map(session => {
    const scores = summarizeRoleplayScores(grouped.get(session.id) ?? []);
    return { ...session, ...scores, overallScore: session.status === "completed" ? scores.overallScore : null };
  });
}
