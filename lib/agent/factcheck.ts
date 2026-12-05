import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Evidence, Guide, SourceType } from "../schema";
import { FACTCHECK_MODEL, UsageTracker, getClient } from "./client";
import type { SourcedFact } from "./draft";
import { FACTCHECK_SYSTEM, factcheckUserPrompt } from "./prompts";

const VerdictsSchema = z.object({
  verdicts: z.array(
    z.object({
      id: z.string(),
      verdict: z.enum(["supported", "partial", "unsupported"]),
      suggestedStatus: z.enum(["inferred", "unknown"]),
      reason: z.string(),
    }),
  ),
});

type Claim = { id: string; where: string; text: string; evidence: Evidence };

/** Every evidence-bearing claim in a guide, with readable text for the checker. */
function collectClaims(g: Guide): Claim[] {
  const out: Claim[] = [];
  const add = (where: string, text: string, evidence: Evidence) =>
    out.push({ id: `c${out.length + 1}`, where, text: text.slice(0, 1200), evidence });

  add("needOwnApp", `Managed auth likely: ${g.needOwnApp.managedAuthLikely}. Reasons you need your own app: ${g.needOwnApp.reasonsYouNeedYourOwn.join("; ")}`, g.needOwnApp.evidence);
  for (const p of g.paths) {
    add(`${p.name} › effort`, `Active effort for path "${p.name}": ${p.effort.label}`, p.effort.evidence);
    add(`${p.name} › wait`, `Waiting on provider for path "${p.name}": ${p.wait.label}`, p.wait.evidence);
    for (const s of p.steps) add(`${p.name} › step "${s.title}"`, `${s.title}. ${s.detail}`, s.evidence);
  }
  for (const r of g.requirements) add(`requirement "${r.name}"`, `${r.name}: ${r.detail}`, r.evidence);
  for (const s of g.scopesNotes) add(`scope ${s.scope}`, `Scope ${s.scope} is ${s.sensitivity}. ${s.note}`, s.evidence);
  for (const b of g.blockers) add(`blocker "${b.issue}"`, `${b.issue}. ${b.howToHandle}`, b.evidence);
  return out;
}

export type FactcheckResult = {
  guide: Guide;
  checked: number;
  downgraded: number;
  partial: number;
  officialShare: number;
};

/**
 * Stage 5: check each "sourced" claim against the quotes of the sources it cites.
 * Unsupported claims are downgraded; confidence is recomputed from the share of claims
 * backed by official sources.
 */
export async function factcheck(input: {
  guide: Guide;
  facts: SourcedFact[];
  usage: UsageTracker;
  signal?: AbortSignal;
}): Promise<FactcheckResult> {
  const guide = structuredClone(input.guide);
  const claims = collectClaims(guide);
  const sourced = claims.filter((c) => c.evidence.status === "sourced");

  const quotesBySource = new Map<string, string[]>();
  for (const f of input.facts) {
    const list = quotesBySource.get(f.sourceId) ?? [];
    list.push(`"${f.quote}" (supports: ${f.claim})`);
    quotesBySource.set(f.sourceId, list);
  }

  let downgraded = 0;
  let partial = 0;

  if (sourced.length) {
    const payload = sourced.map((c) => ({
      id: c.id,
      claim: c.text,
      citedSources: (c.evidence.sourceIds ?? []).map((sid) => {
        const s = guide.sources.find((x) => x.id === sid);
        return { id: sid, title: s?.title, type: s?.type, quotes: quotesBySource.get(sid) ?? [] };
      }),
    }));

    const msg = await getClient().beta.messages.parse(
      {
        // A narrow comparison task, so it runs on the cheap model. (Haiku has no server-side
        // refusal fallback; if it declines, claims simply keep their current status.)
        model: FACTCHECK_MODEL,
        max_tokens: 16000,
        system: FACTCHECK_SYSTEM,
        output_config: { effort: "low", format: betaZodOutputFormat(VerdictsSchema) },
        messages: [{ role: "user", content: factcheckUserPrompt(payload) }],
      },
      { signal: input.signal },
    );
    input.usage.add("factcheck", msg.usage, FACTCHECK_MODEL);
    const verdicts = new Map((msg.parsed_output?.verdicts ?? []).map((v) => [v.id, v]));

    for (const c of sourced) {
      const v = verdicts.get(c.id);
      if (!v) continue;
      if (v.verdict === "unsupported") {
        c.evidence.status = v.suggestedStatus;
        c.evidence.note = joinNote(c.evidence.note, `Fact-check: the cited source didn't support this (${v.reason}).`);
        downgraded++;
      } else if (v.verdict === "partial") {
        c.evidence.note = joinNote(c.evidence.note, `Fact-check: only partly supported by the source (${v.reason}).`);
        partial++;
      }
    }
  }

  const officialShare = officialBackedShare(guide, claims);
  guide.summary.confidence = confidenceFor(guide, officialShare);

  return { guide, checked: sourced.length, downgraded, partial, officialShare };
}

const OFFICIAL: SourceType[] = ["official_docs", "official_policy", "developer_console"];

function officialBackedShare(g: Guide, claims: Claim[]): number {
  if (!claims.length) return 0;
  const typeOf = new Map(g.sources.map((s) => [s.id, s.type]));
  const backed = claims.filter(
    (c) => c.evidence.status === "sourced" && (c.evidence.sourceIds ?? []).some((id) => OFFICIAL.includes(typeOf.get(id)!)),
  ).length;
  return backed / claims.length;
}

function confidenceFor(g: Guide, share: number): Guide["summary"]["confidence"] {
  const officialSources = g.sources.filter((s) => OFFICIAL.includes(s.type)).length;
  if (g.oauthStatus && g.oauthStatus !== "found") return "low";
  if (share >= 0.6 && officialSources >= 3) return "high";
  if (share >= 0.3 && officialSources >= 1) return "medium";
  return "low";
}

function joinNote(a: string | undefined, b: string) {
  return a ? `${a} ${b}` : b;
}
