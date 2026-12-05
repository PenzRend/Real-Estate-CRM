import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/extract";
import { MAX_AUDIO_BYTES, transcribe } from "@/lib/ai/transcribe";
import { aiLimitMessage, logAiUsage } from "@/lib/ai/usage";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Voice memo → text. The audio is sent to the transcription provider and not
 * stored; the agent sees and can edit the text before anything is saved.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();

  // One transcription at a time per agent: the limit is checked before and the
  // usage logged after a call that can take a minute, so parallel uploads would
  // all pass the check. Per server instance only; usage.ts reserving usage up
  // front is the real fix across instances.
  if (inFlight.has(user.id)) {
    return NextResponse.json({ error: "Egy felvétel leírása már folyamatban van. Várd meg, és próbáld újra." }, { status: 429 });
  }
  inFlight.add(user.id);
  try {
    return await handle(request, user);
  } finally {
    inFlight.delete(user.id);
  }
}

const inFlight = new Set<string>();

async function handle(request: NextRequest, user: CurrentUser) {
  const limit = await aiLimitMessage(user);
  if (limit) return NextResponse.json({ error: limit }, { status: 429 });

  let audio: FormDataEntryValue | null;
  try {
    audio = (await request.formData()).get("audio");
  } catch {
    return NextResponse.json({ error: "A hangfelvétel nem érkezett meg." }, { status: 400 });
  }
  if (!(audio instanceof File) || audio.size === 0) {
    return NextResponse.json({ error: "A hangfelvétel üres." }, { status: 400 });
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "A felvétel túl hosszú. Legfeljebb 15 perc lehet." }, { status: 413 });
  }
  if (!audio.type.startsWith("audio/") && !audio.type.startsWith("video/webm")) {
    return NextResponse.json({ error: "Ismeretlen hangformátum." }, { status: 415 });
  }

  try {
    const { text, model } = await transcribe(audio, await vocabulary(user));
    await logAiUsage(user, { status: "success", model });
    return NextResponse.json({ text });
  } catch (error) {
    if (error instanceof AiError) {
      await logAiUsage(user, { status: "error" });
      console.error("transcribe", error.message);
      return NextResponse.json({ error: error.userMessage }, { status: 502 });
    }
    throw error;
  }
}

/** Names and places the agent is likely to say: recent clients first, then the listings' towns and districts. */
async function vocabulary(user: CurrentUser): Promise<string[]> {
  try {
    const supabase = await createClient();
    const org = user.organization.id;
    const [clients, properties] = await Promise.all([
      supabase.from("clients").select("full_name").eq("organization_id", org).order("updated_at", { ascending: false }).limit(25),
      supabase.from("properties").select("city, district").eq("organization_id", org).order("updated_at", { ascending: false }).limit(25),
    ]);
    return [...(clients.data ?? []).map((c) => c.full_name), ...(properties.data ?? []).flatMap((p) => [p.district, p.city])].filter((w): w is string => !!w);
  } catch {
    return [];
  }
}
