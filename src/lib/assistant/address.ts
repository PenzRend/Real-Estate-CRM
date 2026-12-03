import { z } from "zod";

/** A spoken address made usable: "kiss anna kukac gmail pont com" → "kissanna@gmail.com"; anything else stays as said, for the agent to fix. */
export function spokenAddress(raw: string | undefined): string {
  if (!raw) return "";
  const t = raw.trim();
  if (z.string().email().safeParse(t).success) return t;
  const joined = t
    .toLowerCase()
    .replace(/\s*\b(kukac|at)\b\s*/g, "@")
    .replace(/\s*\b(pont|dot)\b\s*/g, ".")
    .replace(/\s+/g, "");
  return z.string().email().safeParse(joined).success ? joined : t;
}

/** "[link]", "[Link]", "{link}", "<link>", "[link helye]"… a placeholder the AI wrote instead of the address. */
const LINK_PLACEHOLDER = /[[{<(]\s*(?:link|url|hivatkozás)[^\]}>)\n]{0,30}[\]}>)]/gi;
const SIGN_OFF = /^\s*(?:üdvözlettel|tisztelettel|köszönettel|szívélyes üdvözlettel|szép napot|üdv)\b/im;

/**
 * The listing's real share link in the email: in place of any placeholder, else
 * before the sign-off (or at the end) unless the link is already there.
 */
/** True when the text holds a link placeholder ("[link]") rather than an address. */
export function hasLinkPlaceholder(body: string): boolean {
  LINK_PLACEHOLDER.lastIndex = 0;
  const found = LINK_PLACEHOLDER.test(body);
  LINK_PLACEHOLDER.lastIndex = 0;
  return found;
}

export function withListingLink(body: string, url: string): string {
  if (body.includes(url)) return body.replace(LINK_PLACEHOLDER, "").replace(/[ \t]+\n/g, "\n");
  if (LINK_PLACEHOLDER.test(body)) {
    LINK_PLACEHOLDER.lastIndex = 0;
    return body.replace(LINK_PLACEHOLDER, url);
  }
  const line = `Az ingatlan részletei és fotói itt láthatók:\n${url}`;
  const m = SIGN_OFF.exec(body);
  if (m) {
    const at = m.index + (m[0].length - m[0].trimStart().length);
    return `${body.slice(0, at).trimEnd()}\n\n${line}\n\n${body.slice(at)}`;
  }
  return `${body.trimEnd()}\n\n${line}`;
}
