"use client";

import { Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { createTaskAction, type TaskFormState } from "@/app/(app)/(teendok)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { taskPriorityLabels } from "@/lib/i18n/labels";
import type { Option } from "@/lib/db/activity";

/** One-line task entry: title, due time, priority, optional client and listing. */
export function NewTaskForm({
  clients,
  properties = [],
  defaultClientId,
  autoFocus,
}: {
  clients: Option[];
  properties?: Option[];
  defaultClientId?: string;
  autoFocus?: boolean;
}) {
  const [state, action, pending] = useActionState<TaskFormState, FormData>(createTaskAction, {});
  const title = useRef<HTMLInputElement>(null);
  const v = state.values ?? {};
  const errors = state.errors ?? {};

  // After a successful save the form remounts empty; keep typing flow going.
  useEffect(() => {
    if (state.saved) title.current?.focus();
  }, [state.saved]);

  return (
    <form action={action} key={state.saved ?? 0} className="rounded-2xl border border-border bg-background p-3" noValidate>
      <div className="flex flex-col gap-2 lg:flex-row">
        <Input
          ref={title}
          name="title"
          placeholder="Új feladat, pl. Visszahívni Pétert"
          aria-label="Feladat"
          autoFocus={autoFocus}
          defaultValue={v.title}
          aria-invalid={errors.title ? true : undefined}
          className="flex-1"
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex">
          <Input name="due_at" type="datetime-local" aria-label="Határidő" defaultValue={v.due_at} className="col-span-2 sm:col-span-1 lg:w-52" />
          <Select name="priority" aria-label="Prioritás" defaultValue={v.priority || "normal"} className="lg:w-32">
            {Object.entries(taskPriorityLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Select name="client_id" aria-label="Ügyfél" defaultValue={v.client_id ?? defaultClientId ?? ""} className="lg:w-44">
            <option value="">Ügyfél nélkül</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select name="property_id" aria-label="Ingatlan" defaultValue={v.property_id ?? ""} className="lg:w-44">
            <option value="">Ingatlan nélkül</option>
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}{p.detail ? ` – ${p.detail}` : ""}</option>)}
          </Select>
          <Button type="submit" disabled={pending} className="h-11">
            <Plus /> {pending ? "Mentés…" : "Hozzáadás"}
          </Button>
        </div>
      </div>
      {(state.formError || Object.keys(errors).length > 0) && (
        <p role="alert" className="mt-2 px-1 text-xs text-danger">
          {state.formError ?? Object.values(errors)[0]}
        </p>
      )}
    </form>
  );
}

/** The form on the Feladatok page; the sidebar's "Új feladat" link (?new=1) puts the cursor in it. */
export function TasksPageForm({ clients, properties }: { clients: Option[]; properties: Option[] }) {
  return <NewTaskForm clients={clients} properties={properties} autoFocus={useSearchParams().get("new") === "1"} />;
}
