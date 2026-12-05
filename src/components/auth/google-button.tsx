"use client";

import { useFormStatus } from "react-dom";
import { signInWithGoogle } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

/** Off until the Google provider is set up in Supabase (NEXT_PUBLIC_GOOGLE_AUTH=1). */
export const googleAuthEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.28a7.2 7.2 0 0 1 0-4.56V6.61H1.28a12 12 0 0 0 0 10.78l4.01-3.11Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77Z" />
    </svg>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="secondary" size="lg" className="w-full" disabled={pending}>
      <GoogleLogo /> {pending ? "Átirányítás…" : "Folytatás Google-fiókkal"}
    </Button>
  );
}

/**
 * "Folytatás Google-fiókkal", above the email form. A new account is made on
 * the first sign-in, so the terms notice is shown here; the callback records
 * the acceptance (src/app/auth/callback/route.ts).
 */
export function GoogleSignIn({ next, codeHint }: { next?: string; codeHint?: boolean }) {
  if (!googleAuthEnabled) return null;
  return (
    <div className="mt-8 flex flex-col gap-3">
      <form action={signInWithGoogle}>
        {next && <input type="hidden" name="next" value={next} />}
        <Submit />
      </form>
      <p className="text-xs leading-snug text-muted">
        Új fióknál a folytatással elfogadod az{" "}
        <a href="/aszf" target="_blank" className="font-medium text-ink underline underline-offset-2">
          ÁSZF-et
        </a>{" "}
        és az{" "}
        <a href="/adatfeldolgozas" target="_blank" className="font-medium text-ink underline underline-offset-2">
          Adatfeldolgozási feltételeket
        </a>
        , és megismered az{" "}
        <a href="/adatvedelem" target="_blank" className="font-medium text-ink underline underline-offset-2">
          Adatkezelési tájékoztatót
        </a>
        .{codeHint && " Meghívókódot a fiók létrehozása után, a fizetési oldalon adhatsz meg."}
      </p>
      <div className="mt-3 flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-border" />
        vagy e-mail-címmel
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
