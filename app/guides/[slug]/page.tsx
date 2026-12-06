import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSeedGuide, listSeedGuides } from "@/lib/guides";
import { getGeneratedGuide } from "@/lib/agent/store";
import type { Guide } from "@/lib/schema";
import { SOURCE_TYPE_LABEL } from "@/lib/guide-utils";
import { ConfidenceBadge, GuideStatusBadge } from "@/components/badges";
import { EvidenceBadge, SourcesProvider } from "@/components/evidence-badge";
import { GuideActions } from "@/components/guide-actions";
import { GuideInteractive, SectionHeading } from "@/components/guide-interactive";

export async function generateStaticParams() {
  const guides = await listSeedGuides();
  return guides.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const guide = await getSeedGuide(slug);
  // Generated guides are read at request time; keep their metadata static (from the slug).
  if (!guide) return { title: `${slug.charAt(0).toUpperCase() + slug.slice(1)} OAuth app setup · OAuth Setup Navigator` };
  return {
    title: `${guide.appName} OAuth app setup · OAuth Setup Navigator`,
    description: guide.summary.oneLiner,
  };
}

export default function GuidePage({ params }: PageProps<"/guides/[slug]">) {
  // params is URL data: read it inside Suspense so the shell is shared across links (instant navigation).
  return (
    <Suspense fallback={<GuideSkeleton />}>
      <GuideBySlug params={params} />
    </Suspense>
  );
}

async function GuideBySlug({ params }: { params: PageProps<"/guides/[slug]">["params"] }) {
  const { slug } = await params;
  const seed = await getSeedGuide(slug);
  if (seed) return <GuideView guide={seed} />;

  // Not a seed guide: an agent-generated one, read fresh on every request (it can be regenerated).
  await connection();
  const guide = await getGeneratedGuide(slug);
  if (!guide) notFound();
  return <GuideView guide={guide} />;
}

function GuideSkeleton() {
  return (
    <main className="mx-auto w-full max-w-4xl animate-pulse px-6 pb-24 pt-10" aria-busy="true">
      <div className="h-3 w-24 rounded bg-card" />
      <div className="mt-4 h-8 w-64 rounded bg-card" />
      <div className="mt-8 h-36 rounded-xl border border-border bg-card" />
      <div className="mt-6 h-24 rounded-xl border border-border bg-card" />
    </main>
  );
}

function GuideView({ guide }: { guide: Guide }) {
  return (
    <SourcesProvider sources={guide.sources}>
      <main className="mx-auto w-full max-w-4xl px-6 pb-24 pt-10">
        <Header guide={guide} />
        <GuideInteractive guide={guide} afterSummary={<NeedOwnApp guide={guide} />} />
        <Scopes guide={guide} />
        <Blockers guide={guide} />
        <WhoDoesWhat guide={guide} />
        <Unknowns guide={guide} />
        <Sources guide={guide} />
        <section className="mt-12 border-t border-border pt-6">
          <GuideActions guide={guide} size="md" />
        </section>
      </main>
    </SourcesProvider>
  );
}

