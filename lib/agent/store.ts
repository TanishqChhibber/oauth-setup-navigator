import fs from "node:fs/promises";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { validateGuide, type Guide } from "../schema";

/**
 * Storage for agent-generated guides (and the rate-limit counters).
 *
 *  - Upstash Redis when KV_REST_API_URL/KV_REST_API_TOKEN (Vercel Marketplace) or
 *    UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN are set.
 *  - Otherwise JSON files in data/generated/ (local dev). On Vercel without Redis the
 *    filesystem is read-only, so files go to /tmp: works, but only per instance.
 */
const SLUG_RE = /^[a-z0-9-]+$/;
const RECENT_KEY = "guides:recent"; // sorted set: slug → saved-at ms
const guideKey = (slug: string) => `guide:${slug}`;

export function hasRedis(): boolean {
  return Boolean(
    (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) ||
      (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN),
  );
}

let redis: Redis | null = null;
export function getRedis(): Redis | null {
  if (!hasRedis()) return null;
  redis ??= Redis.fromEnv();
  return redis;
}

const GENERATED_DIR = process.env.VERCEL
  ? path.join("/tmp", "generated")
  : path.join(process.cwd(), "data", "generated");

// ---------- Guides ----------

export async function getGeneratedGuide(slug: string): Promise<Guide | null> {
  if (!SLUG_RE.test(slug)) return null;
  const r = getRedis();
  let raw: unknown = null;
  if (r) {
    raw = await r.get(guideKey(slug));
  } else {
    try {
      raw = JSON.parse(await fs.readFile(path.join(GENERATED_DIR, `${slug}.json`), "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  if (!raw) return null;
  const v = validateGuide(raw);
  return v.ok ? v.guide : null;
}

export async function saveGeneratedGuide(guide: Guide): Promise<void> {
  if (!SLUG_RE.test(guide.slug)) throw new Error(`Bad slug "${guide.slug}"`);
  const r = getRedis();
  if (r) {
    await r.set(guideKey(guide.slug), guide);
    await r.zadd(RECENT_KEY, { score: Date.now(), member: guide.slug });
    return;
  }
  await fs.mkdir(GENERATED_DIR, { recursive: true });
  await fs.writeFile(path.join(GENERATED_DIR, `${guide.slug}.json`), JSON.stringify(guide, null, 2) + "\n");
}

/** Most recently generated first. */
export async function listGeneratedGuides(limit = 24): Promise<Guide[]> {
  const r = getRedis();
  let slugs: string[];
  if (r) {
    slugs = await r.zrange<string[]>(RECENT_KEY, 0, limit - 1, { rev: true });
  } else {
    let files: string[];
    try {
      files = (await fs.readdir(GENERATED_DIR)).filter((f) => f.endsWith(".json"));
    } catch {
      return [];
    }
    const withTimes = await Promise.all(
      files.map(async (f) => ({ slug: f.slice(0, -5), t: (await fs.stat(path.join(GENERATED_DIR, f))).mtimeMs })),
    );
    slugs = withTimes.sort((a, b) => b.t - a.t).slice(0, limit).map((x) => x.slug);
  }
  const guides = await Promise.all(slugs.map((s) => getGeneratedGuide(s)));
  return guides.filter((g): g is Guide => g !== null);
}

// ---------- Counters (rate limiting) ----------

const memoryCounters = new Map<string, { n: number; expires: number }>();

/** Increment a counter that expires `ttlSeconds` after it was first created; returns the new value. */
export async function incrementCounter(key: string, ttlSeconds: number): Promise<number> {
  const r = getRedis();
  if (r) {
    const n = await r.incr(key);
    if (n === 1) await r.expire(key, ttlSeconds);
    return n;
  }
  const now = Date.now();
  const cur = memoryCounters.get(key);
  if (!cur || cur.expires < now) {
    memoryCounters.set(key, { n: 1, expires: now + ttlSeconds * 1000 });
    return 1;
  }
  cur.n++;
  return cur.n;
}

export async function decrementCounter(key: string): Promise<void> {
  const r = getRedis();
  if (r) {
    await r.decr(key);
    return;
  }
  const cur = memoryCounters.get(key);
  if (cur) cur.n = Math.max(0, cur.n - 1);
}
