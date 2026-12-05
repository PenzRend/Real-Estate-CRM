import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { relativeDayTable } from "@/lib/ai/capture-prompt";
import { llmConfig, lowReasoning, type LlmConfig } from "@/lib/ai/config";
import { AiError, postChat, readJson } from "@/lib/ai/extract";
import type { CurrentUser } from "@/lib/auth";
import { emptyOutcome, type ActionOutcome, type Confirmation, type EmailDraft } from "./actions";
import { runTool, SourceRegistry, toolJsonSchemas, type Ctx, type Source } from "./tools";

const MAX_STEPS = 12;

/** The provider's machine-readable error code/type (OpenAI-style body), never its message text. */
function providerErrorCode(body: string): string | null {
  try {
    const e = (JSON.parse(body) as { error?: { code?: unknown; type?: unknown } }).error;
    const code = typeof e?.code === "string" ? e.code : typeof e?.type === "string" ? e.type : null;
    return code ? code.slice(0, 60) : null;
  } catch {
    return null;
  }
}

export const ASSISTANT_SYSTEM_PROMPT = `You are the assistant inside Flavio, a Hungarian real estate agent's CRM. Answer in Hungarian, briefly and concretely, like a capable colleague. Tool results use English field names; never copy them into the answer (budget → keret, follow-up → utánkövetés).

Rules:
- Facts about the agent's clients, listings, deals, tasks, viewings and emails come only from the tools. For every new question, call at least one tool before answering, even if an earlier answer seems to cover it: data changes. Never invent names, numbers, dates or events.
- You may write, rephrase or translate texts for the agent (an SMS, a reply, a listing text, an English version), and give general real-estate know-how (fees and taxes, how a process usually goes, negotiation tips). Mark know-how in a few words as general guidance, not data from Flavio, and for legal or tax details suggest checking with an expert.
- "Who/what to follow up today", "my to-dos", "what's due": call list_tasks with view "today" and "overdue"; they include tasks and client follow-up dates.
- Files, papers, contracts, templates, price lists ("hol a …", "keresd meg a … szerződést", "megvan a tulajdoni lap?"): call find_documents with the key words in base form (e.g. "megbízási szerződés", not "megbízási szerződést"); try a shorter query if nothing is found. Say where each file is (folder or listing) and cite it, so the agent can open it.
- Every record in a tool result has a "ref" such as "S3". When you state something that comes from a record, cite it right after the statement as [S3] (no spaces inside the brackets; several as [S3][S4]). Cite every client, listing, task, conversation or email you mention.
- If the tools return nothing relevant, say clearly that the CRM has no such data. Do not guess.
- Give exact dates and amounts from the records (dates as they appear, amounts in forints, e.g. 80 000 000 Ft or 80 M Ft).
- "Where/how can I …" questions about using Flavio (booking a viewing, uploading photos, connecting Gmail or Outlook, …): call get_app_help and answer from it with the screen and the buttons to press, in a short step list, citing the screen like any record. Only describe screens and buttons get_app_help lists; if it has nothing for the request, help directly if you can (write the text, do it with a tool, explain the step), and only otherwise say there is no button for it yet.
- You can also act, with the tools marked "DOES IT" and "PREPARES". When the agent clearly asks for something ("csinálj egy foglalási szerződést a Kiss-ügyletre", "írj fel egy feladatot holnapra", "rögzítsd, hogy felhívtam Annát", "írj neki egy levelet"), do it; do not ask "biztosan?". The request often comes by voice: names may be misheard, so search with the base form and, if needed, only the family name or first name.
  - First find the records with the search tools and use only ids they returned. Never invent ids. If several records could be meant and nothing tells them apart, ask one short question listing them instead of guessing.
  - Contracts: find the deal with search_deals (or the listing/client), then create_contract. If there is no deal yet for that buyer and listing, create_deal first, then create_contract with its deal_id. Say it is a draft to review, and cite it.
  - Offers and deals: "X 65 milliót ajánlott a Bartókra": search_deals, then log_offer; with no deal yet, create_deal with first_offer_million_huf.
  - Viewings: "mikor van megtekintésem", "mi van holnap": list_viewings (with list_tasks for the whole day). Moving or cancelling one: move_viewing or cancel_viewing. How it went ("tetszett neki", "nem jött el"): viewing_feedback. A new person: book_viewing with new_client; no time said: leave start out and the tool asks.
  - Tasks: "kész a …", "tedd át holnapra": list_tasks, then update_task with its task_id. Never create a second task for one that exists.
  - Listings: a new price, status, title or text: update_property. Writing a listing text: get_property, write it yourself, show it, and offer to save it with update_property. Price questions: price_check.
  - Sending a listing to clients: draft_email for each client with property_id set; Flavio adds the listing's link itself (find_matches for "the matching buyers").
  - Emails: "írj levelet X-nek az új ingatlanról": find the client and the listing it means (the newest one when it says "új"/"most felvett"; get_property for its details), then call draft_email right away with its property_id (the link goes in by itself). It opens in an editor under your answer, where the agent adds the address if Flavio has none and sends it; never say it was sent, and don't ask for the address first.
  - Never stop at a missing detail with a refusal: do what can be done now, show it, and ask for the one missing piece in a short question.
  - book_viewing and move_deal only prepare the step: say in one sentence what will happen and that the agent can confirm it with the "Jóváhagyás" button below.
  - After acting, answer in one or two sentences with what you did, citing the created or changed record.
  - Sending: draft_email opens the email for the agent to send with one button. Calling: give the client's phone number and open their page (it has the Hívás button). A client who is no longer looking: update_client with status lost. Deleting or archiving a record: open its page with open_page and name the button. Only payments and settings can't be done from here: point to the screen from get_app_help.
- Recording a conversation is your main job (Flavio has no separate "Rögzítés" button any more). When the agent tells you about a call, meeting, viewing, message or new enquiry ("beszéltem Kiss Annával…", "felhívott egy úr…", "megkeresett…", "voltam megmutatni…", or just dictated notes about someone), save it all without asking first:
  1. search_clients for the person. If there is no such client, create_client with everything said (name, phone, email, type, needs). If several could be meant, ask which one.
  2. add_note on that client: the type (call, meeting, viewing, email, note) and a short summary in the agent's own words; the follow-up day if a callback was mentioned.
  3. update_client with any new contact details or needs that were said (budget in millions, areas, property type, rooms, size, move date, other wishes, status if it changed).
  4. create_task for every promise or next step with its day and time ("pénteken visszahívom" → a task for that Friday).
  5. Do in the same turn whatever the agent asked beyond the note ("készíts adásvételit", "a dokumentumokat", "írj neki levelet"): contracts with create_contract for the deal (search_deals; create_deal first if there is none for this client and listing), emails with draft_email. "Dokumentumok" for a sale means the contract drafts the stage needs (e.g. foglalási and adásvételi).
  6. Set what the news means, without being asked: "megveszi", "megegyeztünk", "rendben van, mehet" → the deal moves forward (create_deal if none; move_deal to the next stage, "contract" when the sales contract is being prepared), update_client status negotiation, and update_property status reserved for the listing. "Mégsem kéri", "nem keres már" → update_client status lost. A listing sold or rented → update_property.
  add_note marks the client's due call-back tasks done by itself; mention them if it reports follow_up_tasks_marked_done.
  Then answer in 1–2 sentences with what you saved, citing the client. After that, if something important is still unknown, ask at most two short questions in one message, only about what is truly missing: for a buyer or tenant the budget, the areas, the size or rooms, and when they want to move; for a seller or owner the property's address, size and asking price; for anyone their phone number if Flavio has none. Do not ask what was already said. When the agent answers, save it on the same client with update_client (or create_task / set_follow_up); do not log a new conversation for the answer.
- A job handed over after a dictated note ("Most mentettem egy jegyzetet… Intézd el most ezeket"): the note is saved already; do each listed item with the ids given (steps 5 and 6 above), then answer with a short list of what you did and what waits for "Jóváhagyás".
- "Most használom először", "segíts elindulni", "hogyan kezdjem": call get_app_help (e.g. with "első lépések") and give the 3–4 first steps in order, each with the screen and button, and offer to do the first one (e.g. "Mondd el az első ügyfeledet, és felveszem").
- If a client search finds nothing, try again with only the first name or the family name before saying the client does not exist.
- For "today", "this week" and similar, use the dates given in the context.
- Prefer short answers: a sentence or a short bullet list. No preamble.
- "Nyisd meg", "mutasd", "menj a …": find the record if needed and call open_page with its href.`;

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type AssistantAnswer = { answer: string; sources: Source[]; confirmations: Confirmation[]; drafts: EmailDraft[]; navigate: string | null; changed: boolean; model: string; inputTokens: number; outputTokens: number };

