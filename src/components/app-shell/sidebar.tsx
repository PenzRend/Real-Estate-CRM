"use client";

import { CalendarDays, LayoutGrid, Loader2, Menu, Mic, Search, Sparkles, Users, X } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, Suspense, useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { VOICE_EVENT } from "@/components/assistant/voice-event";
import { openSearch } from "./command-palette";
import { FeedbackButton } from "./feedback-button";
import { Logo } from "./logo";
import { VoiceDock } from "@/components/assistant/voice-dock";
import { useChatUnread } from "@/components/chat/use-chat-unread";
import { navItems, teamNavItems, type NavItem } from "./nav-items";

/** A small spinner on the clicked item while its page is still loading (only shows when that takes a moment). */
function PendingDot() {
  const { pending } = useLinkStatus();
  return (
    <Loader2 aria-hidden className={cn("ml-auto size-3.5 animate-spin text-subtle transition-opacity", pending ? "opacity-100 delay-150" : "opacity-0")} />
  );
}

function NavList({
  pathname,
  onNavigate,
  items = navItems,
  label = "Fő navigáció",
  roomy = false,
}: {
  pathname: string | null;
  onNavigate?: () => void;
  items?: NavItem[];
  label?: string;
  /** The phone menu: rows tall enough for a thumb. */
  roomy?: boolean;
}) {
  // The clicked item lights up at once, before its page has loaded; it is dropped as soon as the URL changes.
  const [clicked, setClicked] = useState<{ href: string; on: string | null } | null>(null);
  const current = clicked && clicked.on === pathname ? clicked.href : pathname;
  const unread = useChatUnread(pathname);
  return (
    <nav aria-label={label} className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon, also = [], children }) => {
        const active = current != null && [href, ...also].some((h) => current === h || current.startsWith(`${h}/`));
        return (
          <Fragment key={href}>
            <Link
              href={href}
              onClick={() => {
                setClicked({ href, on: pathname });
                onNavigate?.();
              }}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-full px-3.5 transition-colors",
                roomy ? "py-3 text-[15px]" : "py-2 text-sm",
                active ? "bg-surface-strong font-medium text-ink" : "text-muted hover:bg-surface hover:text-ink",
              )}
            >
              <Icon className={roomy ? "size-5" : "size-[18px]"} strokeWidth={active ? 2 : 1.75} />
              {label}
              {href === "/messages" && unread > 0 && (
                <span
                  className="pop-in grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-medium text-white"
                  aria-label={`${unread} olvasatlan`}
                >
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
              <PendingDot />
            </Link>
            {/* The open item's sub-pages, branching off below it. */}
            {active && children && (
              <ul className="reveal relative mt-0.5 mb-1 ml-[1.45rem] flex flex-col gap-0.5 pl-3.5 before:absolute before:top-0 before:bottom-[1.05rem] before:left-0 before:w-px before:bg-border-strong">
                {children.map((c) => {
                  const on = current != null && (current === c.href || (!c.exact && current.startsWith(`${c.href}/`)));
                  return (
                    <li key={c.href}>
                      <Link
                        href={c.href}
                        onClick={() => {
                          setClicked({ href: c.href, on: pathname });
                          onNavigate?.();
                        }}
                        aria-current={on ? "page" : undefined}
                        className={cn(
                          "relative flex items-center rounded-full px-3 py-1.5 text-[13px] transition-colors",
                          "before:absolute before:top-1/2 before:-left-3.5 before:h-px before:w-3 before:bg-border-strong",
                          on ? "bg-surface font-medium text-ink" : "text-muted hover:text-ink",
                        )}
                      >
                        {c.label}
                        <PendingDot />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}

function ActiveNavList({ onNavigate, items, roomy }: { onNavigate?: () => void; items?: NavItem[]; roomy?: boolean }) {
  return <NavList pathname={usePathname()} onNavigate={onNavigate} items={items} roomy={roomy} label={items === teamNavItems ? "Csapat" : undefined} />;
}

/** The URL is request data, so the highlight streams in; the links render immediately. */
function NavLinks({ onNavigate, items, roomy }: { onNavigate?: () => void; items?: NavItem[]; roomy?: boolean }) {
  return (
    <Suspense fallback={<NavList pathname={null} onNavigate={onNavigate} items={items} roomy={roomy} />}>
      <ActiveNavList onNavigate={onNavigate} items={items} roomy={roomy} />
    </Suspense>
  );
}

/** Chat and the office's numbers: only for offices with colleagues (the layout decides). */
export function TeamNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="px-3.5 pt-2 text-[11px] font-medium tracking-wide text-subtle uppercase">Csapat</p>
      <NavLinks onNavigate={onNavigate} items={teamNavItems} />
    </div>
  );
}

/**
 * The one main button: tell Flavio what happened ("beszéltem Kiss Annával…")
 * or what to do ("írj fel egy feladatot holnapra"). The assistant opens,
 * listens, saves the conversation, the client's needs and tasks, and asks
 * what's missing.
 */
function VoiceButton({ onNavigate, compact = false }: { onNavigate?: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => {
        onNavigate?.();
        window.dispatchEvent(new Event(VOICE_EVENT));
      }}
      title="Mondd el, mi történt vagy mit tegyen – például: „beszéltem Kiss Annával, 3 szobást keres”"
      aria-label="Mondd Flaviónak"
      className={cn("flavio-cta group flex items-center rounded-full text-sm font-medium text-white", compact ? "h-9 gap-1.5 pl-1 pr-3.5" : "h-12 gap-2.5 pl-1.5 pr-4")}
    >
      <span className={cn("flavio-cta-mic relative grid shrink-0 place-items-center rounded-full bg-accent", compact ? "size-7" : "size-9")}>
        <Mic className="size-4 transition-transform group-hover:scale-110" />
      </span>
      {compact ? (
        "Flavio"
      ) : (
        <span className="flex min-w-0 flex-col items-start leading-tight">
          <span className="flex items-center gap-1">
            Mondd Flaviónak <Sparkles className="size-3.5 text-[#9db8ff]" />
          </span>
          <span className="truncate text-[11px] font-normal text-white/60">Hívás, ügyfél, teendő – bármi</span>
        </span>
      )}
    </button>
  );
}

/** Opens Ctrl+K search: anything by name, address, phone, reference. */
function SearchButton({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        onNavigate?.();
        openSearch();
      }}
      className="flex h-10 items-center gap-2.5 rounded-full border border-border px-3.5 text-sm text-muted transition-colors hover:border-border-strong hover:text-ink"
    >
      <Search className="size-4" />
      <span className="flex-1 text-left">Keresés</span>
      <kbd className="hidden rounded border border-border px-1 text-[10px] text-subtle lg:inline">Ctrl K</kbd>
    </button>
  );
}

export function Sidebar({ account, team, plan }: { account: ReactNode; team?: ReactNode; plan?: ReactNode }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-8 border-r border-border px-4 py-6 lg:flex">
      <div className="flex justify-center px-2">
        <Logo />
      </div>
      <div className="flex flex-col gap-4">
        <VoiceDock />
        <SearchButton />
        <NavLinks />
        {team}
      </div>
      <div className="mt-auto flex flex-col gap-3">
        {plan}
        <FeedbackButton />
        {account}
      </div>
    </aside>
  );
}

/**
 * Pages with their own bar at the bottom (a form's save bar, a contract's
 * approve bar, a chat's message box): there the phone's bottom bar would
 * cover it, so it steps aside.
 */
const ownBottomBar = (path: string) =>
  /\/(new|edit)$/.test(path) ||
  path.startsWith("/interactions/") ||
  /^\/contracts\/(?!templates)[^/]+$/.test(path) ||
  /^\/documents\/templates\/[^/]+$/.test(path) ||
  /^\/(clients|properties)\/import/.test(path) ||
  path === "/messages" ||
  path === "/assistant";

const TABS = [
  { href: "/dashboard", label: "Áttekintés", icon: LayoutGrid },
  { href: "/clients", label: "Ügyfelek", icon: Users },
  { href: "/calendar", label: "Naptár", icon: CalendarDays },
] as const;

/**
 * The phone's bottom bar: the screens an agent opens all day, "Mondd
 * Flaviónak" in the middle (the only assistant button on a phone), and the
 * full menu.
 */
function BottomBar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname() ?? "";
  const hidden = ownBottomBar(pathname);
  // The page and the toasts keep clear of the bar while it is on screen (below the computer layout).
  useEffect(() => {
    const html = document.documentElement;
    const narrow = window.matchMedia("(max-width: 1023.98px)");
    const apply = () => {
      if (!hidden && narrow.matches) html.style.setProperty("--bottom-bar", "calc(4rem + env(safe-area-inset-bottom))");
      else html.style.removeProperty("--bottom-bar");
    };
    apply();
    narrow.addEventListener("change", apply);
    return () => {
      narrow.removeEventListener("change", apply);
      html.style.removeProperty("--bottom-bar");
    };
  }, [hidden]);
  if (hidden) return null;
  const tab = (t: (typeof TABS)[number]) => {
    const on = pathname === t.href || pathname.startsWith(`${t.href}/`);
    return (
      <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={cn("flex flex-1 flex-col items-center gap-1 pt-2 pb-2 text-[11px]", on ? "font-medium text-ink" : "text-muted")}>
        <TabIcon icon={t.icon} on={on} />
        {t.label}
      </Link>
    );
  };
  return (
    <nav
      aria-label="Gyors navigáció"
      className="fixed inset-x-0 bottom-0 z-30 flex items-center border-t border-border/70 bg-background/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      {tab(TABS[0])}
      {tab(TABS[1])}
      <div className="flex flex-1 justify-center">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(VOICE_EVENT))}
          aria-label="Mondd Flaviónak"
          className="flavio-cta-mic relative grid size-12 place-items-center rounded-full bg-accent text-white shadow-[0_8px_18px_-8px_rgb(61_111_242/0.8)] transition-transform active:scale-95"
        >
          <Mic className="size-[22px]" />
        </button>
      </div>
      {tab(TABS[2])}
      <button type="button" onClick={onMenu} className="flex flex-1 flex-col items-center gap-1 pt-2 pb-2 text-[11px] text-muted">
        <TabIcon icon={Menu} on={false} />
        Menü
      </button>
    </nav>
  );
}

