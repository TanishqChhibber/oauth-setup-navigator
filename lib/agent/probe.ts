import type { ProbeResult } from "./types";

/**
 * Stage 3: the honest, credential-free "attempt".
 * Requests the app-creation (or developer portal) URL with plain fetch and records the HTTP
 * status, final URL after redirects, and whether it lands on a login page.
 * It never logs in, submits forms, or creates accounts.
 */
const LOGIN_URL = /(log-?in|sign-?in|signin|sign_in|auth(orize)?|sso|oauth|accounts\.|session|idp)/i;
const LOGIN_HTML = /(type=["']?password|name=["']?password)/i;
// Visible copy that says a login is needed ("You'll need to sign in to your Slack account to create an application").
const LOGIN_TEXT = /((need|have|must|please)\s+(to\s+)?(sign|log)\s?in|(sign|log)\s?in\s+(to|with)\s+(your|an?|continue)|(sign|log)\s?in\s+required)/i;

export async function probe(url: string, appName: string, signal?: AbortSignal): Promise<ProbeResult> {
  const fail = (error: string): ProbeResult => ({
    url,
    ok: false,
    redirected: false,
    requiresLogin: false,
    inconclusive: true,
    error,
    summary: `Couldn't reach ${url} (${error}).`,
  });

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return fail("invalid URL");
  }
  if (!/^https?:$/.test(target.protocol) || isPrivateHost(target.hostname)) return fail("URL not allowed");

  const timeout = AbortSignal.timeout(10_000);
  try {
    const res = await fetch(target, {
      redirect: "follow",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; OAuthSetupNavigator/0.1; credential-free probe)",
        accept: "text/html,application/xhtml+xml",
      },
    });
    const finalUrl = res.url || url;
    const html = (await res.text().catch(() => "")).slice(0, 200_000);
    const redirected = res.redirected || stripHash(finalUrl) !== stripHash(url);
    const finalPath = safeUrl(finalUrl);
    const urlLooksLikeLogin = finalPath ? LOGIN_URL.test(finalPath.hostname + finalPath.pathname) : false;
    const text = visibleText(html);
    const requiresLogin =
      res.status === 401 ||
      res.status === 403 ||
      (redirected && urlLooksLikeLogin) ||
      (LOGIN_HTML.test(html) && urlLooksLikeLogin) ||
      LOGIN_TEXT.test(text);
    // Not seeing a login wall over plain HTTP doesn't prove there isn't one (many consoles render
    // it client-side), so anything short of a positive detection is reported as inconclusive.
    const inconclusive = !requiresLogin;

    let summary: string;
    if (requiresLogin) {
      summary = `App creation requires signing in to a ${appName} developer account (${url} → ${redirected ? `redirects to ${finalUrl}` : `HTTP ${res.status}`}).`;
    } else if (res.ok) {
      summary = `${url} returned HTTP ${res.status}${redirected ? ` (ends at ${finalUrl})` : ""} without redirecting to a login page; a credential-free request can't confirm whether creating an app needs a login${text.length < 400 ? " (the page renders client-side)" : ""}.`;
    } else {
      summary = `Requesting ${url} returned HTTP ${res.status}${redirected ? ` after redirecting to ${finalUrl}` : ""}.`;
    }
    return { url, ok: true, status: res.status, finalUrl, redirected, requiresLogin, inconclusive, summary };
  } catch (e) {
    if (signal?.aborted) throw e;
    return fail(e instanceof Error ? e.name === "TimeoutError" ? "timed out" : e.message : "request failed");
  }
}

function visibleText(html: string) {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHash(u: string) {
  return u.replace(/#.*$/, "").replace(/\/$/, "");
}

function safeUrl(u: string) {
  try {
    return new URL(u);
  } catch {
    return null;
  }
}

/** Block obvious internal targets: the URL comes from model output, so don't let it point inward. */
function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return h.includes(":"); // any raw IPv6 literal
}