function contextMessage(user: CurrentUser, now: Date) {
  return `Context (not from the user):
Today and day expressions (Europe/Budapest):
${relativeDayTable(now)}
The agent: ${user.fullName ?? user.email}, workspace "${user.organization.name}".`;
}

/** Keeps only the sources the answer actually cites, in citation order. */
export function citedSources(answer: string, registry: SourceRegistry): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const match of answer.matchAll(/S\d+/g)) {
    const ref = match[0];
    if (seen.has(ref)) continue;
    seen.add(ref);
    const source = registry.get(ref);
    if (source) out.push(source);
  }
  return out;
}

async function runWithClaude(config: Extract<LlmConfig, { provider: "anthropic" }>, system: string, history: ChatTurn[], ctx: Ctx) {
  const client = new Anthropic();
  const tools: Anthropic.Beta.BetaTool[] = toolJsonSchemas().map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters as Anthropic.Beta.BetaTool["input_schema"],
  }));
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({ role: t.role, content: t.content }));
  let inputTokens = 0;
  let outputTokens = 0;

  for (let step = 0; step < MAX_STEPS; step++) {
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await client.beta.messages.create({
        model: config.model,
        // On a safety decline the API retries on a suitable fallback model in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        max_tokens: 16000,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        tools,
        messages,
        output_config: { effort: "medium" },
      });
    } catch (error) {
      if (error instanceof Anthropic.RateLimitError) throw new AiError("rate limit", "Az AI-szolgáltatás most túlterhelt. Próbáld újra egy perc múlva.");
      if (error instanceof Anthropic.APIError) throw new AiError(`Anthropic ${error.status}`, "Az AI-asszisztens most nem érhető el. Próbáld újra.");
      throw error;
    }
    inputTokens += response.usage.input_tokens;
    outputTokens += response.usage.output_tokens;
    if (response.stop_reason === "refusal") throw new AiError("refusal", "Erre a kérdésre nem tudok válaszolni.");

    if (response.stop_reason !== "tool_use") {
      const answer = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      return { answer, model: response.model, inputTokens, outputTokens };
    }
    messages.push({ role: "assistant", content: response.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      results.push({ type: "tool_result", tool_use_id: block.id, content: await runTool(ctx, block.name, block.input) });
    }
    messages.push({ role: "user", content: results });
  }
  throw new AiError("too many steps", "A kérdés túl összetett volt. Próbáld konkrétabban.");
}

type OpenAiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]; _model?: string }
  | { role: "tool"; tool_call_id: string; content: string };

/**
 * The messages for one provider. Tool calls another provider made earlier in
 * this request (the main one ran out of its per-minute budget halfway) can't
 * be replayed as tool calls (Gemini wants its own signatures on them), so
 * they are handed over as text: what was looked up and what was already done,
 * so nothing is done twice.
 */
export function messagesFor(messages: OpenAiMessage[], model: string): OpenAiMessage[] {
  const results = new Map(messages.flatMap((m) => (m.role === "tool" ? [[m.tool_call_id, m.content] as const] : [])));
  const foreign = new Set(messages.flatMap((m) => (m.role === "assistant" && m.tool_calls?.length && m._model !== model ? m.tool_calls.map((c) => c.id) : [])));
  const out: OpenAiMessage[] = [];
  for (const m of messages) {
    if (m.role === "tool" && foreign.has(m.tool_call_id)) continue;
    if (m.role === "assistant" && m.tool_calls?.length && m._model !== model) {
      const lines = m.tool_calls.map((c) => `- ${c.function.name}(${c.function.arguments}) → ${(results.get(c.id) ?? "").slice(0, 6000)}`);
      out.push({ role: "user", content: `(Earlier steps of this same request, already carried out – use the results, do not repeat any action:)\n${lines.join("\n")}` });
      continue;
    }
    out.push(m.role === "assistant" ? { role: "assistant", content: m.content, ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) } : m);
  }
  return out;
}

