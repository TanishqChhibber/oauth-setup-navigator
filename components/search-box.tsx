"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { queryToSlug } from "@/lib/slug";

const EXAMPLES = ["Zoom", "notion.so", "HubSpot", "Gmail"];

/** Known guide → go to it. Otherwise → live generation. */
export function SearchBox({ knownSlugs }: { knownSlugs: string[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");

  const go = (raw: string) => {
    const query = raw.trim();
    if (!query) return;
    const slug = queryToSlug(query);
    if (slug && knownSlugs.includes(slug)) router.push(`/guides/${slug}`);
    else router.push(`/generate?q=${encodeURIComponent(query)}`);
  };

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(q);
        }}
        className="flex items-center gap-2 rounded-xl border border-border bg-card p-2 shadow-sm focus-within:border-zinc-400 dark:focus-within:border-zinc-600"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Enter an app name or website (e.g. Zoom, notion.so)"
          aria-label="App name or website"
          className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-muted"
          autoComplete="off"
          spellCheck={false}
        />
        <button
          type="submit"
          disabled={!q.trim()}
          className="rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-40"
        >
          Get the guide
        </button>
      </form>
      <p className="mt-3 text-sm text-muted">
        Try:{" "}
        {EXAMPLES.map((ex, i) => (
          <span key={ex}>
            <button type="button" onClick={() => go(ex)} className="font-mono text-foreground/80 underline-offset-2 hover:underline">
              {ex}
            </button>
            {i < EXAMPLES.length - 1 && <span className="mx-1.5">·</span>}
          </span>
        ))}
      </p>
    </div>
  );
}
