import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { validateGuide, type Guide } from "./schema";

/**
 * Seed guide loader (committed JSON in /data/guides).
 * Phase 5 adds generated guides from KV / data/generated.
 */
const GUIDES_DIR = path.join(process.cwd(), "data", "guides");

async function readGuideFile(file: string): Promise<Guide> {
  const raw = JSON.parse(await fs.readFile(path.join(GUIDES_DIR, file), "utf8"));
  const r = validateGuide(raw);
  if (!r.ok) {
    throw new Error(`Invalid guide ${file}:\n  ${r.errors.join("\n  ")}`);
  }
  return r.guide;
}

// Seed guides are committed files, so they're safe to cache (and prerender).
export async function listSeedGuides(): Promise<Guide[]> {
  "use cache";
  const files = (await fs.readdir(GUIDES_DIR)).filter((f) => f.endsWith(".json"));
  const guides = await Promise.all(files.map(readGuideFile));
  return guides.sort((a, b) => a.appName.localeCompare(b.appName));
}

export async function getSeedGuide(slug: string): Promise<Guide | null> {
  "use cache";
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  try {
    return await readGuideFile(`${slug}.json`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
