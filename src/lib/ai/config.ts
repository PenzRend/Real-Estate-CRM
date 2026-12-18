import "server-only";

// Which AI services are configured. Keys stay on the server; see .env.example.

export type LlmConfig =
  | { provider: "anthropic"; model: string }
  | { provider: "openai-compatible"; baseUrl: string; apiKey: string; model: string };

export type TranscriptionConfig = { baseUrl: string; apiKey: string; model: string };

export function llmConfig(): LlmConfig | null {
  if (process.env.ANTHROPIC_API_KEY) {
    return { provider: "anthropic", model: process.env.AI_MODEL || "claude-opus-5-5" };
  }
  const { AI_BASE_URL, AI_API_KEY, AI_MODEL } = process.env;
  if (AI_BASE_URL && AI_API_KEY && AI_MODEL) {
    return { provider: "openai-compatible", baseUrl: AI_BASE_URL.replace(/\/$/, ""), apiKey: AI_API_KEY, model: AI_MODEL };
  }
  return null;
}

/**
 * A second OpenAI-compatible provider, used when the main one is out of quota
 * or down. AI_FALLBACK_MODEL may list several models, comma-separated, tried in
 * order: a "latest" alias can be overloaded for hours while its siblings answer.
 *
 * The same request (client names, emails, notes) goes to it, so it is used
 * only when AI_FALLBACK_DPA=1 says the account is a paid one covered by a
 * data processing agreement. A free tier (e.g. Gemini's, where people may
 * read the input and EEA apps are not allowed) must never get it: without the
 * flag the user sees "try again" instead.
 */
export function fallbackAllowed() {
  return process.env.AI_FALLBACK_DPA === "1";
}

export function llmFallbackConfigs(): Extract<LlmConfig, { provider: "openai-compatible" }>[] {
  const { AI_FALLBACK_BASE_URL, AI_FALLBACK_API_KEY, AI_FALLBACK_MODEL } = process.env;
  if (!fallbackAllowed() || !AI_FALLBACK_BASE_URL || !AI_FALLBACK_API_KEY || !AI_FALLBACK_MODEL) return [];
  const baseUrl = AI_FALLBACK_BASE_URL.replace(/\/$/, "");
  return AI_FALLBACK_MODEL.split(",")
    .map((m) => m.trim())
    .filter(Boolean)
    .map((model) => ({ provider: "openai-compatible" as const, baseUrl, apiKey: AI_FALLBACK_API_KEY, model }));
}

export function transcriptionConfig(): TranscriptionConfig | null {
  const baseUrl = process.env.TRANSCRIBE_BASE_URL || process.env.AI_BASE_URL;
  const apiKey = process.env.TRANSCRIBE_API_KEY || process.env.AI_API_KEY;
  const model = process.env.TRANSCRIBE_MODEL;
  return baseUrl && apiKey && model ? { baseUrl: baseUrl.replace(/\/$/, ""), apiKey, model } : null;
}

/**
 * Ask a thinking model to think briefly: Groq's gpt-oss and Gemini think at
 * length by default (measured: gemini-3.5-flash 83 s by default, 3.4 s on
 * "low", for the same one-line answer).
 */
export function lowReasoning(model: string): { reasoning_effort?: "low" } {
  return /gpt-oss|gemini/i.test(model) ? { reasoning_effort: "low" } : {};
}