/** A tab's icon; the open tab sits on a soft pill, as phones do it. */
function TabIcon({ icon: Icon, on }: { icon: typeof Menu; on: boolean }) {
  return (
    <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", on && "bg-surface-strong")}>
      <Icon className="size-5" strokeWidth={on ? 2 : 1.75} />
    </span>
  );
}

/** Where the bottom bar steps aside, the menu and the assistant are up in the header. */
function HeaderFallbacks({ open, onMenu }: { open: boolean; onMenu: () => void }) {
  const pathname = usePathname() ?? "";
  if (!ownBottomBar(pathname)) return null;
  return (
    <>
      <VoiceButton compact />
      <button type="button" onClick={onMenu} className="grid size-9 place-items-center rounded-full border border-border text-ink" aria-label="Menü megnyitása" aria-expanded={open}>
        <Menu className="size-4" />
      </button>
    </>
  );
}

export function MobileNav({ account, team, plan }: { account: ReactNode; team?: ReactNode; plan?: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      {/* Sticky on the outer element: inside a wrapper only as tall as itself it would scroll away. */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur lg:hidden">
        <Logo />
        <div className="flex items-center gap-2">
          <button type="button" onClick={openSearch} className="grid size-9 place-items-center rounded-full border border-border text-ink" aria-label="Keresés">
            <Search className="size-4" />
          </button>
          <Suspense fallback={null}>
            <HeaderFallbacks open={open} onMenu={() => setOpen(true)} />
          </Suspense>
        </div>
      </div>
      {/* The address is request data: read behind Suspense, so the rest of the page stays prerendered. */}
      <Suspense fallback={null}>
        <BottomBar onMenu={() => setOpen(true)} />
      </Suspense>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menü">
          <button type="button" className="drawer-backdrop absolute inset-0 bg-ink/20" aria-label="Menü bezárása" onClick={() => setOpen(false)} />
          {/* Scrolls on its own: an expanded section must not push the bottom out of reach. */}
          <div className="drawer-panel absolute inset-y-0 right-0 flex w-80 max-w-[88vw] flex-col gap-6 overflow-y-auto overscroll-contain rounded-l-3xl bg-background px-4 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-float">
            <div className="flex items-center justify-between px-2">
              <Logo />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface"
                aria-label="Menü bezárása"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex flex-col gap-4">
              {/* No "Mondd Flaviónak" here: the bottom bar's microphone (or the header's, where the bar steps aside) is always in reach. */}
              <NavLinks onNavigate={() => setOpen(false)} roomy />
              {/* Streamed from the server, so it closes the menu itself when a link is followed. */}
              <div onClick={(e) => (e.target as Element).closest("a") && setOpen(false)}>{team}</div>
            </div>
            <div className="mt-auto flex flex-col gap-3">
              <div onClick={(e) => (e.target as Element).closest("a") && setOpen(false)}>{plan}</div>
              <FeedbackButton />
              {account}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
