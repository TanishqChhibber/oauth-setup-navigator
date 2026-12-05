import { z } from "zod";
import { SourceTypeSchema } from "../schema";

// ---------- Pipeline events (streamed to the UI over SSE in phase 4) ----------

export const STAGES = [
  "identify", // Identifying app & developer portal
  "search", // Searching docs
  "read", // Reading sources
  "probe", // Probing app-registration page
  "draft", // Drafting guide
  "factcheck", // Fact-checking claims against sources
  "save",
] as const;
export type Stage = (typeof STAGES)[number];

export type PipelineEvent =
  | { stage: Stage; status: "running" | "done" | "progress"; message: string; data?: unknown }
  | { stage: "cached"; status: "done"; message: string; slug: string }
  | { stage: "done"; status: "done"; message: string; slug: string; outcome: GuideOutcome }
  | { stage: "not_found"; status: "done"; message: string; sources: { url: string; title: string }[] }
  | { stage: "limited"; status: "error"; message: string } // demo budget guard
  | { stage: "error"; status: "error"; message: string };

/** ok = normal guide; no_oauth = we found the app but no public OAuth flow; low_confidence = partial guide. */
export type GuideOutcome = "ok" | "no_oauth" | "low_confidence";

export type EmitFn = (e: PipelineEvent) => void;

// ---------- Research notes (output of research.ts) ----------

export const ResearchFactSchema = z.object({
  claim: z.string(),
  sourceUrl: z.string(),
  sourceTitle: z.string(),
  quote: z.string(), // ≤ 25 words, verbatim from the source
  sourceType: SourceTypeSchema,
});
export type ResearchFact = z.infer<typeof ResearchFactSchema>;

export const ResearchNotesSchema = z.object({
  appIdentified: z.boolean(), // false for garbage input ("asdfgh")
  canonicalName: z.string(), // "Google (Gmail)", or the raw query if unidentified
  website: z.string(), // "" if unknown
  developerPortalUrl: z.string(), // "" if unknown
  appCreationUrl: z.string(), // "" if unknown; the page where you register an OAuth app
  category: z.string(), // "" if unknown
  oauthStatus: z.enum(["found", "not_found", "unclear"]),
  facts: z.array(ResearchFactSchema),
  openQuestions: z.array(z.string()),
});
export type ResearchNotes = z.infer<typeof ResearchNotesSchema>;

// ---------- Probe result (output of probe.ts) ----------

export type ProbeResult = {
  url: string;
  ok: boolean; // request completed (any HTTP status)
  status?: number;
  finalUrl?: string;
  redirected: boolean;
  requiresLogin: boolean;
  inconclusive: boolean; // couldn't tell (client-rendered page, network error)
  error?: string;
  summary: string; // human-readable fact, e.g. "App creation requires signing in…"
};