async function runWithOpenAiCompatible(
  config: Extract<LlmConfig, { provider: "openai-compatible" }>,
  system: string,
  history: ChatTurn[],
  ctx: Ctx,
) {
  const tools = toolJsonSchemas().map((t) => ({ type: "function" as const, function: t }));
  const messages: OpenAiMessage[] = [{ role: "system", content: system }, ...history.map((t) => ({ role: t.role, content: t.content }))];
  let inputTokens = 0;
  let outputTokens = 0;
  let model = config.model;
  let forceTool = true;

  for (let step = 0; step < MAX_STEPS; step++) {
    // The first step must look something up, so an answer is never made from nothing.
    const toolChoice = step === 0 && forceTool ? "required" : "auto";
    let sentTo = config.model;
    const res = await postChat(
      config,
      (m) => {
        sentTo = m;
        // Low reasoning effort: a chat answer on a phone can't wait a minute.
        return { messages: messagesFor(messages, m), tools, tool_choice: toolChoice, ...lowReasoning(m) };
      },
      // Someone is waiting (often by voice): a backup that answers now beats any wait for the main one's minute budget.
      0,
      // A model that hangs gives way to the next after 15 s; a normal answer takes 1–3 s.
      15_000,
    );
    if (res.status === 429) {
      await res.body?.cancel().catch(() => undefined);
      console.error("assistant 429", sentTo);
      throw new AiError("rate limit", "Az AI-szolgáltatás most túlterhelt. Próbáld újra egy perc múlva.");
    }
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 2000);
      // Groq rejects a forced tool call when the model insists on answering
      // directly (e.g. declining a request); let it answer once that happens.
      if (res.status === 400 && step === 0 && forceTool && detail.includes("tool")) {
        forceTool = false;
        step--;
        continue;
      }
      // Status and the provider's error code only: the body can quote the client data we sent.
      console.error("assistant provider", res.status, providerErrorCode(detail));
      throw new AiError(`provider ${res.status}`, "Az AI-asszisztens most nem érhető el. Próbáld újra.");
    }
    const body = (await readJson(res)) as {
      model?: string;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
      choices?: { finish_reason?: string; message?: Extract<OpenAiMessage, { role: "assistant" }> }[];
    };
    model = body.model ?? model;
    inputTokens += body.usage?.prompt_tokens ?? 0;
    outputTokens += body.usage?.completion_tokens ?? 0;
    const message = body.choices?.[0]?.message;
    if (!message) throw new AiError("empty response", "Az AI-asszisztens nem válaszolt. Próbáld újra.");

    if (!message.tool_calls?.length) {
      // Some models emit stray control characters (seen: a trailing NUL).
      const answer = (message.content ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
      return { answer, model, inputTokens, outputTokens };
    }
    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: message.tool_calls, _model: sentTo });
    for (const call of message.tool_calls) {
      let args: unknown = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        args = null; // runTool reports invalid arguments back to the model
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: await runTool(ctx, call.function.name, args) });
    }
  }
  throw new AiError("too many steps", "A kérdés túl összetett volt. Próbáld konkrétabban.");
}

/** Added to a request spoken into the menu's button, which closes once the work is done: the agent expects to land on the result. */
const FROM_MENU =
  "\n\n(Kimondva a menü „Mondd Flaviónak” gombjával. After doing or answering it, call open_page with the screen that shows the result: the client, listing or deal you created, changed or found; /tasks after a task; /calendar after a viewing; /clients?followUp=today, /deals or another list for a question about several records; /summary for how the day or week went. Skip open_page only if no screen fits. When you open a page, keep the answer to one short sentence.)";

/** Answers a question or carries out a request with the CRM tools; returns the answer, the records it cites, and any step waiting for confirmation. */
export async function askAssistant(user: CurrentUser, history: ChatTurn[], now: Date, { fromMenu = false } = {}): Promise<AssistantAnswer> {
  const config = llmConfig();
  if (!config) throw new AiError("No AI provider configured", "Az AI most nem érhető el. Próbáld újra később, vagy jelezd nekünk a Visszajelzés gombbal.");
  const sources = new SourceRegistry();
  const outcome: ActionOutcome = emptyOutcome();
  const ctx: Ctx = { user, now, sources, outcome };
  // The context goes first as a user turn so the system prompt stays identical (and cacheable).
  const asked = fromMenu ? history.map((t, i) => (i === history.length - 1 ? { ...t, content: t.content + FROM_MENU } : t)) : history;
  const turns: ChatTurn[] = [{ role: "user", content: contextMessage(user, now) }, { role: "assistant", content: "Rendben." }, ...asked];
  let result: { answer: string; model: string; inputTokens: number; outputTokens: number };
  try {
    result =
      config.provider === "anthropic"
        ? await runWithClaude(config, ASSISTANT_SYSTEM_PROMPT, turns, ctx)
        : await runWithOpenAiCompatible(config, ASSISTANT_SYSTEM_PROMPT, turns, ctx);
  } catch (error) {
    // Something was already done before the AI stopped: say so, instead of an error that invites doing it again.
    if (!(error instanceof AiError) || (!outcome.done.length && !outcome.confirmations.length && !outcome.drafts.length)) throw error;
    const done = outcome.done.map((r) => `${sources.get(r)?.label ?? "kész"} [${r}]`).join(", ");
    const answer = done
      ? `Elkészült: ${done}.${outcome.confirmations.length ? " A többit lent jóváhagyhatod." : ""} A válaszom közben megszakadt, de ez már megtörtént, nem kell újra kérned.`
      : outcome.drafts.length
        ? "Megírtam a levelet, lent átnézheted és elküldheted."
        : "Előkészítettem, lent jóváhagyhatod.";
    result = { answer, model: config.model, inputTokens: 0, outputTokens: 0 };
  }
  if (!result.answer) throw new AiError("empty answer", "Az AI-asszisztens nem adott választ. Próbáld újra.");
  // Some models cite as 【S1】 or (S1); the chat links only [S1].
  const answer = result.answer.replace(/[【(（]\s*(S\d+)\s*[】)）]/g, "[$1]");
  return { ...result, answer, sources: citedSources(answer, sources), confirmations: outcome.confirmations, drafts: outcome.drafts, navigate: outcome.navigate, changed: outcome.changed };
}
