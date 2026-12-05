"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { Input } from "@/components/ui/form";

/** A password field with a show/hide button. */
export function PasswordInput({ className, onChange, strength, ...props }: Omit<ComponentProps<"input">, "type"> & { strength?: boolean }) {
  const [shown, setShown] = useState(false);
  const [value, setValue] = useState("");
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Input
          {...props}
          type={shown ? "text" : "password"}
          className={cn("pr-11", className)}
          onChange={(e) => {
            setValue(e.target.value);
            onChange?.(e);
          }}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Jelszó elrejtése" : "Jelszó megjelenítése"}
          aria-pressed={shown}
          aria-controls={props.id}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
        >
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {strength && <StrengthMeter value={value} />}
    </div>
  );
}

const levels = [
  { label: "Túl rövid", tone: "bg-danger", text: "text-danger" },
  { label: "Gyenge", tone: "bg-danger", text: "text-danger" },
  { label: "Elfogadható", tone: "bg-warning", text: "text-warning" },
  { label: "Jó", tone: "bg-success", text: "text-success" },
  { label: "Erős", tone: "bg-success", text: "text-success" },
] as const;

/** 0 = under 8 characters, then 1–4 by length and character variety. */
export function passwordScore(pw: string): 0 | 1 | 2 | 3 | 4 {
  if (pw.length < 8) return 0;
  const kinds = [/[a-záéíóöőúüű]/, /[A-ZÁÉÍÓÖŐÚÜŰ]/, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(pw)).length;
  let score = kinds >= 3 ? 2 : 1;
  if (pw.length >= 12) score++;
  if (pw.length >= 16 && kinds >= 2) score++;
  // The same character over and over, or a well-known one, is weak whatever its length.
  if (/^(.)\1+$/.test(pw) || /^(12345678|password|jelszo|qwertz|qwerty)/i.test(pw)) score = 1;
  return Math.min(score, 4) as 1 | 2 | 3 | 4;
}

function StrengthMeter({ value }: { value: string }) {
  if (!value) return null;
  const score = passwordScore(value);
  const l = levels[score];
  return (
    <div className="flex items-center gap-2" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn("h-1 flex-1 rounded-full", i <= Math.max(score, 1) ? l.tone : "bg-border")} />
        ))}
      </div>
      <span className={cn("text-xs", l.text)}>{l.label}</span>
    </div>
  );
}
