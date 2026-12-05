import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { DifficultySchema, sanitizeAgentGuide, validateGuide, type Guide, type Source } from "../schema";
import { FALLBACK_PARAMS, MODEL, UsageTracker, extractJson, getClient, messageText } from "./client";
import { DRAFT_SYSTEM, draftRetryPrompt, draftUserPrompt } from "./prompts";
import type { ProbeResult, ResearchNotes } from "./types";

// ---------- What the model fills in ----------
// Flat and fully required (no optional fields, "" for empty) so it compiles to a strict
// output grammar. "tested" is not even an option here. Code fills slug, sources, dates.

const DraftEvidence = z.object({
  status: z.enum(["sourced", "inferred", "unknown"]),
  sourceIds: z.array(z.string()),
  note: z.string(),
});
const Labeled = z.object({ label: z.string(), evidence: DraftEvidence });

export const GuideDraftSchema = z.object({
  appName: z.string(),
  website: z.string(),
  developerPortalUrl: z.string(),
  category: z.string(),
  summary: z.object({
    oneLiner: z.string(),
    overallDifficulty: DifficultySchema,
    confidence: z.enum(["high", "medium", "low"]),
  }),
  needOwnApp: z.object({
    managedAuthLikely: z.enum(["yes", "no", "unknown"]),
    reasonsYouNeedYourOwn: z.array(z.string()),
    evidence: DraftEvidence,
  }),
  prerequisites: z.array(z.string()),
  paths: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      whenToChoose: z.string(),
      difficulty: DifficultySchema,
      effort: Labeled,
      wait: Labeled,
      steps: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          detail: z.string(),
          owner: z.enum(["agent", "human"]),
          agentHelp: z.string(),
          estTime: z.string(),
          evidence: DraftEvidence,
        }),
      ),
    }),
  ),
  requirements: z.array(
    z.object({ name: z.string(), appliesTo: z.array(z.string()), detail: z.string(), evidence: DraftEvidence }),
  ),
  scopesNotes: z.array(
    z.object({
      scope: z.string(),
      sensitivity: z.enum(["basic", "sensitive", "restricted", "unknown"]),
      note: z.string(),
      evidence: DraftEvidence,
    }),
  ),
  blockers: z.array(z.object({ issue: z.string(), howToHandle: z.string(), evidence: DraftEvidence })),
  agentCanDo: z.array(z.string()),
  youMustDo: z.array(z.string()),
  unknowns: z.array(z.string()),
});
export type GuideDraft = z.infer<typeof GuideDraftSchema>;

// ---------- Source table ----------

export type SourcedFact = ResearchNotes["facts"][number] & { sourceId: string };

/** Give every distinct URL a stable id (s1, s2…). The model can only cite these. */
export function buildSources(
  notes: ResearchNotes,
  probe: ProbeResult | null,
  today: string,
): { sources: Source[]; facts: SourcedFact[] } {
  const byUrl = new Map<string, Source>();
  const key = (u: string) => u.replace(/#.*$/, "").replace(/\/$/, "");
  const facts: SourcedFact[] = [];

  for (const f of notes.facts) {
    if (!isHttpUrl(f.sourceUrl)) continue;
    const k = key(f.sourceUrl);
    let src = byUrl.get(k);
    if (!src) {
      src = { id: `s${byUrl.size + 1}`, url: f.sourceUrl, title: f.sourceTitle || f.sourceUrl, type: f.sourceType, accessedAt: today };
      byUrl.set(k, src);
    }
    facts.push({ ...f, sourceId: src.id });
  }

  if (probe?.ok && isHttpUrl(probe.url)) {
    const src: Source = {
      id: `s${byUrl.size + 1}`,
      url: probe.url,
      title: `Automated probe of ${new URL(probe.url).hostname} (no login attempted)`,
      type: "developer_console",
      accessedAt: today,
    };
    byUrl.set(`probe:${probe.url}`, src);
    facts.push({
      claim: probe.summary,
      sourceUrl: probe.url,
      sourceTitle: src.title,
      quote: `HTTP ${probe.status}${probe.redirected ? ` → ${probe.finalUrl}` : ""}`,
      sourceType: "developer_console",
      sourceId: src.id,
    });
  }

  return { sources: [...byUrl.values()], facts };
}

function isHttpUrl(u: string) {
  try {
    return /^https?:$/.test(new URL(u).protocol);
  } catch {
    return false;
  }
}

// ---------- Draft ----------

export async function draft(input: {
  query: string;
  slug: string;
  today: string;
  notes: ResearchNotes;
  probe: ProbeResult | null;
  usage: UsageTracker;
  signal?: AbortSignal;
}): Promise<{ guide: Guide; facts: SourcedFact[]; fixes: string[] }> {
  const { query, slug, today, notes, probe, usage, signal } = input;
  const { sources, facts } = buildSources(notes, probe, today);

  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    {
      role: "user",
      content: draftUserPrompt({
        query,
        today,
        sources: sources.map(({ id, url, title, type }) => ({ id, url, title, type })),
        notes: {
          canonicalName: notes.canonicalName,
          website: notes.website,
          developerPortalUrl: notes.developerPortalUrl,
          appCreationUrl: notes.appCreationUrl,
          category: notes.category,
          oauthStatus: notes.oauthStatus,
          facts: facts.map(({ claim, quote, sourceId, sourceType }) => ({ claim, quote, sourceId, sourceType })),
          openQuestions: notes.openQuestions,
        },
        probe,
      }),
    },
  ];

  let lastErrors: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const text = await callDraft(messages, usage, signal, attempt);
    let raw: unknown;
    try {
      raw = extractJson(text);
    } catch (e) {
      lastErrors = [`Output was not valid JSON: ${(e as Error).message}`];
      messages.push({ role: "assistant", content: text || "(empty)" }, { role: "user", content: draftRetryPrompt(lastErrors) });
      continue;
    }

    const shaped = GuideDraftSchema.safeParse(raw);
    if (!shaped.success) {
      lastErrors = shaped.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    } else {
      const assembled = assemble(shaped.data, { slug, today, sources, notes });
      const { guide: sanitized, fixes } = sanitizeAgentGuide(assembled);
      const v = validateGuide(sanitized);
      if (v.ok) return { guide: v.guide, facts, fixes };
      lastErrors = v.errors;
    }
    console.warn(`[agent] draft attempt ${attempt} failed validation:\n  ${lastErrors.slice(0, 10).join("\n  ")}`);
    messages.push({ role: "assistant", content: text }, { role: "user", content: draftRetryPrompt(lastErrors) });
  }
  throw new Error(`Draft failed validation after retry: ${lastErrors.slice(0, 5).join("; ")}`);
}

