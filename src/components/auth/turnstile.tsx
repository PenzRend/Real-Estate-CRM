"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

// Cloudflare Turnstile (bot check) on the sign-up, sign-in and password reset
// forms. Supabase verifies the token when CAPTCHA protection is on in its
// dashboard. Without a site key nothing renders and the forms work as before.
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string | undefined;
  reset: (id?: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * The widget, with its token in a hidden `captcha_token` input. A token works
 * once: a new `resetKey` (e.g. the action's returned state after a failed
 * submit) asks for a fresh one.
 */
export function Turnstile({ resetKey }: { resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const widget = useRef<string | null>(null);
  const lastKey = useRef(resetKey);

  const setToken = (token: string) => {
    if (input.current) input.current.value = token;
  };

  const mount = () => {
    if (!SITE_KEY || !box.current || !window.turnstile || widget.current) return;
    widget.current =
      window.turnstile.render(box.current, {
        sitekey: SITE_KEY,
        language: "hu",
        size: "flexible",
        callback: (token: string) => setToken(token),
        "expired-callback": () => setToken(""),
        "error-callback": () => setToken(""),
      }) ?? null;
  };

  // Each widget mounts itself once the script is there: next/script calls
  // onReady for only one of several widgets sharing the script, and not again
  // after a remount, so wait for window.turnstile instead.
  useEffect(() => {
    if (!SITE_KEY) return;
    mount();
    const poll = window.setInterval(() => {
      mount();
      if (widget.current) window.clearInterval(poll);
    }, 200);
    return () => {
      window.clearInterval(poll);
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, []);

  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    setToken("");
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetKey]);

  if (!SITE_KEY) return null;
  return (
    <>
      <input ref={input} type="hidden" name="captcha_token" defaultValue="" />
      <div ref={box} className="min-h-[65px]" />
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" />
    </>
  );
}
