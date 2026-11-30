"use server";

import { onEvent } from "@/lib/automation/events";
import { after } from "next/server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { propertyStatusLabels } from "@/lib/i18n/labels";
import { createClient } from "@/lib/supabase/server";
import { EXTRAS } from "@/lib/properties/extras";
import { parsePropertyForm, type PropertyFieldErrors } from "@/lib/validation/property";

export type PropertyFormState = {
  errors?: PropertyFieldErrors;
  formError?: string;
  /** What the user typed, so the form keeps it after a failed submit. */
  values?: Record<string, string>;
};

function submittedValues(formData: FormData) {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("$")) values[key] = String(value);
  }
  return values;
}

const SAVE_FAILED = "A mentés nem sikerült. Próbáld újra; ha a hiba megmarad, szólj nekünk.";

/** Maps database errors that the user can fix to a field message. */
function dbFieldError(code: string | undefined, message = ""): PropertyFieldErrors | null {
  // unique (organization_id, source_url): this listing was imported before
  if (code === "23505" && message.includes("source_url")) return { source_url: "Ezt a hirdetést már importáltad." };
  // unique (organization_id, reference_number)
  if (code === "23505") return { reference_number: "Ez a belső azonosító már foglalt." };
  // composite FK: the owner must be a client in this workspace
  if (code === "23503") return { owner_client_id: "A kiválasztott tulajdonos nem található." };
  return null;
}

export async function createPropertyAction(_: PropertyFormState, formData: FormData): Promise<PropertyFormState> {
  const user = await getCurrentUser();
  const parsed = parsePropertyForm(formData);
  if (!parsed.ok) return { errors: parsed.errors, values: submittedValues(formData) };

  const { video_links: videoLinks, ...fields } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    // organization_id comes from the session, never from the form; RLS checks it again.
    .insert({ ...fields, organization_id: user.organization.id, features: { ...parsed.extras, ...(videoLinks?.length ? { video_links: videoLinks } : {}) } })
    .select("id")
    .single();
  if (error || !data) {
    const errors = dbFieldError(error?.code, error?.message);
    if (errors) return { errors, values: submittedValues(formData) };
    console.error("createPropertyAction failed", error?.code);
    return { formError: SAVE_FAILED, values: submittedValues(formData) };
  }

  // An agency agreement draft waits for review on the listing's page; an active listing may go to the buyers it suits.
  after(async () => {
    await onEvent(user, { type: "listing_created", propertyId: data.id });
    if (fields.status === "active") await onEvent(user, { type: "listing_active", propertyId: data.id });
  });
  // "new": the listing's page offers it to the matching buyers at once.
  redirect(`/properties/${data.id}?new=1`);
}

export async function updatePropertyAction(
  id: string,
  _: PropertyFormState,
  formData: FormData,
): Promise<PropertyFormState> {
  const user = await getCurrentUser();
  const parsed = parsePropertyForm(formData);
  if (!parsed.ok) return { errors: parsed.errors, values: submittedValues(formData) };

  // The import source is set once, at import; the edit form doesn't carry it.
  const changes: Partial<typeof parsed.data> = { ...parsed.data };
  delete changes.source_url;
  delete changes.video_links;
  const supabase = await createClient();
  // Extras are replaced as a set; other feature data (e.g. imported video links) is kept.
  const { data: current } = await supabase.from("properties").select("features, status, price").eq("id", id).eq("organization_id", user.organization.id).maybeSingle();
  const kept = Object.fromEntries(Object.entries((current?.features as Record<string, unknown>) ?? {}).filter(([k]) => !EXTRAS.some((e) => e.key === k)));
  const { data, error } = await supabase
    .from("properties")
    .update({ ...changes, features: { ...kept, ...parsed.extras } })
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .select("id")
    .maybeSingle();
  if (error) {
    const errors = dbFieldError(error.code);
    if (errors) return { errors, values: submittedValues(formData) };
    console.error("updatePropertyAction failed", error.code);
    return { formError: SAVE_FAILED, values: submittedValues(formData) };
  }
  if (!data) return { formError: "Ez az ingatlan nem található, vagy nincs jogosultságod módosítani." };

  // Became active: buyers it suits may hear about it. Got cheaper while active: those who looked at it may.
  const wasActive = current?.status === "active";
  const nowActive = (changes.status ?? current?.status) === "active";
  const oldPrice = current?.price == null ? null : Number(current.price);
  const newPrice = changes.price == null ? oldPrice : Number(changes.price);
  if (nowActive && !wasActive) after(() => onEvent(user, { type: "listing_active", propertyId: id }));
  else if (nowActive && oldPrice != null && newPrice != null && newPrice < oldPrice) after(() => onEvent(user, { type: "price_drop", propertyId: id, oldPrice, newPrice }));

  redirect(`/properties/${id}`);
}

async function setArchived(id: string, archived: boolean) {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("properties")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("organization_id", user.organization.id);
  if (error) throw new Error(`Failed to ${archived ? "archive" : "restore"} property: ${error.code}`);
}

/** Archives or restores in place: the page refreshes, and the toast offers to undo. */
export async function archivePropertyAction(id: string) {
  await setArchived(id, true);
  refresh();
}

export async function restorePropertyAction(id: string) {
  await setArchived(id, false);
  refresh();
}

/** Quick status change from the listing page or the property list. */
export async function setPropertyStatusAction(id: string, status: string) {
  const user = await getCurrentUser();
  if (!(status in propertyStatusLabels)) throw new Error("Unknown property status");
  const supabase = await createClient();
  const { data: before } = await supabase.from("properties").select("status").eq("id", id).eq("organization_id", user.organization.id).maybeSingle();
  const { error } = await supabase.from("properties").update({ status }).eq("id", id).eq("organization_id", user.organization.id);
  if (error) throw new Error(`Failed to change property status: ${error.code}`);
  if (status === "active" && before && before.status !== "active") after(() => onEvent(user, { type: "listing_active", propertyId: id }));
  refresh();
}

/** The owner picked (or added) right on the listing's page, without opening the whole form. */
export async function setPropertyOwnerAction(id: string, ownerId: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (typeof ownerId !== "string" || !/^[0-9a-f-]{36}$/i.test(ownerId)) return { ok: false, error: "Válassz tulajdonost." };
  const supabase = await createClient();
  // The owner must be a client of the same workspace (the foreign key alone would accept any).
  const { data: owner } = await supabase.from("clients").select("id").eq("id", ownerId).eq("organization_id", user.organization.id).maybeSingle();
  if (!owner) return { ok: false, error: "A kiválasztott tulajdonos nem található." };
  const { data, error } = await supabase
    .from("properties")
    .update({ owner_client_id: ownerId })
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("setPropertyOwnerAction failed", error.code);
    return { ok: false, error: error.code === "23503" ? "A kiválasztott tulajdonos nem található." : SAVE_FAILED };
  }
  if (!data) return { ok: false, error: "Ez az ingatlan nem található, vagy nincs jogosultságod módosítani." };
  refresh();
  return { ok: true };
}
