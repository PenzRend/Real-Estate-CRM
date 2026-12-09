// Outreach email templates: {{mezo}} placeholders filled from the prospect.
// Pure, so the admin page can preview exactly what will be sent.

export const OUTREACH_FIELDS = [
  { key: "keresztnev", label: "Keresztnév", hint: "a név utolsó tagja: Kovács Anna → Anna" },
  { key: "nev", label: "Teljes név", hint: "" },
  { key: "iroda", label: "Iroda", hint: "" },
  { key: "varos", label: "Város", hint: "" },
  { key: "szemelyes", label: "Személyes sor", hint: "pl. Láttam a hirdetéseidet…" },
  { key: "kod", label: "Meghívókód", hint: "küldéskor készül, ha még nincs" },
  { key: "link", label: "Regisztrációs link", hint: "a kóddal együtt" },
  { key: "bemutato", label: "Bemutató oldal", hint: "/bemutato" },
] as const;

export type OutreachFieldKey = (typeof OUTREACH_FIELDS)[number]["key"];

export type TemplateProspect = {
  fullName: string;
  agency: string | null;
  city: string | null;
  personalNote: string | null;
};

const PLACEHOLDER = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;

/** Hungarian names put the given name last: "Kovács Anna" → "Anna". "dr." and similar are skipped. */
export function firstName(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((p) => p && !/^(dr|ifj|id|özv)\.?$/i.test(p));
  return parts.length ? parts[parts.length - 1] : "";
}

export function fieldValues(p: TemplateProspect, ctx: { code: string | null; origin: string }): Record<OutreachFieldKey, string> {
  return {
    keresztnev: firstName(p.fullName),
    nev: p.fullName.trim(),
    iroda: p.agency?.trim() ?? "",
    varos: p.city?.trim() ?? "",
    szemelyes: p.personalNote?.trim() ?? "",
    kod: ctx.code ?? "",
    link: ctx.code ? `${ctx.origin}/signup?code=${ctx.code}` : "",
    bemutato: `${ctx.origin}/bemutato`,
  };
}

/** Which fields the template uses (to know whether a code must be made first). */
export function usedFields(...texts: string[]): string[] {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(PLACEHOLDER)) out.add(m[1].toLowerCase());
  return [...out];
}

/**
 * The email for one prospect. `missing` lists the placeholders left without a
 * value (an unknown name, or an empty field such as the personal line): such
 * an email is not sent.
 */
export function renderTemplate(
  tpl: { subject: string; body: string },
  values: Record<string, string>,
): { subject: string; body: string; missing: string[] } {
  const missing = new Set<string>();
  const fill = (text: string) =>
    text.replace(PLACEHOLDER, (whole, raw: string) => {
      const key = raw.toLowerCase();
      const value = values[key];
      if (value == null || value === "") {
        missing.add(key);
        return whole;
      }
      return value;
    });
  return { subject: fill(tpl.subject).replace(/\s+/g, " ").trim(), body: fill(tpl.body).trim(), missing: [...missing] };
}

/** Pasted rows "Név; e-mail; iroda; város; személyes sor" (tab, ; or , separated), one per line. */
export function parseProspectLines(text: string): {
  rows: { fullName: string; email: string; agency: string | null; city: string | null; personalNote: string | null }[];
  errors: string[];
} {
  const rows: { fullName: string; email: string; agency: string | null; city: string | null; personalNote: string | null }[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const sep = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
    const cells = line.split(sep).map((c) => c.trim());
    const emailAt = cells.findIndex((c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c));
    if (emailAt < 0) return errors.push(`${i + 1}. sor: nincs benne e-mail-cím.`);
    const email = cells[emailAt].toLowerCase();
    const rest = cells.filter((_, j) => j !== emailAt);
    const fullName = rest[0] ?? "";
    if (!fullName) return errors.push(`${i + 1}. sor: hiányzik a név.`);
    if (seen.has(email)) return errors.push(`${i + 1}. sor: ${email} kétszer szerepel.`);
    seen.add(email);
    rows.push({ fullName: fullName.slice(0, 200), email, agency: rest[1] || null, city: rest[2] || null, personalNote: rest.slice(3).join(sep === "," ? ", " : "; ") || null });
  });
  return { rows, errors };
}
