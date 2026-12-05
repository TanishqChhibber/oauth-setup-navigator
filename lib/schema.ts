import { z } from "zod";

/**
 * Single source of truth for the guide data model.
 *
 * Three layers to keep separate (in data and in copy):
 *  1. Provider OAuth app   – one per developer per provider (client ID + secret)
 *  2. Developer integration – their product code that uses it
 *  3. User connections      – each end user consents and gets a token
 *
 * A guide describes layer 1: how to get your own provider OAuth app.
 */

// ---------- Evidence ----------

export const EvidenceStatusSchema = z.enum(["tested", "sourced", "inferred", "unknown"]);
export type EvidenceStatus = z.infer<typeof EvidenceStatusSchema>;

export const EvidenceSchema = z.object({
  status: EvidenceStatusSchema,
  sourceIds: z.array(z.string()).optional(), // refs into guide.sources
  note: z.string().optional(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const SourceTypeSchema = z.enum([
  "official_docs",
  "official_policy",
  "developer_console",
  "forum",
  "blog",
  "other",
]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const SourceSchema = z.object({
  id: z.string().min(1), // "s1", "s2"…
  url: z.string().url(),
  title: z.string().min(1),
  type: SourceTypeSchema,
  accessedAt: z.string().min(1), // ISO date
});
export type Source = z.infer<typeof SourceSchema>;

// ---------- Steps & paths ----------

export const StepSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1), // imperative, short
  detail: z.string(), // markdown
  owner: z.enum(["agent", "human"]),
  agentHelp: z.string().optional(),
  estTime: z.string().optional(),
  evidence: EvidenceSchema,
});
export type Step = z.infer<typeof StepSchema>;

export const DifficultySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const LabeledEvidenceSchema = z.object({
  label: z.string().min(1),
  evidence: EvidenceSchema,
});

export const PathSchema = z.object({
  id: z.string().min(1), // "testing", "public-basic", "public-sensitive"
  name: z.string().min(1),
  whenToChoose: z.string(),
  difficulty: DifficultySchema,
  effort: LabeledEvidenceSchema, // your active work, e.g. "30–60 min"
  wait: LabeledEvidenceSchema, // waiting on provider, e.g. "3–5 business days"
  steps: z.array(StepSchema).min(1, "Every path needs at least one step"),
});
export type Path = z.infer<typeof PathSchema>;

// ---------- Requirements, scopes, blockers ----------

export const RequirementSchema = z.object({
  name: z.string().min(1),
  appliesTo: z.array(z.string()), // path ids
  detail: z.string(),
  evidence: EvidenceSchema,
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const ScopeNoteSchema = z.object({
  scope: z.string().min(1),
  sensitivity: z.enum(["basic", "sensitive", "restricted", "unknown"]),
  note: z.string(),
  evidence: EvidenceSchema,
});
export type ScopeNote = z.infer<typeof ScopeNoteSchema>;

export const BlockerSchema = z.object({
  issue: z.string().min(1),
  howToHandle: z.string(),
  evidence: EvidenceSchema,
});
export type Blocker = z.infer<typeof BlockerSchema>;

// ---------- Guide ----------

const GuideBaseSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/, "slug must be lowercase kebab-case"),
  appName: z.string().min(1),
  website: z.string(),
  developerPortalUrl: z.string().optional(),
  category: z.string().optional(),
  lastChecked: z.string().min(1), // ISO date
  // Whether research found a public OAuth flow. Absent = "found" (hand-written guides).
  oauthStatus: z.enum(["found", "not_found", "unclear"]).optional(),
  // True when drafting failed and the guide is raw research findings: difficulty is a placeholder.
  partial: z.boolean().optional(),
  generatedBy: z.enum(["human", "agent"]),
  verified: z.boolean(), // true only for hand-verified seed guides
  summary: z.object({
    oneLiner: z.string(),
    overallDifficulty: DifficultySchema, // for the most common public path
    confidence: z.enum(["high", "medium", "low"]),
  }),
  needOwnApp: z.object({
    // Do NOT claim Composio managed-auth support unless sourced.
    managedAuthLikely: z.enum(["yes", "no", "unknown"]),
    reasonsYouNeedYourOwn: z.array(z.string()),
    evidence: EvidenceSchema,
  }),
  prerequisites: z.array(z.string()),
  paths: z.array(PathSchema).min(1),
  requirements: z.array(RequirementSchema),
  scopesNotes: z.array(ScopeNoteSchema),
  blockers: z.array(BlockerSchema),
  agentCanDo: z.array(z.string()),
  youMustDo: z.array(z.string()),
  unknowns: z.array(z.string()),
  sources: z.array(SourceSchema).min(1, "Every guide needs at least one source"),
});

// ---------- Evidence traversal ----------

