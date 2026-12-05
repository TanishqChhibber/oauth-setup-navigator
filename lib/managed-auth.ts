import directory from "../data/managed-auth.json";
import type { Guide, Source } from "./schema";

/**
 * "Do you need your own app?" answered from Composio's managed-auth directory
 * (data/managed-auth.json), not from the model's guess.
 */

export type ManagedAuthLookup =
  | { status: "listed"; matches: string[] }
  | { status: "not_listed"; matches: [] };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Our slugs → directory names where they differ.
const ALIASES: Record<string, string> = { google: "Google", gmail: "Gmail", "microsoft-teams": "Microsoft Teams" };

/** Exact name/toolkit match, plus the product family ("google" → Gmail, Google Drive, …; "zoho" → Zoho Books, …). */
export function lookupManagedAuth(...candidates: (string | undefined)[]): ManagedAuthLookup {
  const matches = new Set<string>();
  for (const raw of candidates) {
    if (!raw?.trim()) continue;
    const c = ALIASES[raw] ?? raw;
    const n = norm(c);
    if (!n) continue;
    for (const t of directory.toolkits) {
      const name = t.name.toLowerCase();
      if (norm(t.name) === n || norm(t.toolkit) === n) matches.add(t.name);
      else if (name.startsWith(`${c.toLowerCase().trim()} `)) matches.add(t.name); // word-prefix family match
    }
    if (n === "google") matches.add("Gmail");
  }
  // "Microsoft Outlook" is listed as "Outlook": retry without a vendor prefix.
  if (!matches.size) {
    const stripped = candidates
      .map((c) => c?.replace(/^(microsoft|google|zoho|atlassian|meta)[\s-]+/i, ""))
      .filter((c, i) => c && c !== candidates[i]);
    if (stripped.length) return lookupManagedAuth(...stripped);
  }
  return matches.size ? { status: "listed", matches: [...matches].sort() } : { status: "not_listed", matches: [] };
}

/**
 * Overwrite guide.needOwnApp from the directory, adding the two Composio doc pages as sources.
 * Returns a new guide; the input isn't modified.
 */
export function applyManagedAuth(guide: Guide, ...candidates: (string | undefined)[]): Guide {
  const g = structuredClone(guide);
  const lookup = lookupManagedAuth(g.slug, g.appName, ...candidates);

  const ensure = (s: { url: string; title: string; type: string }): string => {
    const existing = g.sources.find((x) => x.url === s.url);
    if (existing) return existing.id;
    const ids = new Set(g.sources.map((x) => x.id));
    let i = g.sources.length + 1;
    while (ids.has(`s${i}`)) i++;
    const src: Source = { id: `s${i}`, url: s.url, title: s.title, type: s.type as Source["type"], accessedAt: directory.accessedAt };
    g.sources.push(src);
    return src.id;
  };
  const dirId = ensure(directory.sources.directory);
  const tradeId = ensure(directory.sources.tradeoffs);

  if (g.oauthStatus && g.oauthStatus !== "found" && lookup.status !== "listed") {
    // No OAuth flow at all: "do you need your own OAuth app" doesn't apply.
    g.needOwnApp = {
      managedAuthLikely: "unknown",
      reasonsYouNeedYourOwn: [
        "No public OAuth flow was found for this app, so there may be no OAuth app to register at all (it likely uses API keys).",
      ],
      evidence: {
        status: "inferred",
        sourceIds: [dirId],
        note: `Composio's managed-auth directory only covers toolkits that support OAuth, and this app isn't in it (checked ${directory.accessedAt}).`,
      },
    };
    return g;
  }

  if (lookup.status === "listed") {
    const shown = lookup.matches.length > 4 ? `${lookup.matches.slice(0, 4).join(", ")} and ${lookup.matches.length - 4} more` : lookup.matches.join(", ");
    g.needOwnApp = {
      managedAuthLikely: "yes",
      reasonsYouNeedYourOwn: directory.reasonsYouNeedYourOwn,
      evidence: {
        status: "sourced",
        sourceIds: [dirId, tradeId],
        note: `Listed in Composio's managed OAuth directory (${shown}), checked ${directory.accessedAt}. ${directory.facts.production} If none of the reasons below apply, you can likely skip this guide.`,
      },
    };
  } else {
    g.needOwnApp = {
      managedAuthLikely: "no",
      reasonsYouNeedYourOwn: ["Composio doesn't list a managed OAuth app for this toolkit, so you'd register your own and add its client ID and secret.", ...directory.reasonsYouNeedYourOwn.slice(0, 2)],
      evidence: {
        status: "inferred",
        sourceIds: [dirId],
        note: `Not found by name in Composio's managed OAuth directory (checked ${directory.accessedAt}). ${directory.facts.notListedRule} A name mismatch is possible, so check the toolkit's page to confirm.`,
      },
    };
  }
  return g;
}
