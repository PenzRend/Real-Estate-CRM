// What a pilot applicant reads and accepts on the second page of the form.
// The version is stored with the application, so it is clear later which
// wording someone agreed to. Change the version whenever a text changes.

export const PILOT_TERMS_VERSION = "2026-12-18";

/** "Mi fog történni?": the steps after applying. */
export const PILOT_STEPS = [
  { title: "Átnézem a jelentkezésed", text: "Minden jelentkezést személyesen olvasok el, és körülbelül 10 ingatlanost választok ki a tesztkörbe." },
  { title: "E-mailben értesítelek", text: "Ha bekerültél, megírom; ha most nem fér bele, azt is, és a következő körben elsőként szólok." },
  { title: "Január 15., 10:00 – indulás", text: "A kiválasztottak ekkor kapják meg e-mailben a meghívókódot és a regisztrációs linket." },
  { title: "30 nap ingyen", text: "Saját, zárt munkaterület, kártya nélkül. Az indulásban (postafiók, ügyfelek átvétele) személyesen segítek." },
  { title: "A végén egy rövid hívás", text: "Megbeszéljük, mi működött és mi nem. Utána eldöntöd, maradsz-e; semmi nem fordul át magától fizetősbe." },
] as const;

/** The acknowledgments; every one is required to apply. */
export const PILOT_ACKS = [
  {
    name: "ackTest",
    text: "Tudomásul veszem, hogy a Flavio a pilot alatt tesztverzió: előfordulhatnak hibák és kiesések, a funkciók változhatnak vagy megszűnhetnek, és adatvesztés is történhet. Az ügyfeleim fontos adatairól saját másolatot is tartok.",
    error: "Fogadd el, hogy a pilot alatt a Flavio tesztverzió.",
  },
  {
    name: "ackConfidential",
    text: "Vállalom, hogy a pilot során megismert, nem nyilvános információkat (funkciók, képernyők, tervek, árak) nem adom tovább és nem teszem közzé.",
    error: "Fogadd el a titoktartást.",
  },
  {
    name: "ackTestimonial",
    text: "Vállalom, hogy a pilot végén részt veszek egy rövid visszajelző hívásban. Hozzájárulok, hogy az ebből készült ajánlást (idézet, nevem és irodám, felvétel esetén a felvétel) a jóváhagyásom után a Flavio marketingjében felhasználjátok.",
    error: "Fogadd el a pilot végi visszajelző hívást.",
  },
] as const;

export type PilotAckName = (typeof PILOT_ACKS)[number]["name"];