/** Every Evidence object in a guide, with a human-readable location for error messages. */
export function collectEvidence(
  g: z.infer<typeof GuideBaseSchema>,
): { where: string; evidence: Evidence }[] {
  const out: { where: string; evidence: Evidence }[] = [];
  out.push({ where: "needOwnApp", evidence: g.needOwnApp.evidence });
  g.paths.forEach((p) => {
    out.push({ where: `paths[${p.id}].effort`, evidence: p.effort.evidence });
    out.push({ where: `paths[${p.id}].wait`, evidence: p.wait.evidence });
    p.steps.forEach((s) =>
      out.push({ where: `paths[${p.id}].steps[${s.id}]`, evidence: s.evidence }),
    );
  });
  g.requirements.forEach((r, i) =>
    out.push({ where: `requirements[${i}] (${r.name})`, evidence: r.evidence }),
  );
  g.scopesNotes.forEach((s, i) =>
    out.push({ where: `scopesNotes[${i}] (${s.scope})`, evidence: s.evidence }),
  );
  g.blockers.forEach((b, i) =>
    out.push({ where: `blockers[${i}]`, evidence: b.evidence }),
  );
  return out;
}

/**
 * Validation rules enforced in code (not just in prompts):
 *  - status "sourced" must cite ≥1 sourceId that exists in guide.sources
 *  - any cited sourceId must exist
 *  - status "tested" is only allowed when generatedBy === "human"
 *  - requirement.appliesTo must reference real path ids
 *  - source ids and path ids must be unique
 */
export const GuideSchema = GuideBaseSchema.superRefine((g, ctx) => {
  const sourceIds = new Set<string>();
  g.sources.forEach((s, i) => {
    if (sourceIds.has(s.id)) {
      ctx.addIssue({ code: "custom", path: ["sources", i, "id"], message: `Duplicate source id "${s.id}"` });
    }
    sourceIds.add(s.id);
  });

  const pathIds = new Set<string>();
  g.paths.forEach((p, i) => {
    if (pathIds.has(p.id)) {
      ctx.addIssue({ code: "custom", path: ["paths", i, "id"], message: `Duplicate path id "${p.id}"` });
    }
    pathIds.add(p.id);
  });

  for (const { where, evidence } of collectEvidence(g)) {
    if (evidence.status === "sourced" && !(evidence.sourceIds?.length)) {
      ctx.addIssue({ code: "custom", path: [where], message: `${where}: "sourced" needs at least one sourceId` });
    }
    for (const id of evidence.sourceIds ?? []) {
      if (!sourceIds.has(id)) {
        ctx.addIssue({ code: "custom", path: [where], message: `${where}: unknown sourceId "${id}"` });
      }
    }
    if (evidence.status === "tested" && g.generatedBy !== "human") {
      ctx.addIssue({
        code: "custom",
        path: [where],
        message: `${where}: "tested" is only allowed on human-generated guides`,
      });
    }
  }

  g.requirements.forEach((r, i) => {
    for (const pid of r.appliesTo) {
      if (!pathIds.has(pid)) {
        ctx.addIssue({
          code: "custom",
          path: ["requirements", i, "appliesTo"],
          message: `requirements[${i}] (${r.name}): unknown path id "${pid}"`,
        });
      }
    }
  });
});

export type Guide = z.infer<typeof GuideSchema>;

// ---------- Sanitizing agent output ----------

/**
 * Repairs agent output before strict validation, so honest-but-imperfect output
 * isn't thrown away:
 *  - "tested" on an agent guide → "inferred" (+ note). Agents never test.
 *  - "sourced" with no valid sourceIds → "inferred" (+ note).
 *  - dangling sourceIds are dropped.
 *  - agent guides are never `verified`.
 * Returns the repaired guide and a list of what was changed.
 */
export function sanitizeAgentGuide(input: unknown): { guide: unknown; fixes: string[] } {
  const parsed = GuideBaseSchema.safeParse(input);
  if (!parsed.success) return { guide: input, fixes: [] }; // let strict validation report shape errors

  const g = structuredClone(parsed.data);
  const fixes: string[] = [];
  const sourceIds = new Set(g.sources.map((s) => s.id));

  if (g.generatedBy === "agent" && g.verified) {
    g.verified = false;
    fixes.push("verified: agent guides cannot be verified → false");
  }

  for (const { where, evidence } of collectEvidence(g)) {
    if (evidence.sourceIds) {
      const valid = evidence.sourceIds.filter((id) => sourceIds.has(id));
      if (valid.length !== evidence.sourceIds.length) {
        fixes.push(`${where}: dropped unknown sourceIds`);
        evidence.sourceIds = valid;
      }
    }
    if (evidence.status === "tested" && g.generatedBy === "agent") {
      evidence.status = "inferred";
      evidence.note = appendNote(evidence.note, "Downgraded from 'tested': agent output cannot claim hands-on testing.");
      fixes.push(`${where}: tested → inferred`);
    }
    if (evidence.status === "sourced" && !(evidence.sourceIds?.length)) {
      evidence.status = "inferred";
      evidence.note = appendNote(evidence.note, "Downgraded from 'sourced': no valid source was cited.");
      fixes.push(`${where}: sourced without sources → inferred`);
    }
  }

  return { guide: g, fixes };
}

function appendNote(note: string | undefined, add: string) {
  return note ? `${note} ${add}` : add;
}

/** Validate a guide; returns typed data or a flat list of readable errors. */
export function validateGuide(
  input: unknown,
): { ok: true; guide: Guide } | { ok: false; errors: string[] } {
  const r = GuideSchema.safeParse(input);
  if (r.success) return { ok: true, guide: r.data };
  return {
    ok: false,
    errors: r.error.issues.map((i) =>
      i.code === "custom" ? i.message : `${i.path.join(".")}: ${i.message}`,
    ),
  };
}
