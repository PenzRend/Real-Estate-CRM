// Whether the account can sign in with a password at all: someone who signed
// up with Google has none until they set one with "Elfelejtett jelszó".

export const NO_PASSWORD_HINT =
  "Google-fiókkal lépsz be, ezért még nincs jelszavad. Jelentkezz ki, és a belépésnél az „Elfelejtett jelszó” linkkel állíts be egyet.";

/** From the Supabase user's app_metadata (provider, providers). Unknown means yes. */
export function hasPasswordLogin(appMetadata: unknown): boolean {
  const meta = (appMetadata ?? {}) as { provider?: unknown; providers?: unknown };
  const providers = Array.isArray(meta.providers)
    ? meta.providers.filter((p): p is string => typeof p === "string")
    : typeof meta.provider === "string"
      ? [meta.provider]
      : [];
  return providers.length === 0 || providers.includes("email");
}
