import type { Metadata } from "next";
import Link from "next/link";
import { EVIDENCE_STYLES, EvidenceIcon } from "@/components/badges";
import { DIFFICULTY_RUBRIC, EVIDENCE_META } from "@/lib/guide-utils";
import type { Difficulty, EvidenceStatus } from "@/lib/schema";

export const metadata: Metadata = {
  title: "Methodology · OAuth Setup Navigator",
  description: "What the evidence labels mean, how the agent researches a guide, how difficulty is scored, and known limitations.",
};

const STAGES: { name: string; what: string }[] = [
  { name: "Normalize", what: "Turns the input into a slug (a website becomes its brand: notion.so → notion). A guide generated in the last 7 days is reused instead of researched again." },
  { name: "Research", what: "One Claude call with web search and web fetch (up to 6 searches, 5 pages). It looks for the developer portal, the OAuth app registration docs, redirect URI rules, scopes and which are sensitive, review and verification policy, business verification, partner or plan gating, rate limits, and reported review times (forums only as a last resort, labeled as such). Every finding is stored with its source URL and a short verbatim quote." },
  { name: "Probe", what: "A plain HTTP request to the app-registration page: records the status, where it redirects, and whether it hits a login wall. This is the honest, credential-free “attempt”. It never logs in, submits forms or creates accounts, and reports “inconclusive” rather than guessing." },
  { name: "Draft", what: "A second Claude call (no web access) turns the findings into the guide format under a strict output schema. It may only cite the sources research found; it can't use the label “tested” at all. Code then validates the guide and repairs or retries once." },
  { name: "Fact-check", what: "A third, smaller model checks each “sourced” claim against the quotes of the sources it cites. Unsupported claims are downgraded to Inferred or Unknown, with a note. Confidence is then computed in code from the share of claims backed by official sources." },
  { name: "Managed auth + save", what: "“Do you need your own app?” is answered from Composio's managed-auth directory, not by the model. The guide is saved and gets a shareable URL." },
];

export default function MethodologyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 pb-24 pt-12">
      <h1 className="text-3xl font-semibold tracking-tight">Methodology</h1>
      <p className="mt-3 text-muted">
        Wrong setup guidance can cost a developer weeks, so every claim in a guide carries a label saying how we know it.
        This page explains those labels, how guides are researched, and how difficulty is scored.
      </p>

      <section id="evidence" className="mt-12 scroll-mt-20">
        <h2 className="text-xl font-semibold tracking-tight">Evidence labels</h2>
        <ul className="mt-4 space-y-3">
          {(Object.keys(EVIDENCE_META) as EvidenceStatus[]).map((s) => (
            <li key={s} className="flex gap-3">
              <span className={`mt-0.5 inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium ${EVIDENCE_STYLES[s]}`}>
                <EvidenceIcon status={s} />
                {EVIDENCE_META[s].label}
              </span>
              <span className="text-sm">{EVIDENCE_META[s].description}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted">
          Only a person can mark something Tested, after doing the step. The agent&apos;s output is checked in code: if it
          ever claimed “tested”, it would be downgraded to Inferred. A “Sourced” label must cite a source listed in the
          guide. See <Link href="/verification" className="underline">Verification</Link> for what was tested by hand.
        </p>
      </section>

      <section id="effort-wait" className="mt-12 scroll-mt-20">
        <h2 className="text-xl font-semibold tracking-tight">Effort vs. waiting</h2>
        <p className="mt-3 text-sm">
          Each path shows two separate numbers. <strong>Your effort</strong> is hours of active work: filling in
          consoles, writing justifications, recording a demo. <strong>Waiting on provider</strong> is calendar time you
          can&apos;t speed up: review queues and verification. A one-hour setup with a six-week review is a very
          different plan from six hours of work with no review, so the two are never added together. Waits are given as
          ranges, and when no source states one, the guide says Unknown rather than inventing a number.
        </p>
      </section>

      <section id="difficulty" className="mt-12 scroll-mt-20">
        <h2 className="text-xl font-semibold tracking-tight">How difficulty is scored</h2>
        <p className="mt-3 text-sm text-muted">
          Difficulty is per path, because “testing only” and “public with sensitive scopes” are different journeys. The
          headline number is for the most common public path. The same rubric is given to the agent.
        </p>
        <ol className="mt-4 space-y-2">
          {(Object.keys(DIFFICULTY_RUBRIC) as unknown as Difficulty[]).map((n) => (
            <li key={n} className="flex gap-3 rounded-lg border border-border p-3 text-sm">
              <span className="w-6 shrink-0 font-mono font-semibold">{n}</span>
              <span>
                <span className="font-medium">{DIFFICULTY_RUBRIC[n].label}.</span> {DIFFICULTY_RUBRIC[n].description}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section id="agent" className="mt-12 scroll-mt-20">
        <h2 className="text-xl font-semibold tracking-tight">How the agent works</h2>
        <p className="mt-3 text-sm text-muted">
          Generation runs as explicit stages in code rather than one big prompt, so each step can be streamed to you,
          checked, and retried on its own. It takes 60–120 seconds.
        </p>
        <ol className="mt-4 space-y-3">
          {STAGES.map((s, i) => (
            <li key={s.name} className="flex gap-3 text-sm">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border font-mono text-xs">
                {i + 1}
              </span>
              <span>
                <span className="font-medium">{s.name}.</span> {s.what}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-muted">
          If drafting fails after research, you get a partial guide made of the sourced findings, marked low confidence,
          with difficulty shown as “not assessed” rather than guessed. If nothing about OAuth turns up, the result says so
          and shows the sources it did find.
        </p>
      </section>

      <section id="managed-auth" className="mt-12 scroll-mt-20">
        <h2 className="text-xl font-semibold tracking-tight">“Do you need your own app?”</h2>
        <p className="mt-3 text-sm">
          Many apps can be connected through Composio&apos;s managed OAuth app, which{" "}
          <a href="https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app" className="underline" target="_blank" rel="noreferrer">
            works in production
          </a>
          . You need your own app when you want your name on the consent screen, need scopes beyond the managed app&apos;s,
          hit shared rate limits, need faster polling triggers, or connect to a custom instance. Each guide checks the app
          against{" "}
          <a href="https://docs.composio.dev/toolkits/managed-auth" className="underline" target="_blank" rel="noreferrer">
            Composio&apos;s managed-auth directory
          </a>{" "}
          (snapshot from 2026-12-05) and answers this first, before any setup steps.
        </p>
      </section>

      <section id="limitations" className="mt-12 scroll-mt-20">
        <h2 className="text-xl font-semibold tracking-tight">Known limitations</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
          <li>The agent never logs in to provider consoles. Console steps come from documentation unless a person tested them.</li>
          <li>Review and verification times come mostly from official docs and, where those are silent, labeled anecdotes. Real turnaround varies.</li>
          <li>Provider docs change. Every guide shows when it was last checked and can be regenerated.</li>
          <li>The library has 4 seed guides; any other app is generated on demand and isn&apos;t hand-verified.</li>
          <li>
            The public demo limits live generation (3 per hour per visitor, 8 per day overall) because each run costs real
            API credit (about $0.25).
          </li>
        </ul>
      </section>
    </main>
  );
}
