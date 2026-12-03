import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: ReactNode;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div className="flex flex-col items-start gap-2 sm:gap-3">
        {eyebrow}
        <h1 className="text-[26px] leading-tight tracking-[-0.02em] sm:text-[34px]">{title}</h1>
        {/* On a phone the title says enough; the line under it only pushes the list down. */}
        {description && <p className="hidden max-w-xl text-muted sm:block">{description}</p>}
      </div>
      {actions && (
        <div
          className={cn(
            "flex shrink-0 flex-wrap items-center gap-2",
            // Phone: the everyday action keeps its words, the rest become round icon buttons (their text stays for screen readers).
            "max-sm:[&>[data-variant=secondary]]:size-10 max-sm:[&>[data-variant=secondary]]:gap-0 max-sm:[&>[data-variant=secondary]]:px-0 max-sm:[&>[data-variant=secondary]]:text-[0px]",
            "max-sm:[&>[data-variant=primary]]:ml-auto",
          )}
        >
          {actions}
        </div>
      )}
    </header>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-4 grid size-11 place-items-center rounded-xl border border-border bg-surface text-muted shadow-float">
        <Icon className="size-5" strokeWidth={1.75} />
      </div>
      <p className="font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
