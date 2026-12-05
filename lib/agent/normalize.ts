import { hostFromInput, queryToSlug } from "../slug";
import type { Guide } from "../schema";
import { getGeneratedGuideWithOrigin } from "./store";

export const CACHE_DAYS = 7;

export type Normalized = {
  query: string; // trimmed input, passed to research
  slug: string;
  host: string | null; // set if the input was a URL/domain
  cached: Guide | null; // a generated guide < 7 days old, unless force
};

/** Stage 1: slugify (URL → domain brand), and return a fresh cached guide if there is one. */
export async function normalize(
  rawQuery: string,
  opts: { force?: boolean; slug?: string } = {},
): Promise<Normalized> {
  const query = rawQuery.trim().slice(0, 200);
  if (!query) throw new Error("Enter an app name or website.");
  const slug = opts.slug ?? queryToSlug(query);
  if (!slug) throw new Error("Enter an app name or website.");
  const host = hostFromInput(query);

  let cached: Guide | null = null;
  if (!opts.force) {
    const existing = await getGeneratedGuideWithOrigin(slug);
    // Committed examples are always served (they're part of the library); stored ones for 7 days.
    if (existing && (existing.origin === "example" || ageInDays(existing.guide.lastChecked) < CACHE_DAYS)) {
      cached = existing.guide;
    }
  }
  return { query: host ? `${query} (website: ${host})` : query, slug, host, cached };
}

function ageInDays(isoDate: string): number {
  const t = Date.parse(isoDate);
  return Number.isNaN(t) ? Infinity : (Date.now() - t) / 86_400_000;
}
