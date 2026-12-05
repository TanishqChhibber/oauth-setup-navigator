import type { Evidence, Guide } from "./schema";
import { DIFFICULTY_RUBRIC, EVIDENCE_META, SOURCE_TYPE_LABEL, sourceNumber } from "./guide-utils";

/** Export a whole guide as clean markdown for Slack / Notion / GitHub issues. */
export function guideToMarkdown(guide: Guide, shareUrl?: string): string {
  const ev = (e: Evidence) => {
    const refs = (e.sourceIds ?? []).map((id) => `[${sourceNumber(guide, id)}]`).join("");
    return `_${EVIDENCE_META[e.status].label}${refs ? ` ${refs}` : ""}_`;
  };
  const L: string[] = [];
  const badge = guide.verified ? "Verified" : guide.generatedBy === "agent" ? "Agent-generated" : "Not yet verified";

  L.push(`# ${guide.appName}: OAuth app setup guide`, "");
  L.push(`> ${guide.summary.oneLiner}`, "");
  L.push(
    `**${badge}** · Last checked ${guide.lastChecked} · Confidence: ${guide.summary.confidence} · Website: ${guide.website}` +
      (guide.developerPortalUrl ? ` · Developer portal: ${guide.developerPortalUrl}` : ""),
  );
  if (shareUrl) L.push("", `Interactive version: ${shareUrl}`);

  L.push("", "## Do you need your own app?", "");
  L.push(`Managed auth likely available: **${guide.needOwnApp.managedAuthLikely}** ${ev(guide.needOwnApp.evidence)}`, "");
  L.push("You'd need your own OAuth app if:");
  guide.needOwnApp.reasonsYouNeedYourOwn.forEach((r) => L.push(`- ${r}`));

  if (guide.prerequisites.length) {
    L.push("", "## Prerequisites", "");
    guide.prerequisites.forEach((p) => L.push(`- ${p}`));
  }

  L.push("", "## Paths", "");
  L.push("| Path | Difficulty | Your effort | Waiting on provider |", "|---|---|---|---|");
  guide.paths.forEach((p) =>
    L.push(
      `| ${p.name} | ${guide.partial ? "Not assessed" : `${p.difficulty}/5 (${DIFFICULTY_RUBRIC[p.difficulty].label})`} | ${p.effort.label} ${ev(p.effort.evidence)} | ${p.wait.label} ${ev(p.wait.evidence)} |`,
    ),
  );

  for (const p of guide.paths) {
    L.push("", `### ${p.name}`, "", `_When to choose:_ ${p.whenToChoose}`, "");
    p.steps.forEach((s, i) => {
      const who = s.owner === "agent" ? "🤖 Agent can do" : "👤 You";
      L.push(`${i + 1}. **${s.title}** (${who}${s.estTime ? `, ~${s.estTime}` : ""}) ${ev(s.evidence)}`);
      s.detail
        .split("\n")
        .forEach((line) => L.push(line.trim() ? `   ${line}` : ""));
      if (s.agentHelp) L.push(`   🤖 Agent help: ${s.agentHelp}`);
      if (s.evidence.note) L.push(`   _Note: ${s.evidence.note}_`);
    });
    const reqs = guide.requirements.filter((r) => r.appliesTo.includes(p.id));
    if (reqs.length) {
      L.push("", "**Requirements for this path:**");
      reqs.forEach((r) => L.push(`- [ ] **${r.name}**: ${r.detail} ${ev(r.evidence)}`));
    }
  }

  if (guide.scopesNotes.length) {
    L.push("", "## Scopes", "", "| Scope | Sensitivity | Note | Evidence |", "|---|---|---|---|");
    guide.scopesNotes.forEach((s) =>
      L.push(`| \`${s.scope}\` | ${s.sensitivity} | ${s.note.replace(/\|/g, "\\|")} | ${ev(s.evidence)} |`),
    );
  }

  if (guide.blockers.length) {
    L.push("", "## Common blockers", "");
    guide.blockers.forEach((b) => L.push(`- **${b.issue}**: ${b.howToHandle} ${ev(b.evidence)}`));
  }

  L.push("", "## Who does what", "", "**🤖 Agent can do:**");
  guide.agentCanDo.forEach((a) => L.push(`- ${a}`));
  L.push("", "**👤 You must do:**");
  guide.youMustDo.forEach((a) => L.push(`- ${a}`));

  if (guide.unknowns.length) {
    L.push("", "## We couldn't verify", "");
    guide.unknowns.forEach((u) => L.push(`- ${u}`));
  }

  L.push("", "## Sources", "");
  guide.sources.forEach((s, i) =>
    L.push(`${i + 1}. [${s.title}](${s.url}) (${SOURCE_TYPE_LABEL[s.type]}, accessed ${s.accessedAt})`),
  );

  L.push(
    "",
    "---",
    "_Evidence labels: Tested = done by hand · Sourced = stated in a cited source · Inferred = reasoned, not stated · Unknown = couldn't verify._",
  );
  return L.join("\n") + "\n";
}
