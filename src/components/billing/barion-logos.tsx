import { cn } from "@/lib/cn";

// The accepted payment methods, as Barion requires on the home page and the
// payment page. The image is Barion's official card strip, unchanged.

export function BarionLogos({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/barion-card-strip.svg"
        alt="Barion: elfogadott fizetési módok"
        className={cn("h-7 w-auto self-start", dark && "rounded bg-white p-1")}
      />
      <p className={cn("text-xs", dark ? "text-white/50" : "text-muted")}>Biztonságos kártyás fizetés a Barion Payment Zrt. rendszerén keresztül.</p>
    </div>
  );
}
