import Anthropic from "@anthropic-ai/sdk";
import { applyManagedAuth } from "../managed-auth";
import type { Guide } from "../schema";
import { UsageTracker } from "./client";
import { draft } from "./draft";
import { factcheck } from "./factcheck";
import { normalize } from "./normalize";
import { buildPartialGuide } from "./partial";
import { probe } from "./probe";
import { research, type ResearchResult } from "./research";
import { saveGeneratedGuide } from "./store";
import type { EmitFn, GuideOutcome, ProbeResult } from "./types";

export const DEFAULT_TIMEOUT_MS = Number(process.env.PIPELINE_TIMEOUT_MS) || 150_000;

export type PipelineOptions = {
  force?: boolean;
  emit?: EmitFn;
  signal?: AbortSignal; // e.g. client disconnected
  timeoutMs?: number;
  /** Skip persisting (the seed script writes its own files). */
  save?: boolean;
  /** Called only when a real (non-cached) run is about to start. Return a message to refuse it. */
  gate?: () => Promise<string | null>;
  /** Use this slug instead of deriving one from the query (seed script). */
  slug?: string;
};

export type PipelineResult =
  | { kind: "guide"; guide: Guide; outcome: GuideOutcome; cached: boolean }
  | { kind: "not_found"; message: string; sources: { url: string; title: string }[] }
  | { kind: "limited"; message: string }
  | { kind: "error"; message: string };

/**
 * research → probe → draft → factcheck → save, as explicit stages so the UI can stream
 * real progress. Never throws: failures come back as { kind: "error" } (and an error event).
 */
