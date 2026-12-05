import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { FALLBACK_PARAMS, MODEL, UsageTracker, extractJson, getClient, messageText } from "./client";
import {
  MAX_FETCHES,
  MAX_SEARCHES,
  NOTES_EXTRACT_SYSTEM,
  RESEARCH_SYSTEM,
  researchUserPrompt,
} from "./prompts";
import { ResearchNotesSchema, type EmitFn, type ResearchNotes } from "./types";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaContentBlock = Anthropic.Beta.Messages.BetaContentBlock;

const TOOLS: Anthropic.Beta.Messages.BetaToolUnion[] = [
  // Dynamic filtering stays on (the default): Claude can filter results with code before they
  // reach its context, which cuts input tokens. Searches made from that code still arrive as
  // server_tool_use blocks, so the UI can show each one.
  { type: "web_search_20260318", name: "web_search", max_uses: MAX_SEARCHES },
  { type: "web_fetch_20260318", name: "web_fetch", max_uses: MAX_FETCHES, max_content_tokens: 5000 },
];

const MAX_RESUMES = 4;

export type ResearchResult = {
  notes: ResearchNotes;
  searches: string[];
  fetched: { url: string; title?: string; ok: boolean }[];
  /** Every URL seen in search results (used to report sources when nothing else is found). */
  seen: { url: string; title: string }[];
};

/**
 * Stage 2: one Claude call with server-side web search + fetch.
 * Streams each search query and fetched URL as events.
 */
export async function research(
  query: string,
  opts: { emit: EmitFn; usage: UsageTracker; signal?: AbortSignal; today: string },
): Promise<ResearchResult> {
  const { emit, usage, signal, today } = opts;
  const client = getClient();
  const messages: BetaMessageParam[] = [{ role: "user", content: researchUserPrompt(query, today) }];

  const searches: string[] = [];
  const fetched: ResearchResult["fetched"] = [];
  const seen = new Map<string, string>();
  const pendingFetch = new Map<string, string>(); // tool_use_id → url
  let identified = false;
  let readStarted = false;

  const onBlock = (block: BetaContentBlock) => {
    if (block.type === "server_tool_use") {
      if (!identified) {
        identified = true;
        emit({ stage: "identify", status: "done", message: `Researching "${query}"` });
        emit({ stage: "search", status: "running", message: "Searching official docs" });
      }
      const input = (block.input ?? {}) as { query?: string; url?: string };
      if (block.name === "web_search" && input.query) {
        searches.push(input.query);
        emit({ stage: "search", status: "progress", message: input.query, data: { query: input.query } });
      } else if (block.name === "web_fetch" && input.url) {
        pendingFetch.set(block.id, input.url);
        if (!readStarted) {
          readStarted = true;
          emit({ stage: "read", status: "running", message: "Reading sources" });
        }
        emit({ stage: "read", status: "progress", message: input.url, data: { url: input.url } });
      }
    } else if (block.type === "web_search_tool_result") {
      if (Array.isArray(block.content)) {
        for (const r of block.content) seen.set(r.url, r.title);
      }
    } else if (block.type === "web_fetch_tool_result") {
      const url = pendingFetch.get(block.tool_use_id) ?? "";
      const c = block.content;
      if (c.type === "web_fetch_result") {
        fetched.push({ url: c.url || url, title: c.content.title ?? undefined, ok: true });
        seen.set(c.url || url, c.content.title ?? c.url);
      } else {
        fetched.push({ url, ok: false });
        emit({ stage: "read", status: "progress", message: `Couldn't read ${url} (${c.error_code})`, data: { url, error: c.error_code } });
      }
    }
  };

  emit({ stage: "identify", status: "running", message: `Identifying "${query}" and its developer portal` });

  let final: Anthropic.Beta.Messages.BetaMessage | null = null;
  let containerId: string | undefined; // dynamic filtering runs in a code container; keep it across resumes
  for (let i = 0; i <= MAX_RESUMES; i++) {
    const stream = client.beta.messages.stream(
      {
        ...FALLBACK_PARAMS,
        model: MODEL,
        max_tokens: 32000,
        system: RESEARCH_SYSTEM,
        output_config: { effort: "medium" },
        // Caching on: the server-side search loop then writes a cache point after each tool
        // result, so later steps re-read earlier results at ~10% of the input price.
        cache_control: { type: "ephemeral" },
        tools: TOOLS,
        messages,
        ...(containerId ? { container: containerId } : {}),
      },
      { signal },
    );
    stream.on("contentBlock", onBlock);
    const msg = await stream.finalMessage();
    usage.add(`research#${i + 1}`, msg.usage, MODEL);
    if (msg.container?.id) containerId = msg.container.id;
    final = msg;
    if (msg.stop_reason !== "pause_turn") break;
    // Server-side loop paused: send the turn back unchanged and the server resumes.
    messages.push({ role: "assistant", content: msg.content });
  }
  if (!final) throw new Error("Research produced no response");
  if (final.stop_reason === "refusal") throw new Error("The model declined this research request.");

  if (!identified) emit({ stage: "identify", status: "done", message: `No web research was needed for "${query}"` });
  const official = [...seen.keys()].filter((u) => !/reddit|stackoverflow|medium\.com|dev\.to|quora/i.test(u)).length;
  emit({
    stage: "search",
    status: "done",
    message: `${searches.length} searches · ${seen.size} pages found`,
    data: { searches: searches.length, pages: seen.size, officialish: official },
  });
  const okReads = fetched.filter((f) => f.ok).length;
  emit({ stage: "read", status: "done", message: `Read ${okReads} of ${fetched.length} pages`, data: { fetched } });

  const text = messageText(final.content);
  const notes = await parseNotes(text, { usage, signal });

  emit({
    stage: "identify",
    status: "done",
    message: notes.appIdentified
      ? `${notes.canonicalName}${notes.developerPortalUrl ? ` · portal: ${notes.developerPortalUrl}` : ""}`
      : `Couldn't identify an app called "${query}"`,
    data: {
      canonicalName: notes.canonicalName,
      developerPortalUrl: notes.developerPortalUrl,
      oauthStatus: notes.oauthStatus,
    },
  });

  return {
    notes,
    searches,
    fetched,
    seen: [...seen.entries()].map(([url, title]) => ({ url, title })),
  };
}

/** Parse the research JSON; if the model wrote prose instead, convert it with a structured-output call. */
async function parseNotes(
  text: string,
  opts: { usage: UsageTracker; signal?: AbortSignal },
): Promise<ResearchNotes> {
  try {
    const r = ResearchNotesSchema.safeParse(extractJson(text));
    if (r.success) return r.data;
  } catch {
    // fall through to structured extraction
  }
  if (!text.trim()) {
    return emptyNotes();
  }
  const msg = await getClient().beta.messages.parse(
    {
      ...FALLBACK_PARAMS,
      model: MODEL,
      max_tokens: 16000,
      system: NOTES_EXTRACT_SYSTEM,
      output_config: { effort: "low", format: betaZodOutputFormat(ResearchNotesSchema) },
      messages: [{ role: "user", content: text }],
    },
    { signal: opts.signal },
  );
  opts.usage.add("research-extract", msg.usage, MODEL);
  return msg.parsed_output ?? emptyNotes();
}

function emptyNotes(): ResearchNotes {
  return {
    appIdentified: false,
    canonicalName: "",
    website: "",
    developerPortalUrl: "",
    appCreationUrl: "",
    category: "",
    oauthStatus: "unclear",
    facts: [],
    openQuestions: ["Research returned no usable notes."],
  };
}
