"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useReducer, useRef, useState } from "react";
import type { GuideOutcome, PipelineEvent } from "@/lib/agent/types";

// ---------- Timeline model ----------

const STAGES = [
  { id: "identify", label: "Identifying app & developer portal" },
  { id: "search", label: "Searching docs" },
  { id: "read", label: "Reading sources" },
  { id: "probe", label: "Probing app-registration page" },
  { id: "draft", label: "Drafting guide" },
  { id: "factcheck", label: "Fact-checking claims against sources" },
  { id: "done", label: "Done" },
] as const;
type StageId = (typeof STAGES)[number]["id"];
type StageStatus = "pending" | "running" | "done" | "error";
type StageState = { status: StageStatus; message?: string; items: { text: string; failed?: boolean }[] };

type Final =
  | { kind: "done"; slug: string; outcome: GuideOutcome }
  | { kind: "cached"; slug: string; message: string }
  | { kind: "not_found"; message: string; sources: { url: string; title: string }[] }
  | { kind: "limited"; message: string }
  | { kind: "error"; message: string };

type State = { stages: Record<StageId, StageState>; final: Final | null };

const initial = (): State => ({
  stages: Object.fromEntries(STAGES.map((s) => [s.id, { status: "pending", items: [] }])) as unknown as Record<StageId, StageState>,
  final: null,
});

type Action = { type: "event"; e: PipelineEvent } | { type: "fail"; message: string } | { type: "reset" };

function reducer(state: State, action: Action): State {
  if (action.type === "reset") return initial();
  const stages = structuredClone(state.stages);
  const failRunning = () => {
    for (const s of Object.values(stages)) if (s.status === "running") s.status = "error";
  };
  if (action.type === "fail") {
    failRunning();
    return { stages, final: { kind: "error", message: action.message } };
  }

  const e = action.e;
  switch (e.stage) {
    case "done":
      for (const s of Object.values(stages)) if (s.status !== "error") s.status = "done";
      stages.done.message = e.outcome === "low_confidence" ? "Guide ready (low confidence)" : "Guide ready";
      return { stages, final: { kind: "done", slug: e.slug, outcome: e.outcome } };
    case "cached":
      for (const s of Object.values(stages)) s.status = "done";
      stages.done.message = e.message;
      return { stages, final: { kind: "cached", slug: e.slug, message: e.message } };
    case "not_found":
      for (const s of Object.values(stages)) if (s.status === "running") s.status = "done";
      return { stages, final: { kind: "not_found", message: e.message, sources: e.sources } };
    case "error":
      failRunning();
      return { stages, final: { kind: "error", message: e.message } };
    case "limited":
      failRunning();
      return { stages, final: { kind: "limited", message: e.message } };
  }

  const id: StageId = e.stage === "save" ? "done" : e.stage;
  const s = stages[id];
  if (e.status === "progress") {
    if (s.status === "pending") s.status = "running";
    if (id === "search" || id === "read") {
      const failed = e.message.startsWith("Couldn't read");
      const url = (e.data as { url?: string } | undefined)?.url;
      s.items.push({ text: failed && url ? url : e.message, failed });
    } else {
      s.items.push({ text: e.message });
    }
  } else {
    // A stage starting means everything before it has finished.
    if (e.status === "running" && id !== "read") {
      const idx = STAGES.findIndex((x) => x.id === id);
      STAGES.slice(0, idx).forEach((x) => {
        if (stages[x.id].status === "running") stages[x.id].status = "done";
      });
    }
    s.status = e.status === "running" ? "running" : "done";
    s.message = e.message;
  }
  return { stages, final: state.final };
}

// ---------- SSE over fetch (EventSource can't POST) ----------

async function streamGenerate(query: string, force: boolean, onEvent: (e: PipelineEvent) => void, signal: AbortSignal) {
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, force }),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error ?? `Request failed (HTTP ${res.status})`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let terminal = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const data = chunk
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue; // ping comment
      const e = JSON.parse(data) as PipelineEvent;
      if (["done", "cached", "not_found", "error", "limited"].includes(e.stage)) terminal = true;
      onEvent(e);
    }
  }
  if (!terminal) throw new Error("The connection closed before the guide was finished. Try again.");
}

// ---------- Component ----------

