import type { Metadata } from "next";
import Link from "next/link";
import { isTodo, verification as v, type VerdictType } from "@/lib/verification";

export const metadata: Metadata = {
  title: "Verification · OAuth Setup Navigator",
  description: "What was tested by hand, how the agent's guides compared with reality, and what couldn't be verified.",
};

const VERDICT: Record<VerdictType, { label: string; cls: string }> = {
  correct: { label: "Correct", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  partially: { label: "Partially", cls: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  wrong: { label: "Wrong", cls: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400" },
  missed: { label: "Missed", cls: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400" },
  pending: { label: "Pending", cls: "border-zinc-400/40 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400" },
};

function Pending({ children = "Pending: not tested yet" }: { children?: React.ReactNode }) {
  return <span className="italic text-muted">{children}</span>;
}

function H2({ id, children, sub }: { id: string; children: React.ReactNode; sub?: string }) {
  return (
    <div className="mt-14 scroll-mt-20" id={id}>
      <h2 className="text-xl font-semibold tracking-tight">{children}</h2>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </div>
  );
}

export default function VerificationPage() {
  const tested = v.handTests.filter((t) => !isTodo(t.observed));
  const judged = v.comparisons.filter((c) => c.verdict !== "pending");
  const counts = judged.reduce<Record<string, number>>((a, c) => ((a[c.verdict] = (a[c.verdict] ?? 0) + 1), a), {});
  const totalCost = v.agentRuns.reduce((a, r) => a + r.costUsd, 0);

  return (
    <main className="mx-auto w-full max-w-5xl px-6 pb-24 pt-12">
      <p className="text-sm text-muted">Last updated {v.lastUpdated}</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">Verification</h1>
      <p className="mt-3 max-w-3xl text-muted">
        The agent researches from sources; it can&apos;t log in to a provider console. So a sample of its guidance was
        checked by hand. This page shows what was tested, where the agent was right or wrong, what was corrected, and
        what couldn&apos;t be verified. The agent&apos;s untouched output is kept in{" "}
        <code className="font-mono text-xs">data/agent-baseline/</code> for this comparison.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Apps tested by hand" value={`${tested.length} of ${v.handTests.length}`} />
        <Stat label="Claims compared" value={`${judged.length} of ${v.comparisons.length}`} />
        <Stat
          label="Agent was right"
          value={judged.length ? `${counts.correct ?? 0} correct · ${counts.partially ?? 0} partial` : "—"}
        />
        <Stat label="Agent was wrong / missed" value={judged.length ? `${(counts.wrong ?? 0) + (counts.missed ?? 0)}` : "—"} />
      </div>

      <div className="mt-6 rounded-xl border border-border bg-card p-5 text-[15px]">
        {isTodo(v.summary) ? <Pending>Summary pending: hand testing in progress.</Pending> : v.summary}
      </div>

      <H2 id="hand-tests" sub="Setup attempts done by a person in the real consoles. Nothing irreversible (no review submissions).">
        What I tested by hand
      </H2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {v.handTests.map((t) => (
          <article key={t.slug} className="rounded-xl border border-border p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-semibold">
                <Link href={`/guides/${t.slug}`} className="hover:underline">
                  {t.app}
                </Link>
              </h3>
              <span className="font-mono text-xs text-muted">{isTodo(t.date) ? "not yet" : t.date}</span>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted">What I did</dt>
                <dd className="mt-0.5">{isTodo(t.whatIDid) ? <Pending /> : t.whatIDid}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted">What I observed</dt>
                <dd className="mt-0.5">{isTodo(t.observed) ? <Pending /> : t.observed}</dd>
              </div>
              {t.agentHelped && (
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted">Agent vs me</dt>
                  <dd className="mt-0.5">{isTodo(t.agentHelped) ? <Pending /> : t.agentHelped}</dd>
                </div>
              )}
            </dl>
            {t.screenshots.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {t.screenshots.map((src) => (
                  <a key={src} href={src} target="_blank" rel="noreferrer" className="font-mono text-xs underline">
                    {src.split("/").pop()}
                  </a>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>

      <H2 id="comparison" sub="Claims from the agent's raw output, checked against the real console or official pages.">
        Agent vs hand-verified
      </H2>
      <div className="mt-4 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-card text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">App</th>
              <th className="px-4 py-3 font-medium">Claim</th>
              <th className="px-4 py-3 font-medium">Agent said</th>
              <th className="px-4 py-3 font-medium">Reality</th>
              <th className="px-4 py-3 font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {v.comparisons.map((c, i) => (
              <tr key={i} className="align-top">
                <td className="whitespace-nowrap px-4 py-3 font-medium">{c.app}</td>
                <td className="px-4 py-3">{c.claim}</td>
                <td className="px-4 py-3 text-muted">{c.agentSaid}</td>
                <td className="px-4 py-3">
                  {isTodo(c.reality) ? (
                    <>
                      <Pending>Not checked yet</Pending>
                      {c.howToCheck && <p className="mt-1 text-xs text-muted">How: {c.howToCheck}</p>}
                    </>
                  ) : (
                    c.reality
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${VERDICT[c.verdict].cls}`}>
                    {VERDICT[c.verdict].label}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H2 id="corrections" sub="Changes made to the published guides after testing.">
        Corrections made
      </H2>
      {v.corrections.length ? (
        <ul className="mt-4 space-y-2 text-sm">
          {v.corrections.map((c, i) => (
            <li key={i} className="rounded-lg border border-border p-4">
              <Link href={`/guides/${c.slug}`} className="font-medium hover:underline">
                {c.app}
              </Link>
              : {c.what} <span className="text-muted">({c.why})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm">
          <Pending>None yet: corrections are recorded here as hand testing finds them.</Pending>
        </p>
      )}

      <H2 id="could-not-verify" sub="Stated openly so you know which numbers come only from sources.">
        What I couldn&apos;t verify
      </H2>
      <ul className="mt-4 space-y-2 text-sm">
        {v.couldNotVerify.map((c) => (
          <li key={c.item} className="rounded-lg border border-border p-4">
            <span className="font-medium">{c.item}</span>
            <p className="mt-1 text-muted">{c.why}</p>
          </li>
        ))}
      </ul>

      <H2 id="agent-runs" sub={`Real pipeline runs used to build the library. Total ≈ $${totalCost.toFixed(2)} of API credit.`}>
        Agent runs
      </H2>
      <div className="mt-4 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-card text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">App</th>
              <th className="px-4 py-3 font-medium">Time</th>
              <th className="px-4 py-3 font-medium">Cost</th>
              <th className="px-4 py-3 font-medium">Searches / pages read</th>
              <th className="px-4 py-3 font-medium">Fact-check</th>
              <th className="px-4 py-3 font-medium">Confidence</th>
              <th className="px-4 py-3 font-medium">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {v.agentRuns.map((r) => (
              <tr key={r.slug} className="align-top">
                <td className="whitespace-nowrap px-4 py-3 font-medium">
                  <Link href={`/guides/${r.slug}`} className="hover:underline">
                    {r.app}
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono tabular-nums">{r.seconds}s</td>
                <td className="px-4 py-3 font-mono tabular-nums">${r.costUsd.toFixed(2)}</td>
                <td className="px-4 py-3 font-mono tabular-nums">
                  {r.searches} / {r.pagesRead}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {r.claimsChecked} checked · {r.downgraded} downgraded
                </td>
                <td className="px-4 py-3">{r.confidence}</td>
                <td className="px-4 py-3 text-muted">{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
    </div>
  );
}
