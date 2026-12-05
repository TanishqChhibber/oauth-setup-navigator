import { validateGuide, type Guide } from "../schema";
import { buildSources } from "./draft";
import type { ProbeResult, ResearchNotes } from "./types";

/**
 * Fallback when drafting fails (validation twice, timeout, API error after research):
 * build a clearly-labeled partial guide straight from the research notes, with no model call.
 * Every finding keeps its source; nothing new is claimed. Returns null if there's nothing to show.
 */
function originOf(u: string): string {
  try {
    return new URL(u).origin;
  } catch {
    return "";
  }
}

export function buildPartialGuide(input: {
  slug: string;
  query: string;
  today: string;
  notes: ResearchNotes;
  probe: ProbeResult | null;
  reason: string;
}): Guide | null {
  const { slug, query, today, notes, probe, reason } = input;
  const { sources, facts } = buildSources(notes, probe, today);
  if (!sources.length) return null;

  const name = notes.canonicalName || query;
  const portal = notes.appCreationUrl || notes.developerPortalUrl;
  const steps: Guide["paths"][number]["steps"] = [];

  if (portal) {
    const probeSrc = sources.find((s) => s.type === "developer_console");
    steps.push({
      id: "open-portal",
      title: `Open the ${name} developer portal`,
      detail: `Start at <${portal}>.${probe ? `\n\n${probe.summary}` : ""}`,
      owner: "human",
      evidence: probeSrc
        ? { status: "sourced", sourceIds: [probeSrc.id] }
        : { status: "inferred", note: "Portal URL found during research." },
    });
  }

  facts
    .filter((f) => f.sourceType !== "developer_console")
    .slice(0, 12)
    .forEach((f, i) => {
      steps.push({
        id: `finding-${i + 1}`,
        title: f.claim.length > 110 ? `${f.claim.slice(0, 107)}…` : f.claim,
        detail: `> ${f.quote}\n\nSource: [${f.sourceTitle}](${f.sourceUrl})`,
        owner: "human",
        evidence: { status: "sourced", sourceIds: [f.sourceId], note: "Research finding; not turned into a step-by-step instruction." },
      });
    });

  if (!steps.length) return null;
  const unknownEv = { status: "unknown" as const, note: "The guide couldn't be fully drafted, so this wasn't estimated." };

  const guide = {
    slug,
    appName: name,
    website: notes.website || originOf(portal),
    developerPortalUrl: notes.developerPortalUrl || undefined,
    category: notes.category || undefined,
    lastChecked: today,
    oauthStatus: notes.oauthStatus,
    generatedBy: "agent" as const,
    verified: false,
    partial: true,
    summary: {
      oneLiner: `Partial guide: the agent researched ${name} but couldn't finish writing step-by-step instructions. Below are its sourced findings.`,
      overallDifficulty: 3 as const,
      confidence: "low" as const,
    },
    needOwnApp: { managedAuthLikely: "unknown" as const, reasonsYouNeedYourOwn: [], evidence: { status: "unknown" as const } },
    prerequisites: [],
    paths: [
      {
        id: "findings",
        name: "Research findings (partial)",
        whenToChoose: "The full guide couldn't be drafted. Use these sourced findings as a starting point, or regenerate.",
        difficulty: 3 as const,
        effort: { label: "Unknown", evidence: unknownEv },
        wait: { label: "Unknown", evidence: unknownEv },
        steps,
      },
    ],
    requirements: [],
    scopesNotes: [],
    blockers: [],
    agentCanDo: [],
    youMustDo: [],
    unknowns: [
      `The agent couldn't finish drafting this guide (${reason}). Difficulty, effort and waiting time weren't assessed: the difficulty shown is a placeholder.`,
      ...notes.openQuestions,
    ],
    sources,
  };
  const v = validateGuide(guide);
  return v.ok ? v.guide : null;
}
