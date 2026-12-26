/**
 * Centralized AI model name constants.
 * Update here to change the model across the entire codebase.
 * All model strings must match valid OpenAI model identifiers.
 */

export const AI_MODELS = {
  /** General-purpose high-quality model — AI advisors, proposals, blueprint generation */
  standard: "gpt-6-luna",

  /** Lightweight fast model — intent classification, enrichment, scoring, campaign copy */
  fast: "gpt-6-luna",

  /** Image generation */
  image: "gpt-image-1",

  /** Audio transcription */
  transcription: "gpt-4o-mini-transcribe",

  /** Audio response / TTS */
  audio: "gpt-audio",
} as const;

/**
 * Spread into every quick chat request. gpt-6-luna thinks by default, which adds delay and uses up small
 * answer limits, so it is turned off. The model refuses `max_tokens`; use `max_completion_tokens`, and leave
 * out `temperature` and `top_p`.
 */
export const FAST_CHAT = { model: AI_MODELS.fast, reasoning_effort: "none" } as const;

/** Spread into requests that need more care: proposals, statement analysis, disputes, articles, coaching. */
export const SMART_CHAT = { model: AI_MODELS.standard, reasoning_effort: "medium" } as const;

export type AiModelKey = keyof typeof AI_MODELS;
export type AiModelValue = (typeof AI_MODELS)[AiModelKey];
