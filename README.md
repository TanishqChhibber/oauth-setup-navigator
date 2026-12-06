# OAuth Setup Navigator

Look up any app and find out how hard it is to get your own OAuth app for it set up and approved: your active effort, the time you'll wait on the provider, what's required, what blocks people, and which steps an agent can do for you. Apps outside the library are researched live by an agent, which streams its progress and produces a shareable guide in about 80 seconds.

**Live demo:** https://oauth-setup-navigator.vercel.app

![Home page](docs/home.png)

On the live demo, try a library guide (`/guides/google`, `/guides/slack`, `/guides/github`, `/guides/linkedin`), an agent-generated one (`/guides/zoom`, `/guides/hubspot`, `/guides/calendly`), or type an unfamiliar app on the home page and watch it being researched.

---

## The problem as I understood it

A developer building an AI agent wants their users to connect Gmail, Slack, GitHub and so on. Three layers are easy to blur, and the product keeps them separate:

1. **The provider OAuth app**: one per developer per provider (client ID + secret, redirect URIs, scopes, review status).
2. **The developer's integration**: their code that uses it.
3. **User connections**: each end user consents and gets a token.

This tool is about layer 1, and the first thing I learned reframed it. Composio's [managed OAuth directory](https://docs.composio.dev/toolkits/managed-auth) covers 139 toolkits, including every app in my library, and Composio says a managed app [works in production](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app). So for many developers the honest first answer is **"you may not need your own app yet."** You need one when you want your own name on the consent screen, need scopes beyond the managed app's, hit shared rate limits, need faster polling triggers, or connect to a custom instance. Or when the toolkit has no managed app at all.

When you do need one, the pain is that every provider's process is different and undocumented in one place. The two questions developers can't answer today are **go / no-go** ("is this an hour of clicking or a security assessment?") and **when** ("when can I launch?"). The second hides a trap: **effort and waiting are different things.** Google's setup is a few hours of work, then weeks of waiting on verification. GitHub is minutes of work and no wait. Adding them up into one "time" number hides exactly what you need for planning.

## Key product decisions

- **"Do you need your own app?" comes first,** before any steps. It's answered from Composio's directory in code, not by the model, and lists the five documented reasons you'd need your own.
- **Two numbers, never merged:** *your effort* (active hours) and *waiting on provider* (a range, or "Unknown" when no source gives one).
- **Difficulty depends on the path.** "Testing only", "public with basic scopes" and "public with sensitive scopes" are different journeys, so each path has its own 1–5 score ([rubric](app/methodology/page.tsx)), effort, wait, steps and requirements.
- **Who does each step:** 🤖 agent (research, generating values, drafting scope justifications or a privacy policy, checking config) vs 👤 you (console logins, legal/business verification, payment, submitting for review, recording a demo).
- **Evidence on every claim:** Tested / Sourced / Inferred / Unknown, with source links and a "last checked" date. Wrong guidance about a review process can cost weeks, so the product has to say how it knows. "Unknown" is a visible, valid answer; the agent is never allowed to invent a review time.
- **Usable without me:** shareable URLs, *Copy as Markdown* for Slack/Notion/GitHub issues, a per-path checklist that saves progress, and a regenerate button for stale guides.

## How the agent works

Generation is a pipeline of explicit stages in code ([`lib/agent/`](lib/agent/)) rather than one big prompt, so each stage streams real progress to the UI (Server-Sent Events) and can be checked and retried on its own:

