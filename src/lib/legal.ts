// Who runs Flavio, for the legal pages (ÁSZF, adatkezelési tájékoztató,
// adatfeldolgozási feltételek). The details are public; the environment can
// override them, and the tax and registry numbers come only from there.

export const LEGAL = {
  name: process.env.LEGAL_NAME || "Orosz Géza egyéni vállalkozó",
  address: process.env.LEGAL_ADDRESS || "3950 Sárospatak, Téglagyár utca 2.",
  email: process.env.PRIVACY_EMAIL || "info@flavio.hu",
  phone: process.env.LEGAL_PHONE || null,
  taxNumber: process.env.LEGAL_TAX_NUMBER || null,
  registryNumber: process.env.LEGAL_REGISTRY_NUMBER || null,
} as const;

/** The legal pages' version: what an account accepted at sign-up. Change it when the ÁSZF or the DPA changes. */
export const TERMS_VERSION = "2026-12-18";
export const TERMS_UPDATED = "2026. december 18.";

export const LEGAL_LINKS = [
  { href: "/aszf", label: "ÁSZF" },
  { href: "/adatfeldolgozas", label: "Adatfeldolgozási feltételek" },
  { href: "/adatvedelem", label: "Adatvédelem" },
] as const;
