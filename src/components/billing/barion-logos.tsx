import { cn } from "@/lib/cn";

// The accepted payment methods, as Barion requires on the home page and the
// payment page. The image is Barion's official smart banner (light version, for
// light backgrounds), unchanged: download.barion.com/barion/barion-smart-payment-banner-EU.zip

export function BarionLogos({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/barion-card-strip.svg" width={567} height={108} alt="Fizetés a Barionnal: Mastercard, Visa, Apple Pay, Google Pay" className="h-9 w-auto self-start" />
      <p className="text-xs text-muted">Biztonságos kártyás fizetés a Barion Payment Zrt. rendszerén keresztül.</p>
    </div>
  );
}
