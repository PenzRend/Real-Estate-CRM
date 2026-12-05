"use client";

import { CircleAlert, Trash2 } from "lucide-react";
import { useActionState, useId } from "react";
import type { TaskEditState } from "@/app/(app)/(teendok)/tasks/actions";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormSection } from "@/components/ui/form-section";
import type { ActionResult } from "@/lib/action-failed";
import type { Option } from "@/lib/db/activity";
import { taskPriorityLabels } from "@/lib/i18n/labels";

type Props = {
  action: (state: TaskEditState, formData: FormData) => Promise<TaskEditState>;
  deleteAction: () => Promise<ActionResult>;
  initialValues: Record<string, string>;
  clients: Option[];
  properties: Option[];
  cancelHref: string;
  /** A deal's key date: saving the deal sets its date again. */
  fromDeal?: boolean;
};

export function TaskEditForm({ action, deleteAction, initialValues, clients, properties, cancelHref, fromDeal = false }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const formId = useId();
  const values = state.values ?? initialValues;
  const errors = state.errors ?? {};
  const text = (name: string) => values[name] ?? "";

  return (
    <>
      {/* Remount after each failed submit so the fields show what was typed. */}
      <form id={formId} action={formAction} key={JSON.stringify(state.values ?? null)} noValidate>
        {(state.formError || Object.keys(errors).length > 0) && (
          <p role="alert" className="mb-8 flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            {state.formError ?? "Néhány mezőt javítani kell. A hibákat a mezők alatt látod."}
          </p>
        )}

        <FormSection number="01" title="Feladat">
          <div className="sm:col-span-2">
            <Field label="Cím" htmlFor="title" error={errors.title}>
              <Input id="title" name="title" required maxLength={300} autoComplete="off" defaultValue={text("title")} aria-invalid={errors.title ? true : undefined} />
            </Field>
          </div>
          <Field
            label="Határidő"
            htmlFor="due_at"
            error={errors.due_at}
            hint={fromDeal ? "Egy ügylet határideje: ha az ügylet dátumát módosítod, ez is vele változik." : "Üresen hagyva határidő nélküli."}
          >
            <Input id="due_at" name="due_at" type="datetime-local" defaultValue={text("due_at")} aria-invalid={errors.due_at ? true : undefined} />
          </Field>
          <Field label="Prioritás" htmlFor="priority" error={errors.priority}>
            <Select id="priority" name="priority" defaultValue={text("priority") || "normal"}>
              {Object.entries(taskPriorityLabels).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Megjegyzés" htmlFor="description" error={errors.description}>
              <Textarea id="description" name="description" maxLength={5000} defaultValue={text("description")} aria-invalid={errors.description ? true : undefined} />
            </Field>
          </div>
        </FormSection>

        <FormSection number="02" title="Kapcsolódás" description="Kihez vagy melyik ingatlanhoz tartozik a feladat.">
          <Field label="Ügyfél" htmlFor="client_id" error={errors.client_id}>
            <Select id="client_id" name="client_id" defaultValue={text("client_id")}>
              <option value="">Ügyfél nélkül</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Ingatlan" htmlFor="property_id" error={errors.property_id}>
            <Select id="property_id" name="property_id" defaultValue={text("property_id")}>
              <option value="">Ingatlan nélkül</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.detail ? ` – ${p.detail}` : ""}</option>
              ))}
            </Select>
          </Field>
        </FormSection>
      </form>

      {/* Outside the form: the delete dialog has a form of its own; the save button joins via form={formId}. */}
      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t border-border bg-background/90 pl-4 pr-[5.5rem] py-4 backdrop-blur sm:-mx-8 sm:pl-8 sm:pr-24">
        <div className="mr-auto">
          <ConfirmAction
            action={deleteAction}
            trigger={<><Trash2 /> Törlés</>}
            title="Törlöd a feladatot?"
            description="A feladat véglegesen törlődik, nem lehet visszaállítani."
            confirmLabel="Törlés"
            tone="danger"
          />
        </div>
        <ButtonLink href={cancelHref} variant="ghost">Mégse</ButtonLink>
        <Button type="submit" form={formId} disabled={pending}>{pending ? "Mentés…" : "Változások mentése"}</Button>
      </div>
    </>
  );
}
