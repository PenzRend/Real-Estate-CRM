"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

/**
 * On a computer, where an SMS link opens nothing: the ready text to paste into
 * any messenger. Hidden on phones and tablets, where the SMS button does it.
 */
export function CopyTextButton({ text, className, label = "Szöveg másolása" }: { text: string; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          },
          () => setCopied(false),
        )
      }
      className={cn("hidden items-center gap-1.5 pointer-fine:inline-flex", className)}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? "Kimásolva" : label}
    </button>
  );
}
