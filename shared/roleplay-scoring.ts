interface TurnScores {
  toneScore: number | null;
  clarityScore: number | null;
  objectionAddressed: boolean | null;
}

export function isRoleplayScore(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 10;
}

export function summarizeRoleplayScores(turns: readonly TurnScores[]) {
  const scored = turns.filter(turn => isRoleplayScore(turn.toneScore) && isRoleplayScore(turn.clarityScore));
  const average = (key: "toneScore" | "clarityScore") =>
    scored.length ? scored.reduce((sum, turn) => sum + (turn[key] ?? 0), 0) / scored.length : null;
  const tone = average("toneScore");
  const clarity = average("clarityScore");
  const objectionScores = scored.filter(turn => typeof turn.objectionAddressed === "boolean");
  return {
    avgTone: tone === null ? null : Math.round(tone * 10) / 10,
    avgClarity: clarity === null ? null : Math.round(clarity * 10) / 10,
    overallScore: tone === null || clarity === null ? null : Math.round((tone + clarity) / 2),
    objectionRate: objectionScores.length
      ? Math.round(objectionScores.filter(turn => turn.objectionAddressed).length * 100 / objectionScores.length)
      : null,
    scoredTurns: scored.length,
    unscoredTurns: turns.length - scored.length,
  };
}

export function parseRoleplayTurn(raw: string) {
  const marker = /(?:^|\n)\s*(?:```(?:json)?\s*)?SCORE_JSON:\s*/i.exec(raw);
  if (!marker) return { merchantReply: raw.trim(), score: null, error: "MISSING_SCORE_JSON" as const };
  const merchantReply = raw.slice(0, marker.index).trim();
  try {
    const input: unknown = JSON.parse(raw.slice(marker.index + marker[0].length).replace(/\s*```\s*$/, ""));
    if (!input || typeof input !== "object") throw new Error("Invalid score");
    const { toneScore, clarityScore, objectionAddressed, feedback } = input as Record<string, unknown>;
    if (!isRoleplayScore(toneScore) || !isRoleplayScore(clarityScore) || typeof objectionAddressed !== "boolean"
      || typeof feedback !== "string" || !feedback.trim()) throw new Error("Invalid score");
    return { merchantReply, score: { toneScore, clarityScore, objectionAddressed, feedback: feedback.trim().slice(0, 1000) }, error: null };
  } catch {
    return { merchantReply, score: null, error: "MALFORMED_SCORE_JSON" as const };
  }
}
