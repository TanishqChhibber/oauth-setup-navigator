import Anthropic from "@anthropic-ai/sdk";

export const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
/** Fact-checking is a narrow comparison task; the small model keeps runs cheap. */
export const FACTCHECK_MODEL = process.env.ANTHROPIC_FACTCHECK_MODEL || "claude-haiku-5-5";

// USD per million tokens (input, output, cache read) and per web search, for the cost log.
const PRICES: Record<string, { in: number; out: number; cacheRead: number }> = {
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01 },
};
const WEB_SEARCH_USD = 10 / 1000;

/**
 * Server-side refusal fallback: if the model declines, the API re-runs the request on a
 * fallback model inside the same call. Spread into every beta.messages request.
 */
export const FALLBACK_PARAMS: {
  betas: Anthropic.Beta.AnthropicBeta[];
  fallbacks: Anthropic.Beta.Messages.BetaFallbacksParam;
} = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};

let client: Anthropic | null = null;
export function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env.local and add your key.");
  }
  client ??= new Anthropic();
  return client;
}

// ---------- Token usage tracking (logged per run) ----------

type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null; web_fetch_requests?: number | null } | null;
};

export class UsageTracker {
  private rows: { call: string; input: number; output: number; cacheRead: number; searches: number; fetches: number; usd: number }[] = [];

  add(call: string, u: Usage, model: string) {
    const cacheWrite = u.cache_creation_input_tokens ?? 0;
    const input = u.input_tokens + cacheWrite;
    const cacheRead = u.cache_read_input_tokens ?? 0;
    const searches = u.server_tool_use?.web_search_requests ?? 0;
    const p = PRICES[model] ?? PRICES["claude-sonnet-5-5"];
    // cache writes (5-minute TTL) bill at 1.25× input
    const usd =
      (u.input_tokens * p.in + cacheWrite * p.in * 1.25 + u.output_tokens * p.out + cacheRead * p.cacheRead) / 1e6 +
      searches * WEB_SEARCH_USD;
    this.rows.push({
      call,
      input,
      output: u.output_tokens,
      cacheRead,
      searches,
      fetches: u.server_tool_use?.web_fetch_requests ?? 0,
      usd,
    });
  }

  get usd() {
    return this.rows.reduce((a, r) => a + r.usd, 0);
  }

  log(label: string) {
    const t = this.rows.reduce(
      (a, r) => ({
        input: a.input + r.input,
        output: a.output + r.output,
        cacheRead: a.cacheRead + r.cacheRead,
        searches: a.searches + r.searches,
        fetches: a.fetches + r.fetches,
      }),
      { input: 0, output: 0, cacheRead: 0, searches: 0, fetches: 0 },
    );
    const per = this.rows.map((r) => `${r.call}: ${r.input} in / ${r.output} out`).join(" · ");
    console.log(
      `[agent] ${label} ≈ $${this.usd.toFixed(3)} — ${t.input} input, ${t.cacheRead} cache-read, ${t.output} output tokens; ` +
        `${t.searches} searches, ${t.fetches} fetches (${per})`,
    );
  }
}

/** Pull the concatenated text out of a message. */
export function messageText(content: readonly { type: string }[]): string {
  return content
    .filter((b): b is { type: "text"; text: string } => b.type === "text")
    .map((b) => b.text)
    .join("");
}

/** Parse the first JSON object in a model's text (tolerates code fences and preamble). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("No JSON object in model output");
  return JSON.parse(body.slice(start, end + 1));
}