function Header({ guide }: { guide: Guide }) {
  return (
    <header>
      <nav className="text-xs text-muted">
        <Link href="/#library" className="hover:text-foreground">
          Library
        </Link>{" "}
        / <span className="font-mono">{guide.slug}</span>
      </nav>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{guide.appName}</h1>
        <GuideStatusBadge guide={guide} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <a href={guide.website} target="_blank" rel="noreferrer" className="font-mono text-xs hover:text-foreground">
          {guide.website.replace(/^https?:\/\//, "")} ↗
        </a>
        {guide.developerPortalUrl && (
          <a href={guide.developerPortalUrl} target="_blank" rel="noreferrer" className="text-xs hover:text-foreground">
            Developer portal ↗
          </a>
        )}
        <span className="font-mono text-xs">Last checked {guide.lastChecked}</span>
        <ConfidenceBadge value={guide.summary.confidence} />
      </div>
      {guide.oauthStatus && guide.oauthStatus !== "found" && (
        <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <span className="font-semibold">
            {guide.oauthStatus === "not_found" ? "No public OAuth flow found:" : "OAuth availability unclear:"}
          </span>{" "}
          we couldn&apos;t find documentation for a public OAuth flow for {guide.appName}. It may use API keys only. The
          guide shows what we did find.
        </p>
      )}
      {guide.summary.confidence === "low" && (
        <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <span className="font-semibold">Low confidence:</span> limited sources found. Check the evidence labels and the
          “We couldn&apos;t verify” list before relying on this guide.
        </p>
      )}
      <div className="mt-4">
        <GuideActions guide={guide} />
      </div>
    </header>
  );
}

function NeedOwnApp({ guide }: { guide: Guide }) {
  const n = guide.needOwnApp;
  const status = {
    yes: { text: "Managed auth likely covers this app", tone: "border-emerald-500/30 bg-emerald-500/5" },
    no: { text: "No managed auth found: you'll need your own app", tone: "border-rose-500/30 bg-rose-500/5" },
    unknown: { text: "Managed auth availability unknown", tone: "border-border bg-card" },
  }[n.managedAuthLikely];
  return (
    <section aria-labelledby="own-app-heading" className={`mt-6 rounded-xl border p-5 ${status.tone}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="own-app-heading" className="font-semibold">
          Do you need your own OAuth app?
        </h2>
        <EvidenceBadge evidence={n.evidence} />
      </div>
      <p className="mt-1 text-sm">
        <span className="font-medium">{status.text}.</span>{" "}
        <span className="text-muted">
          Managed auth (e.g. Composio&apos;s own OAuth app) works in production. If it covers your case, you may not need
          any of the steps below.
        </span>
      </p>
      {n.reasonsYouNeedYourOwn.length > 0 && (
        <>
          <p className="mt-3 text-sm font-medium">You need your own app if:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">
            {n.reasonsYouNeedYourOwn.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const SENSITIVITY_STYLE = {
  basic: "text-emerald-700 dark:text-emerald-400",
  sensitive: "text-amber-700 dark:text-amber-400",
  restricted: "text-rose-700 dark:text-rose-400",
  unknown: "text-muted",
} as const;

function Scopes({ guide }: { guide: Guide }) {
  if (!guide.scopesNotes.length) return null;
  return (
    <section aria-labelledby="scopes-heading" className="mt-10">
      <SectionHeading id="scopes-heading" title="Scopes" subtitle="Sensitive and restricted scopes usually trigger review." />
      <div className="mt-4 overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-card text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">Scope</th>
              <th className="px-4 py-2.5 font-medium">Sensitivity</th>
              <th className="px-4 py-2.5 font-medium">Note</th>
              <th className="px-4 py-2.5 font-medium">Evidence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {guide.scopesNotes.map((s) => (
              <tr key={s.scope} className="align-top">
                <td className="px-4 py-3 font-mono text-xs">{s.scope}</td>
                <td className={`px-4 py-3 text-xs font-medium capitalize ${SENSITIVITY_STYLE[s.sensitivity]}`}>{s.sensitivity}</td>
                <td className="px-4 py-3 text-muted">{s.note}</td>
                <td className="px-4 py-3">
                  <EvidenceBadge evidence={s.evidence} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Blockers({ guide }: { guide: Guide }) {
  if (!guide.blockers.length) return null;
  return (
    <section aria-labelledby="blockers-heading" className="mt-10">
      <SectionHeading id="blockers-heading" title="Common blockers & how to handle them" />
      <ul className="mt-4 space-y-2">
        {guide.blockers.map((b) => (
          <li key={b.issue} className="rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">⚠ {b.issue}</span>
              <EvidenceBadge evidence={b.evidence} />
            </div>
            <p className="mt-1 text-sm text-muted">{b.howToHandle}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WhoDoesWhat({ guide }: { guide: Guide }) {
  return (
    <section aria-labelledby="who-heading" className="mt-10">
      <SectionHeading id="who-heading" title="Who does what" />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-violet-500/30 bg-violet-500/5 p-4">
          <h3 className="text-sm font-semibold">🤖 Agent can do</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            {guide.agentCanDo.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <h3 className="text-sm font-semibold">👤 You must do</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            {guide.youMustDo.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Unknowns({ guide }: { guide: Guide }) {
  return (
    <section aria-labelledby="unknowns-heading" className="mt-10">
      <SectionHeading id="unknowns-heading" title="We couldn't verify" subtitle="Open questions, shown on purpose. Unknown is an honest answer." />
      {guide.unknowns.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Nothing flagged as unverified.</p>
      ) : (
        <ul className="mt-4 space-y-1.5 rounded-lg border border-dashed border-zinc-400/60 p-4 text-sm">
          {guide.unknowns.map((u) => (
            <li key={u} className="flex gap-2">
              <span className="text-muted">?</span>
              <span>{u}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Sources({ guide }: { guide: Guide }) {
  return (
    <section aria-labelledby="sources-heading" className="mt-10">
      <SectionHeading id="sources-heading" title="Sources" />
      <ol className="mt-4 space-y-2 text-sm">
        {guide.sources.map((s, i) => (
          <li key={s.id} id={`source-${s.id}`} className="flex gap-3">
            <span className="w-6 shrink-0 text-right font-mono text-xs text-muted">[{i + 1}]</span>
            <div className="min-w-0">
              <a href={s.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline dark:text-blue-400">
                {s.title}
              </a>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="rounded border border-border px-1.5 py-px">{SOURCE_TYPE_LABEL[s.type]}</span>
                <span className="truncate font-mono">{s.url.replace(/^https?:\/\//, "")}</span>
                <span>· accessed {s.accessedAt}</span>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
