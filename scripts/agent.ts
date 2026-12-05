/**
 * Run the agent pipeline from the command line.
 *
 *   npm run agent -- github            # research → probe → draft → factcheck → save
 *   npm run agent -- "notion.so" --force --timeout 180
 *
 * Writes data/generated/<slug>.json. Reads ANTHROPIC_API_KEY from .env.local / .env.
 */
import { runPipeline } from "../lib/agent/pipeline";
import type { PipelineEvent } from "../lib/agent/types";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {
    // file missing: fine
  }
}

const args = process.argv.slice(2);
const force = args.includes("--force");
const tIdx = args.indexOf("--timeout");
const timeoutMs = tIdx >= 0 ? Number(args[tIdx + 1]) * 1000 : undefined;
const query = args.filter((a, i) => !a.startsWith("--") && (tIdx < 0 || i !== tIdx + 1)).join(" ");

if (!query) {
  console.error('Usage: npm run agent -- <app name or website> [--force] [--timeout <seconds>]');
  process.exit(1);
}

const t0 = Date.now();
const secs = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s`;
const icon: Record<string, string> = { running: "…", progress: " ·", done: "✓", error: "✗" };

function print(e: PipelineEvent) {
  const indent = e.status === "progress" ? "    " : "";
  console.log(`${secs()} ${indent}${icon[e.status] ?? " "} [${e.stage}] ${e.message}`);
}

async function main() {
  const result = await runPipeline(query, { force, timeoutMs, emit: print });

  if (result.kind === "guide") {
    const g = result.guide;
    console.log(`\n${g.appName}: ${g.summary.oneLiner}`);
    console.log(`difficulty ${g.summary.overallDifficulty}/5 · confidence ${g.summary.confidence} · outcome ${result.outcome}${result.cached ? " · cached" : ""}`);
    for (const p of g.paths) {
      console.log(`  ${p.id.padEnd(18)} d${p.difficulty}  effort: ${p.effort.label} [${p.effort.evidence.status}]  wait: ${p.wait.label} [${p.wait.evidence.status}]`);
    }
    const counts: Record<string, number> = {};
    const walk = (o: unknown) => {
      if (o && typeof o === "object") {
        const st = (o as { status?: unknown }).status;
        if (typeof st === "string" && ["tested", "sourced", "inferred", "unknown"].includes(st)) counts[st] = (counts[st] ?? 0) + 1;
        Object.values(o).forEach(walk);
      }
    };
    walk(g);
    console.log(`  evidence: ${JSON.stringify(counts)}`);
    console.log(`  → data/generated/${g.slug}.json`);
  } else {
    console.log(`\n${result.kind}: ${result.message}`);
    process.exitCode = result.kind === "error" ? 1 : 0;
  }
}

main();
