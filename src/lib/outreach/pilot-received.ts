// The "megkaptam a jelentkezésed" email that goes to a pilot applicant right
// after the form, through Brevo. Pure: the text comes from the admin's
// "Pilot visszaigazolás" template (or the built-in one), and a copy of the
// acknowledgments the applicant ticked is always added at the end.

import { PILOT_ACKS, PILOT_TERMS_VERSION } from "@/lib/outreach/pilot-terms";
import { fieldValues, renderTemplate } from "@/lib/outreach/template";

/** The built-in text, also the Admin starter. No code in it: codes go out on 15 January. */
export const PILOT_RECEIVED_STARTER = {
  name: "Pilot visszaigazolás",
  subject: "Megkaptam a Flavio pilot jelentkezésed",
  body: `Szia {{keresztnev}}!

Köszönöm, hogy jelentkeztél a Flavio pilotra, megkaptam a jelentkezésed.

Minden jelentkezést személyesen nézek át, és körülbelül 10 ingatlanost választok ki. E-mailben értesítelek, hogy bekerültél-e. A pilot január 15-én 10 órakor indul: a kiválasztottak akkor kapják meg a meghívókódot és a regisztrációs linket.

Addig is megnézheted, hogyan működik: {{bemutato}}

Ha kérdésed van, csak válaszolj erre a levélre.

Üdv,
Orosz Géza
Flavio – www.flavio.hu`,
};

/** The applicant's own copy of what they accepted on the form. */
export function acknowledgmentsCopy(acceptedAt: Date): string {
  const day = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", dateStyle: "long", timeStyle: "short" }).format(acceptedAt);
  return [
    `A jelentkezéskor (${day}) ezeket fogadtad el:`,
    ...PILOT_ACKS.map((a) => `– ${a.text}`),
    `(Feltételek változata: ${PILOT_TERMS_VERSION})`,
  ].join("\n");
}

/**
 * The confirmation for one applicant. A template that would leave a field
 * empty, or that tries to hand out a code, is set aside for the built-in text.
 */
export function pilotReceivedEmail(
  tpl: { subject: string; body: string } | null,
  applicant: { fullName: string; agency: string | null; city: string | null },
  ctx: { origin: string; acceptedAt: Date },
): { subject: string; text: string; usedTemplate: boolean } {
  const values = { ...fieldValues({ ...applicant, personalNote: null }, { code: null, origin: ctx.origin }) };
  let usedTemplate = Boolean(tpl);
  let r = tpl ? renderTemplate(tpl, values) : null;
  if (!r || r.missing.length) {
    usedTemplate = false;
    r = renderTemplate(PILOT_RECEIVED_STARTER, values);
  }
  return { subject: r.subject, text: `${r.body}\n\n---\n${acknowledgmentsCopy(ctx.acceptedAt)}`, usedTemplate };
}
