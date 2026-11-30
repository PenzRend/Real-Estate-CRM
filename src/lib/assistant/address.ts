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
