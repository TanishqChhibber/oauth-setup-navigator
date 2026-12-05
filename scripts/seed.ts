/**
 * Seed the guide library by running the agent pipeline.
 *
 *   npm run seed -- github slack google linkedin
 *   npm run seed -- slack --force        # ignore a <7-day-old cached run, research again
 *   npm run seed -- github --overwrite   # replace a seed that has hand-verified edits
 *
 * For each app it writes:
 *   data/guides/<slug>.json          generatedBy "human", verified false: YOU then test it by hand,
 *                                    mark steps "tested", fix errors and set verified: true
 *   data/agent-baseline/<slug>.json  the raw agent output, kept untouched for the
 *                                    agent-vs-reality comparison on /verification
 *
 * Reuses a guide the agent generated in the last 7 days (data/generated/) unless --force,
 * so re-seeding doesn't spend API credit twice.
 */
import fs from "node:fs";
import path from "node:path";
import { runPipeline } from "../lib/agent/pipeline";
import type { PipelineEvent } from "../lib/agent/types";
import type { Guide } from "../lib/schema";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {
    // missing: fine
  }
}

/** Clearer research queries for names that are ambiguous on their own. */
const SEED_QUERIES: Record<string, string> = {
  google: "Google OAuth for Gmail and Google Workspace APIs (Google Cloud console, OAuth consent screen, app verification)",
  slack: "Slack (Slack apps with OAuth, api.slack.com)",
  linkedin: "LinkedIn (LinkedIn developer apps with OAuth, Sign In with LinkedIn and LinkedIn APIs)",
  github: "GitHub (OAuth apps)",
};

const args = process.argv.slice(2);
const force = args.includes("--force");
const overwrite = args.includes("--overwrite");
const slugs = args.filter((a) => !a.startsWith("--"));

if (!slugs.length) {
  console.error("Usage: npm run seed -- <slug> [<slug>…] [--force] [--overwrite]");
  process.exit(1);
}

const GUIDES = path.join("data", "guides");
const BASELINE = path.join("data", "agent-baseline");

function hasHandEdits(file: string): boolean {
  if (!fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, "utf8");
  const g = JSON.parse(text) as Guide;
  return g.verified || text.includes('"status": "tested"');
}

function write(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

async function main() {
  const summary: string[] = [];
  for (const raw of slugs) {
    const slug = raw.toLowerCase();
    const seedFile = path.join(GUIDES, `${slug}.json`);
    if (hasHandEdits(seedFile) && !overwrite) {
      summary.push(`- ${slug}: skipped (has hand-verified edits; pass --overwrite to replace)`);
      continue;
    }

    console.log(`\n=== ${slug} ===`);
    const t0 = Date.now();
    const print = (e: PipelineEvent) => {
      if (e.status === "progress") return; // keep seed output short
      console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s [${e.stage}] ${e.message}`);
    };
    const result = await runPipeline(SEED_QUERIES[slug] ?? slug, {
      slug,
      force,
      emit: print,
      save: false, // seeds live in data/guides, not the generated store
      timeoutMs: 240_000, // not a live demo: give it room
    });

    if (result.kind !== "guide") {
      summary.push(`- ${slug}: FAILED (${result.kind}: ${result.message})`);
      continue;
    }

    const agentGuide = result.guide;
    write(path.join(BASELINE, `${slug}.json`), agentGuide);
    write(seedFile, { ...agentGuide, generatedBy: "human", verified: false } satisfies Guide);
    summary.push(
      `- ${slug}: ✓ difficulty ${agentGuide.summary.overallDifficulty}/5, confidence ${agentGuide.summary.confidence}` +
        `${result.cached ? " (reused cached agent run, $0)" : ""}`,
    );
  }

  console.log(`\nSeed summary:\n${summary.join("\n")}`);
  console.log(
    "\nNext: test each guide by hand, then edit data/guides/<slug>.json — mark steps you did as" +
      ' "tested" (with a note), fix what was wrong, set verified: true. Leave data/agent-baseline/ untouched.',
  );
}

main();
