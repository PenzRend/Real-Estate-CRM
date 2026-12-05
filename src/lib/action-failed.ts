/**
 * For `.catch(actionFailed)` on a server action called from the browser: a
 * dropped connection or a server crash becomes an ordinary failed result, so
 * the screen shows a message instead of a stuck spinner or an error page.
 */
export function actionFailed(): { ok: false; error: string } {
  return { ok: false, error: "A művelet nem sikerült. Ellenőrizd az internetkapcsolatot, és próbáld újra." };
}

export type ActionResult = { ok: true } | { ok: false; error: string };

/** A delete that the row rules refused: members remove only what they added. */
export const NOT_YOURS = "Ezt csak az törölheti, aki felvette, vagy a csapat tulajdonosa, adminja.";

/** The outcome of `.delete().select("id")`: an error, nothing removed (not allowed or gone), or done. */
export function deleteOutcome(r: { data: unknown[] | null; error: { code?: string } | null }, label: string): ActionResult {
  if (r.error) {
    console.error(`${label} delete failed`, r.error.code);
    return { ok: false, error: "A törlés nem sikerült. Próbáld újra." };
  }
  return r.data && r.data.length > 0 ? { ok: true } : { ok: false, error: NOT_YOURS };
}
