/**
 * Validates every guide JSON in data/guides (and data/generated, data/agent-baseline)
 * against lib/schema.ts, then self-tests the enforced rules.
 *
 *   npm run validate
 */
import fs from "node:fs";
import path from "node:path";
import { validateGuide, sanitizeAgentGuide, type Guide } from "../lib/schema";

const dirs = ["data/guides", "data/generated", "data/agent-baseline", "data/examples"];
let failed = 0;
let checked = 0;

for (const dir of dirs) {
  const abs = path.join(process.cwd(), dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).filter((f) => f.endsWith(".json"))) {
    checked++;
    const r = validateGuide(JSON.parse(fs.readFileSync(path.join(abs, f), "utf8")));
    if (r.ok) console.log(`✓ ${dir}/${f}`);
    else {
      failed++;
      console.log(`✗ ${dir}/${f}\n  ${r.errors.join("\n  ")}`);
    }
  }
}

// ---- Rule self-tests against a mutated copy of the GitHub sample ----
const base: Guide = JSON.parse(fs.readFileSync("data/guides/github.json", "utf8"));
const step = (g: Guide) => g.paths[0].steps[0].evidence;
const expectFail = (name: string, g: unknown, needle: string) => {
  const r = validateGuide(g);
  const ok = !r.ok && r.errors.some((e) => e.includes(needle));
  console.log(`${ok ? "✓" : "✗"} rule: ${name}`);
  if (!ok) failed++;
};

let g = structuredClone(base);
step(g).status = "sourced"; delete step(g).sourceIds;
expectFail("sourced needs a sourceId", g, "needs at least one sourceId");

g = structuredClone(base);
step(g).sourceIds = ["s99"];
expectFail("sourceIds must exist", g, 'unknown sourceId "s99"');

g = structuredClone(base);
g.generatedBy = "agent"; step(g).status = "tested";
expectFail("tested only on human guides", g, "only allowed on human-generated");

g = structuredClone(base);
(g.paths[0] as { steps: unknown[] }).steps = [];
expectFail("path needs ≥1 step", g, "at least one step");

g = structuredClone(base);
(g as { sources: unknown[] }).sources = [];
expectFail("guide needs ≥1 source", g, "at least one source");

g = structuredClone(base);
g.generatedBy = "agent"; g.verified = true; step(g).status = "tested";
const { guide, fixes } = sanitizeAgentGuide(g);
const after = validateGuide(guide);
const sanitizeOk = after.ok && !after.guide.verified && after.guide.paths[0].steps[0].evidence.status === "inferred";
console.log(`${sanitizeOk ? "✓" : "✗"} sanitize: agent "tested" → "inferred" (${fixes.length} fixes)`);
if (!sanitizeOk) failed++;

console.log(`\n${checked} guide file(s) checked, ${failed} failure(s).`);
process.exit(failed ? 1 : 0);
