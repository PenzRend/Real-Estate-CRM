"use client";

import { Merge } from "lucide-react";
import { useState, useTransition } from "react";
import { mergeClientsAction } from "@/app/(app)/clients/merge-actions";
import { Button } from "@/components/ui/button";
import { actionFailed } from "@/lib/action-failed";

/** "Összevonás" on the merge preview: the second press does it. */
export function ClientMergeButton({ keepId, dropId, dropName }: { keepId: string; dropId: string; dropName: string }) {
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {sure ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-text">{dropName} adatlapja törlődik, az előzményei átkerülnek. Biztosan?</p>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await mergeClientsAction(keepId, dropId).catch(actionFailed);
                // Success redirects to the kept client; only a failure comes back.
                if (r && !r.ok) {
                  setError(r.error);
                  setSure(false);
                }
              })
            }
          >
            {busy ? "Összevonás…" : "Igen, összevonom"}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setSure(false)}>
            Mégse
          </Button>
        </div>
      ) : (
        <Button className="w-fit" onClick={() => setSure(true)}>
          <Merge /> Összevonás
        </Button>
      )}
    </div>
  );
}
