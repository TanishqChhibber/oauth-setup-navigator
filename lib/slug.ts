/**
 * Turn free-text input ("Zoom", "notion.so", "https://www.hubspot.com/x") into a guide slug.
 * Shared by the search box and the agent's normalize stage.
 */

// Different names for one provider OAuth app.
const ALIASES: Record<string, string> = {
  gmail: "google",
  googlemail: "google",
  "google-workspace": "google",
  "google-calendar": "google",
  "google-drive": "google",
  "google-sheets": "google",
  gcal: "google",
  gsuite: "google",
  "linked-in": "linkedin",
  "git-hub": "github",
};

// Multi-part public suffixes where the brand is the label before them.
const TWO_PART_TLDS = new Set(["co.uk", "com.au", "co.jp", "co.in", "com.br", "co.nz", "com.sg"]);
const IGNORED_SUBDOMAINS = new Set(["www", "app", "api", "developer", "developers", "dev", "docs", "auth", "login", "my"]);

export function looksLikeUrl(input: string): boolean {
  const s = input.trim();
  return /^https?:\/\//i.test(s) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s);
}

export function hostFromInput(input: string): string | null {
  if (!looksLikeUrl(input)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
    return url.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function brandFromHost(host: string): string {
  const parts = host.split(".").filter((p) => !IGNORED_SUBDOMAINS.has(p));
  if (parts.length < 2) return parts[0] ?? host;
  const lastTwo = parts.slice(-2).join(".");
  if (TWO_PART_TLDS.has(lastTwo) && parts.length >= 3) return parts[parts.length - 3];
  return parts[parts.length - 2];
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

export function queryToSlug(input: string): string {
  const host = hostFromInput(input);
  const base = slugify(host ? brandFromHost(host) : input);
  return ALIASES[base] ?? base;
}