1. **Normalize**: input → slug (`notion.so` → `notion`); reuse a guide generated in the last 7 days.
2. **Research**: one Claude call with server-side **web search + web fetch** (≤6 searches, ≤5 pages). Finds the portal, registration docs, redirect URI rules, scope sensitivity, review/verification policy, business verification, partner or plan gating, rate limits and reported review times (forums only as a last resort, labeled). Every fact is stored with its URL and a verbatim quote of 25 words or fewer.
3. **Probe**: a plain, credential-free HTTP request to the app-registration page: status, redirects, login wall. This is the honest "attempt": it **never logs in, submits forms or creates accounts**, and reports "inconclusive" rather than guessing (e.g. LinkedIn's portal returns 200 with no redirect).
4. **Draft**: a Claude call with no web access turns findings into the guide under a strict structured-output schema. It can only cite source ids research found, and `"tested"` isn't even a valid value. Zod validates the output; on failure it retries once with the errors fed back.
5. **Fact-check**: a smaller model (Haiku) checks every "sourced" claim against the quotes of the sources it cites and downgrades unsupported ones. **Confidence is computed in code** from the share of claims backed by official sources.
6. **Managed auth + save**: the "do you need your own app?" answer comes from the Composio directory; the guide is saved (Upstash Redis, or local files).

Rules are enforced in code, not just prompts ([`lib/schema.ts`](lib/schema.ts)): "sourced" must cite a real source, agent output can never be "tested" (it's downgraded to "inferred"), and every path needs a step and every guide a source. If drafting fails after research, you get a **partial guide** of sourced findings with difficulty shown as "not assessed" instead of a blank error. Garbage input or an app with no OAuth gives an explicit answer.

Models: `claude-sonnet-5-5` for research and drafting, `claude-haiku-5-5` for fact-checking.

## What I verified

See the **`/verification`** page in the app ([source](app/verification/page.tsx), data in [`data/verification.json`](data/verification.json)). It holds:

- **Documentation checks** of a sample of the agent's claims for GitHub, Slack, Google and LinkedIn (console tests are listed as next steps). The agent's untouched output is kept in [`data/agent-baseline/`](data/agent-baseline/), and the library guides in [`data/guides/`](data/guides/) are the corrected versions.
- **An agent-vs-reality table** of specific claims (e.g. Google testing-mode limits, `gmail.send` sensitivity, LinkedIn's Company Page requirement) with verdicts.
- **What couldn't be verified** and why (e.g. real Google verification turnaround needs a real submission and weeks).
- **Every real agent run**: time, cost, claims checked and downgraded.

**Status of verification.** The agent cannot log in to provider consoles, and I haven't run these setups end to end yet. Instead I compared specific claims from the agent's untouched output with the providers' official documentation (checked 6 Dec 2026). **Matches:** Google's 100-test-user cap and 7-day authorization expiry; Slack Marketplace review durations and the 10-active-workspace requirement. **Corrected:** `gmail.send` is listed by Google as a Sensitive scope (the agent had marked it unknown); GitHub OAuth apps accept up to 10 callback URLs (the agent said a single one). **Not verified:** the real Google verification turnaround, Slack Marketplace review itself, LinkedIn's auto-approval of self-serve products, and console navigation. Console testing of the four library apps is the next step. Details are on `/verification`.

Agent runs on unfamiliar apps and edge cases:

| Input | Result | Time | Cost |
|---|---|---|---|
| Zoom | Difficulty 4: instant for your own account, two-phase review for external users | 85s | $0.28 |
| HubSpot | Difficulty 3: caught that legacy public apps can no longer be created | 77s | $0.22 |
| Calendly | Difficulty 2: self-serve Sandbox and Production apps, high confidence | 71s | $0.57* |
| OpenWeatherMap | "No public OAuth flow found: uses API keys", plus the API-key path | 61s | $0.17 |
| `asdfgh` | "Couldn't identify an app", no guide created | 3s | $0.02 |

\*Before prompt caching. Turning on caching for the research call (the server-side search loop then re-reads earlier results at ~10% of the price) halved the cost of a guide, from ~$0.55 to ~$0.25.

## Limitations

- **No logged-in console automation, by design.** The agent doesn't hold anyone's credentials. Console steps come from documentation unless a person tested them, and the labels say which.
- **Review times come mostly from sources and anecdotes.** Real turnaround varies, and many providers publish nothing; the guide says "Unknown" then.
- **The library is small:** 4 seed guides plus a few agent-generated examples. Everything else is generated on demand and isn't hand-verified.
- **Guides go stale** as providers change their docs, hence `lastChecked` and *Regenerate*. The Composio directory is a snapshot from 2026-12-05.
- **The probe is shallow:** an HTTP request can't see client-rendered login walls, so it often says "inconclusive".
- **The demo is budget-limited:** live generation costs ~$0.25 per guide, so it's capped at 3 per hour per visitor and 8 per day overall.

## What I'd do next

- **Scale to 100+ guides** with scheduled re-checks that diff the provider docs a guide cites and flag guides whose sources changed.
- **Community-reported review times:** "I submitted on X, approved on Y" as a separate, labeled evidence type, turning anecdotes into distributions.
- **A browser agent that drives the console with the user's own session** (with their approval at each step), so 👤 steps like "create the OAuth client" become 🤖, and the guide learns from real attempts.
- **Deep-link into Composio:** once the app is approved, open the Composio auth-config page with the redirect URI and toolkit pre-filled, and paste the client ID and secret straight in.

---

## Setup

```bash
git clone <this repo> && cd oauth-setup-navigator
npm install
cp .env.example .env.local      # add ANTHROPIC_API_KEY (console.anthropic.com → API Keys)
npm run dev                     # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run agent -- zoom` | Run the pipeline on one app from the terminal (`--force` skips the 7-day cache) |
| `npm run seed -- github slack google linkedin` | Regenerate seed guides into `data/guides/` (+ raw copies in `data/agent-baseline/`). Won't overwrite a hand-verified guide without `--overwrite`. |
| `npm run validate` | Validate every guide JSON against the schema and self-test the evidence rules |

**Environment variables** (see [`.env.example`](.env.example)):

| Variable | Required | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | Server-side only |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | on Vercel | Upstash Redis, added automatically by Vercel's Upstash integration. Without them, generated guides go to local files (on Vercel: `/tmp`, per instance). |
| `GEN_LIMIT_PER_IP_HOUR`, `GEN_LIMIT_PER_DAY` | no | Budget guard, defaults 3 and 8 |
| `ANTHROPIC_MODEL`, `ANTHROPIC_FACTCHECK_MODEL`, `PIPELINE_TIMEOUT_MS` | no | Defaults `claude-sonnet-5-5`, `claude-haiku-5-5`, 150000 |

### Deploy to Vercel

1. Push the repo to GitHub and import it in Vercel (framework: Next.js, no build settings to change).
2. Project → **Settings → Environment Variables**: add `ANTHROPIC_API_KEY`.
3. Project → **Storage → Create / Connect → Upstash (Redis)**, free plan. This adds the `KV_*` variables.
4. Redeploy. `/api/generate` sets `maxDuration = 300`, and a generation takes ~60–120s.

No secrets are committed: `.env*` is gitignored except `.env.example`.

### Project map

```
app/                 pages: / (search + library), /guides/[slug], /generate, /verification, /methodology
app/api/generate/    SSE route that runs the agent
lib/schema.ts        Zod guide schema + enforced evidence rules
lib/agent/           pipeline stages, prompts (prompts.ts), storage
lib/managed-auth.ts  Composio managed-auth lookup
data/guides/         seed guides (hand-verified)        data/agent-baseline/  raw agent output for comparison
data/examples/       committed agent-generated examples data/verification.json  verification page data
```