export function GenerateClient() {
  const params = useSearchParams();
  const router = useRouter();
  const query = (params.get("q") ?? "").trim();
  const force = params.get("force") === "1";

  const [state, dispatch] = useReducer(reducer, undefined, initial);
  const [run, setRun] = useState(0); // bump to retry
  const [retryForce, setRetryForce] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(0);

  useEffect(() => {
    if (!query) return;
    const ac = new AbortController();
    dispatch({ type: "reset" });
    startRef.current = Date.now();
    const tick = setInterval(() => setElapsed(Date.now() - startRef.current), 250);
    streamGenerate(query, force || retryForce, (e) => dispatch({ type: "event", e }), ac.signal)
      .catch((err: unknown) => {
        if (ac.signal.aborted) return;
        dispatch({ type: "fail", message: err instanceof Error ? err.message : "Something went wrong." });
      })
      .finally(() => clearInterval(tick));
    return () => {
      ac.abort();
      clearInterval(tick);
    };
  }, [query, force, run, retryForce]);

  // Redirect to the finished guide.
  const final = state.final;
  useEffect(() => {
    if (!final) return;
    if (final.kind === "cached") {
      router.replace(`/guides/${final.slug}`);
    } else if (final.kind === "done") {
      const t = setTimeout(() => router.push(`/guides/${final.slug}`), final.outcome === "ok" ? 1500 : 3500);
      return () => clearTimeout(t);
    }
  }, [final, router]);

  if (!query) {
    return (
      <div className="rounded-xl border border-border p-6">
        <p>Enter an app name or website on the home page to generate a guide.</p>
        <Link href="/" className="mt-4 inline-block text-sm underline">
          Go to search
        </Link>
      </div>
    );
  }

  const running = !final;
  const retry = (withForce = false) => {
    setRetryForce(withForce);
    setRun((n) => n + 1);
  };

  return (
    <div>
      <p className="text-sm text-muted">{force ? "Regenerating" : "Generating"} a guide for</p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="font-mono text-3xl font-semibold tracking-tight">{query}</h1>
        <span className="font-mono text-sm tabular-nums text-muted" aria-label="Elapsed time">
          {(elapsed / 1000).toFixed(1)}s
        </span>
      </div>
      <p className="mt-2 text-sm text-muted">
        An agent is searching official docs, reading them, probing the app-registration page without logging in, then
        drafting and fact-checking the guide. This usually takes 60–120 seconds.
      </p>

      <ol className="mt-8 space-y-1" aria-live="polite">
        {STAGES.map((stage, i) => (
          <StageRow key={stage.id} n={i + 1} label={stage.label} s={state.stages[stage.id]} />
        ))}
      </ol>

      {final?.kind === "done" && (
        <div
          className={`mt-8 rounded-xl border p-5 ${
            final.outcome === "ok" ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/10"
          }`}
        >
          {final.outcome === "low_confidence" && (
            <p className="mb-3 text-sm font-semibold text-amber-800 dark:text-amber-300">
              Low confidence: limited sources found. The guide shows what we could verify and lists what we couldn&apos;t.
            </p>
          )}
          {final.outcome === "no_oauth" && (
            <p className="mb-3 text-sm font-semibold text-amber-800 dark:text-amber-300">
              We couldn&apos;t find a public OAuth flow for {query}. It may use API keys only. The guide shows what we found.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/guides/${final.slug}`}
              className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
            >
              View guide →
            </Link>
            <span className="text-sm text-muted">Opening automatically…</span>
          </div>
        </div>
      )}

      {final?.kind === "cached" && (
        <p className="mt-8 text-sm text-muted">
          {final.message}. Opening it…{" "}
          <Link href={`/guides/${final.slug}`} className="underline">
            View guide
          </Link>
        </p>
      )}

      {final?.kind === "not_found" && (
        <div className="mt-8 rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">No OAuth guide for this one</h2>
          <p className="mt-2 text-sm">{final.message}</p>
          {final.sources.length > 0 && (
            <>
              <p className="mt-4 text-xs font-medium uppercase tracking-wide text-muted">Sources we found</p>
              <ul className="mt-2 space-y-1 text-sm">
                {final.sources.map((s) => (
                  <li key={s.url} className="truncate">
                    <a href={s.url} target="_blank" rel="noreferrer" className="hover:underline">
                      {s.title || s.url}
                    </a>{" "}
                    <span className="font-mono text-xs text-muted">{hostOf(s.url)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-5 flex gap-2">
            <Link href="/" className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background">
              Try another app
            </Link>
            <button type="button" onClick={() => retry(true)} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-card">
              Search again
            </button>
          </div>
        </div>
      )}

      {final?.kind === "limited" && (
        <div role="status" className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/10 p-5">
          <h2 className="font-semibold text-amber-800 dark:text-amber-300">Demo limit reached</h2>
          <p className="mt-2 text-sm">{final.message}</p>
          <Link href="/#library" className="mt-4 inline-block rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background">
            Browse the library
          </Link>
        </div>
      )}

      {final?.kind === "error" && (
        <div role="alert" className="mt-8 rounded-xl border border-rose-500/30 bg-rose-500/5 p-5">
          <h2 className="font-semibold text-rose-700 dark:text-rose-400">The agent couldn&apos;t finish</h2>
          <p className="mt-2 text-sm">{final.message}</p>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => retry(false)} className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background">
              Retry
            </button>
            <Link href="/" className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-card">
              Back to search
            </Link>
          </div>
        </div>
      )}

      {running && <p className="mt-6 text-xs text-muted">Leaving this page stops the agent.</p>}
    </div>
  );
}

function StageRow({ n, label, s }: { n: number; label: string; s: StageState }) {
  const tone = s.status === "pending" ? "text-muted" : s.status === "error" ? "text-rose-700 dark:text-rose-400" : "";
  return (
    <li className={`rounded-lg px-3 py-2.5 ${s.status === "running" ? "bg-card" : ""}`}>
      <div className="flex items-start gap-3">
        <StatusIcon status={s.status} />
        <div className="min-w-0 flex-1">
          <div className={`text-sm font-medium ${tone}`}>
            <span className="mr-2 font-mono text-xs text-muted">{n}</span>
            {label}
          </div>
          {s.message && s.status !== "pending" && <p className="mt-0.5 break-words text-sm text-muted">{s.message}</p>}
          {s.items.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {s.items.map((it, i) => (
                <li key={i} className={`truncate font-mono text-xs ${it.failed ? "text-rose-600 line-through dark:text-rose-400" : "text-muted"}`} title={it.text}>
                  {it.text.startsWith("http") ? shortUrl(it.text) : `“${it.text}”`}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}

function StatusIcon({ status }: { status: StageStatus }) {
  if (status === "running")
    return <span className="mt-0.5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-zinc-300 border-t-foreground dark:border-zinc-700" aria-label="Running" />;
  if (status === "done")
    return (
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Done">
        <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (status === "error")
    return (
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Failed">
        <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
      </svg>
    );
  return <span className="mt-1 h-3 w-3 shrink-0 rounded-full border border-zinc-300 dark:border-zinc-700" aria-label="Pending" />;
}

function hostOf(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function shortUrl(u: string) {
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${x.pathname === "/" ? "" : x.pathname}`;
  } catch {
    return u;
  }
}