let structuredOutputUnsupported = false;

async function callDraft(
  messages: Anthropic.Beta.Messages.BetaMessageParam[],
  usage: UsageTracker,
  signal: AbortSignal | undefined,
  attempt: number,
): Promise<string> {
  const base = {
    ...FALLBACK_PARAMS,
    model: MODEL,
    max_tokens: 32000,
    system: DRAFT_SYSTEM,
    messages,
  };
  if (!structuredOutputUnsupported) {
    try {
      const msg = await getClient()
        .beta.messages.stream(
          { ...base, output_config: { effort: "medium", format: betaZodOutputFormat(GuideDraftSchema) } },
          { signal },
        )
        .finalMessage();
      usage.add(`draft#${attempt}`, msg.usage, MODEL);
      checkStop(msg);
      return messageText(msg.content);
    } catch (e) {
      // If the schema is too complex for a strict grammar, fall back to prompt-only JSON.
      if (!(e instanceof Anthropic.BadRequestError)) throw e;
      console.warn(`[agent] structured output rejected, falling back to plain JSON: ${e.message}`);
      structuredOutputUnsupported = true;
    }
  }
  const msg = await getClient()
    .beta.messages.stream(
      {
        ...base,
        output_config: { effort: "medium" },
        system: `${DRAFT_SYSTEM}\n\nReply with ONLY the guide JSON object. Its shape:\n${JSON.stringify(z.toJSONSchema(GuideDraftSchema))}`,
      },
      { signal },
    )
    .finalMessage();
  usage.add(`draft#${attempt}`, msg.usage, MODEL);
  checkStop(msg);
  return messageText(msg.content);
}

function checkStop(msg: Anthropic.Beta.Messages.BetaMessage) {
  if (msg.stop_reason === "refusal") throw new Error("The model declined to draft this guide.");
  if (msg.stop_reason === "max_tokens") throw new Error("Draft was cut off (max_tokens).");
}

/** Turn the model's draft into a full Guide: code-owned fields, empty strings → absent. */
function assemble(
  d: GuideDraft,
  ctx: { slug: string; today: string; sources: Source[]; notes: ResearchNotes },
): unknown {
  const ev = (e: GuideDraft["needOwnApp"]["evidence"]) => ({
    status: e.status,
    ...(e.sourceIds.length ? { sourceIds: e.sourceIds } : {}),
    ...(e.note.trim() ? { note: e.note.trim() } : {}),
  });
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  const pathIds = new Set(d.paths.map((p) => p.id));

  return {
    slug: ctx.slug,
    appName: d.appName || ctx.notes.canonicalName,
    website: d.website || ctx.notes.website,
    developerPortalUrl: opt(d.developerPortalUrl) ?? opt(ctx.notes.developerPortalUrl),
    category: opt(d.category) ?? opt(ctx.notes.category),
    lastChecked: ctx.today,
    oauthStatus: ctx.notes.oauthStatus,
    generatedBy: "agent",
    verified: false,
    summary: d.summary,
    needOwnApp: { ...d.needOwnApp, evidence: ev(d.needOwnApp.evidence) },
    prerequisites: d.prerequisites,
    paths: d.paths.map((p) => ({
      ...p,
      effort: { label: p.effort.label, evidence: ev(p.effort.evidence) },
      wait: { label: p.wait.label, evidence: ev(p.wait.evidence) },
      steps: p.steps.map((s) => ({
        id: s.id,
        title: s.title,
        detail: s.detail,
        owner: s.owner,
        agentHelp: opt(s.agentHelp),
        estTime: opt(s.estTime),
        evidence: ev(s.evidence),
      })),
    })),
    requirements: d.requirements.map((r) => {
      const applies = r.appliesTo.filter((id) => pathIds.has(id));
      return { ...r, appliesTo: applies.length ? applies : [...pathIds], evidence: ev(r.evidence) };
    }),
    scopesNotes: d.scopesNotes.map((s) => ({ ...s, evidence: ev(s.evidence) })),
    blockers: d.blockers.map((b) => ({ ...b, evidence: ev(b.evidence) })),
    agentCanDo: d.agentCanDo,
    youMustDo: d.youMustDo,
    unknowns: d.unknowns,
    sources: ctx.sources,
  };
}
