import type { Difficulty, EvidenceStatus, Guide, Path, SourceType } from "./schema";

/** Difficulty rubric, shared by the UI, the methodology page and the agent prompt. */
export const DIFFICULTY_RUBRIC: Record<Difficulty, { label: string; description: string }> = {
  1: { label: "Instant", description: "Self-serve, instant, no review for any scope." },
  2: { label: "Easy", description: "Self-serve; minor requirements (homepage/privacy URL) or light automated checks." },
  3: { label: "Review", description: "Review needed for public distribution; typically days; clear process." },
  4: {
    label: "Formal verification",
    description:
      "Formal verification or app review with documentation/video; weeks; possible business verification.",
  },
  5: {
    label: "Gated",
    description:
      "Gated: partner program, sales contact, security assessment, or paid tier required; uncertain timelines.",
  },
};

export const EVIDENCE_META: Record<EvidenceStatus, { label: string; description: string }> = {
  tested: { label: "Tested", description: "Done by hand by a person, with notes on what was observed." },
  sourced: { label: "Sourced", description: "Stated in a cited source, usually official docs or policy." },
  inferred: { label: "Inferred", description: "Reasoned from related sources; not stated directly. Treat with care." },
  unknown: { label: "Unknown", description: "We couldn't verify this. It's an open question, not a guess." },
};

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  official_docs: "Official docs",
  official_policy: "Policy",
  developer_console: "Console probe",
  forum: "Forum",
  blog: "Blog",
  other: "Other",
};

/**
 * The path shown on cards: the most common *public* path, i.e. the first non-testing
 * path matching the guide's overall difficulty, falling back sensibly.
 */
export function primaryPath(guide: Guide): Path {
  const isTesting = (p: Path) => /test|internal|personal|dev/i.test(p.id);
  return (
    guide.paths.find((p) => !isTesting(p) && p.difficulty === guide.summary.overallDifficulty) ??
    guide.paths.find((p) => !isTesting(p)) ??
    guide.paths[0]
  );
}

export function sourceNumber(guide: Guide, id: string): number {
  return guide.sources.findIndex((s) => s.id === id) + 1;
}

export function guideBadge(guide: Guide): "verified" | "agent" | "unverified" {
  if (guide.verified) return "verified";
  if (guide.generatedBy === "agent") return "agent";
  return "unverified";
}
