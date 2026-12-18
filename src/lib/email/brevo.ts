import "server-only";
import { LEGAL } from "@/lib/legal";

// Transactional email through Brevo's API, from the flavio.hu domain (the
// same service Supabase sends the sign-up emails with). Only for emails the
// recipient asked for, such as the pilot application confirmation: Brevo
// does not allow cold outreach, and a suspended account would stop the
// sign-up emails too. Outreach goes from the admin's own mailbox.

const ENDPOINT = "https://api.brevo.com/v3/smtp/email";

export function brevoConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY);
}

export type BrevoResult = { ok: true; messageId: string | null } | { ok: false; error: string };

export async function sendBrevoEmail(m: { to: { email: string; name?: string }; subject: string; text: string; replyTo?: string }): Promise<BrevoResult> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { ok: false, error: "not_configured" };
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: process.env.BREVO_SENDER_EMAIL || "noreply@flavio.hu", name: process.env.BREVO_SENDER_NAME || "Flavio" },
        to: [{ email: m.to.email, ...(m.to.name ? { name: m.to.name } : {}) }],
        replyTo: { email: m.replyTo || LEGAL.email },
        subject: m.subject,
        textContent: m.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => null);
      return { ok: false, error: `brevo ${res.status}${detail?.code ? ` ${detail.code}` : ""}` };
    }
    const data = (await res.json().catch(() => null)) as { messageId?: string } | null;
    return { ok: true, messageId: data?.messageId ?? null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.name : "network" };
  }
}