export async function runPipeline(rawQuery: string, opts: PipelineOptions = {}): Promise<PipelineResult> {
  const emit: EmitFn = opts.emit ?? (() => {});
  const usage = new UsageTracker();
  const started = Date.now();
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const today = new Date().toISOString().slice(0, 10);
  let label = rawQuery;
  // Kept outside the try so a failure after research can still produce a partial guide.
  let slug: string | null = null;
  let researched: ResearchResult["notes"] | null = null;
  let probed: ProbeResult | null = null;

  try {
    // 1. Normalize (+ 7-day cache)
    const n = await normalize(rawQuery, { force: opts.force, slug: opts.slug });
    label = n.slug;
    slug = n.slug;
    if (n.cached) {
      emit({ stage: "cached", status: "done", message: `Using a guide generated on ${n.cached.lastChecked}`, slug: n.slug });
      return { kind: "guide", guide: n.cached, outcome: outcomeOf(n.cached), cached: true };
    }

    if (opts.gate) {
      const refusal = await opts.gate();
      if (refusal) {
        emit({ stage: "limited", status: "error", message: refusal });
        return { kind: "limited", message: refusal };
      }
    }

    // 2. Research
    const r: ResearchResult = await research(n.query, { emit, usage, signal, today });
    const { notes } = r;
    researched = notes;

    if (!notes.appIdentified || (notes.facts.length === 0 && notes.oauthStatus !== "found")) {
      const message = notes.appIdentified
        ? `We found ${notes.canonicalName || rawQuery} but no documentation about a public OAuth flow. It may use API keys only.`
        : `We couldn't identify an app called "${rawQuery}". Check the spelling, or try its website (e.g. notion.so).`;
      const sources = [
        ...notes.facts.map((f) => ({ url: f.sourceUrl, title: f.sourceTitle })),
        ...r.seen,
      ].filter((s, i, a) => a.findIndex((x) => x.url === s.url) === i).slice(0, 10);
      emit({ stage: "not_found", status: "done", message, sources });
      return { kind: "not_found", message, sources };
    }

    // 3. Probe (credential-free)
    let probeResult: ProbeResult | null = null;
    const probeUrl = notes.appCreationUrl || notes.developerPortalUrl;
    if (probeUrl) {
      emit({ stage: "probe", status: "running", message: `Requesting ${probeUrl} (no login)` });
      probeResult = await probe(probeUrl, notes.canonicalName || rawQuery, signal);
      probed = probeResult;
      emit({ stage: "probe", status: "done", message: probeResult.summary, data: probeResult });
    } else {
      emit({ stage: "probe", status: "done", message: "Skipped: no app-registration URL found in research" });
    }

    // 4. Draft
    emit({ stage: "draft", status: "running", message: `Drafting guide from ${notes.facts.length} facts` });
    const d = await draft({ query: rawQuery, slug: n.slug, today, notes, probe: probeResult, usage, signal });
    const stepCount = d.guide.paths.reduce((a, p) => a + p.steps.length, 0);
    emit({
      stage: "draft",
      status: "done",
      message: `${d.guide.paths.length} paths · ${stepCount} steps · ${d.guide.sources.length} sources${d.fixes.length ? ` · ${d.fixes.length} auto-fixes` : ""}`,
      data: { fixes: d.fixes },
    });

    // 5. Fact-check
    emit({ stage: "factcheck", status: "running", message: "Checking sourced claims against their quotes" });
    let checkedGuide: Guide;
    try {
      const fc = await factcheck({ guide: d.guide, facts: d.facts, usage, signal });
      checkedGuide = fc.guide;
      emit({
        stage: "factcheck",
        status: "done",
        message: `${fc.checked} claims checked · ${fc.downgraded} downgraded · confidence ${fc.guide.summary.confidence}`,
        data: { checked: fc.checked, downgraded: fc.downgraded, partial: fc.partial, officialShare: fc.officialShare },
      });
    } catch (e) {
      if (signal.aborted && !timeout.aborted) throw e; // client went away
      // Keep the draft, but say plainly that its claims weren't checked.
      console.warn(`[agent] ${label} fact-check failed: ${(e as Error).message}`);
      checkedGuide = structuredClone(d.guide);
      checkedGuide.summary.confidence = "low";
      checkedGuide.unknowns.unshift("The fact-check step didn't run, so sourced claims weren't re-checked against their quotes.");
      emit({ stage: "factcheck", status: "done", message: "Fact-check didn't complete: guide marked low confidence" });
    }

    // "Do you need your own app?" comes from Composio's managed-auth directory, not the model.
    // Applied after fact-check: the checker only sees research quotes, not the directory.
    const guide = applyManagedAuth(checkedGuide, notes.canonicalName, rawQuery);
    emit({
      stage: "factcheck",
      status: "progress",
      message: guide.needOwnApp.managedAuthLikely === "yes" ? "Composio offers managed auth for this app" : "Not in Composio's managed-auth directory",
    });

    // 6. Save
    if (opts.save !== false) {
      emit({ stage: "save", status: "running", message: "Saving guide" });
      await saveGeneratedGuide(guide);
      emit({ stage: "save", status: "done", message: `Saved as /guides/${guide.slug}` });
    }

    const outcome = outcomeOf(guide);
    emit({ stage: "done", status: "done", message: "Guide ready", slug: guide.slug, outcome });
    return { kind: "guide", guide, outcome, cached: false };
  } catch (e) {
    const message = describeError(e, timeout.aborted, timeoutMs);
    console.error(`[agent] ${label} failed: ${message}`);

    // Research finished but a later stage failed: show what we found instead of a blank error.
    const clientGone = signal.aborted && !timeout.aborted;
    if (researched && slug && !clientGone) {
      const partial = buildPartialGuide({ slug, query: rawQuery, today, notes: researched, probe: probed, reason: message });
      if (partial) {
        const guide = applyManagedAuth(partial, researched.canonicalName, rawQuery);
        try {
          if (opts.save !== false) await saveGeneratedGuide(guide);
          emit({ stage: "done", status: "done", message: "Partial guide ready (drafting failed)", slug: guide.slug, outcome: "low_confidence" });
          return { kind: "guide", guide, outcome: "low_confidence", cached: false };
        } catch {
          // fall through to the error
        }
      }
    }
    emit({ stage: "error", status: "error", message });
    return { kind: "error", message };
  } finally {
    usage.log(`${label} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  }
}

function outcomeOf(g: Guide): GuideOutcome {
  if (g.oauthStatus === "not_found") return "no_oauth";
  if (g.summary.confidence === "low") return "low_confidence";
  return "ok";
}

function describeError(e: unknown, timedOut: boolean, timeoutMs: number): string {
  if (timedOut) return `Timed out after ${Math.round(timeoutMs / 1000)}s. Try again; results are cached once complete.`;
  if (e instanceof Anthropic.AuthenticationError) return "The Anthropic API key is missing or invalid.";
  // Prepaid credit exhausted: say so plainly instead of showing a raw API error.
  if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message))
    return "Live generation is paused: this demo's API budget is used up. The guides in the library still work.";
  if (e instanceof Anthropic.RateLimitError) return "The Anthropic API is rate-limiting us. Try again in a minute.";
  if (e instanceof Anthropic.APIError) return `Anthropic API error ${e.status ?? ""}: ${e.message}`.trim();
  return e instanceof Error ? e.message : String(e);
}
