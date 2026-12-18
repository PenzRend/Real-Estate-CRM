// Where ID-document photos may go. A photo of an ID card is high-risk data
// (face, signature, document number), so the scan runs only when all of these
// hold, checked on the server for every scan:
// - ID_SCAN_ENABLED=1: switched on deliberately, once the provider's data
//   processing agreement, EU processing and zero retention are in place;
// - its own AI_VISION_BASE_URL, AI_VISION_API_KEY and AI_VISION_MODEL: never
//   the main AI provider's address by accident (moving the chat AI must not
//   move ID photos with it);
// - the address's host is on the approved list (ID_SCAN_ALLOWED_HOSTS,
//   comma-separated; by default Mistral's EU-hosted API).
// Otherwise the identification form is filled in by hand. Pure, for tests.

export const DEFAULT_ID_SCAN_HOSTS = ["api.mistral.ai", "api.eu.mistral.ai"];

export type VisionConfig = { baseUrl: string; apiKey: string; model: string };

type Env = Record<string, string | undefined>;

export function idScanConfig(env: Env): VisionConfig | null {
  if (env.ID_SCAN_ENABLED !== "1") return null;
  const baseUrl = env.AI_VISION_BASE_URL?.trim().replace(/\/+$/, "");
  const apiKey = env.AI_VISION_API_KEY?.trim();
  const model = env.AI_VISION_MODEL?.trim();
  if (!baseUrl || !apiKey || !model) return null;
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const allowed = env.ID_SCAN_ALLOWED_HOSTS?.trim()
    ? env.ID_SCAN_ALLOWED_HOSTS.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
    : DEFAULT_ID_SCAN_HOSTS;
  if (!allowed.includes(url.hostname.toLowerCase())) return null;
  return { baseUrl, apiKey, model };
}
