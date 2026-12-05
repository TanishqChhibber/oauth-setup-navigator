"use client";

import Link from "next/link";
import { useState } from "react";
import type { Guide } from "@/lib/schema";
import { guideToMarkdown } from "@/lib/markdown";

export function GuideActions({ guide, size = "sm" }: { guide: Guide; size?: "sm" | "md" }) {
  const [copied, setCopied] = useState<"link" | "md" | "error" | null>(null);

  const flash = (v: typeof copied) => {
    setCopied(v);
    setTimeout(() => setCopied(null), 2000);
  };
  const copy = async (text: string, kind: "link" | "md") => {
    try {
      await navigator.clipboard.writeText(text);
      flash(kind);
    } catch {
      flash("error");
    }
  };

  const btn =
    size === "md"
      ? "rounded-lg border border-border px-3.5 py-2 text-sm hover:bg-card"
      : "rounded-md border border-border px-2.5 py-1 text-xs hover:bg-card";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={btn} onClick={() => copy(window.location.href, "link")}>
        {copied === "link" ? "✓ Link copied" : "Copy share link"}
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => copy(guideToMarkdown(guide, `${window.location.origin}/guides/${guide.slug}`), "md")}
      >
        {copied === "md" ? "✓ Markdown copied" : "Copy as Markdown"}
      </button>
      {guide.generatedBy === "agent" && (
        <Link className={btn} href={`/generate?q=${encodeURIComponent(guide.slug)}&force=1`}>
          ↻ Regenerate with agent
        </Link>
      )}
      {copied === "error" && <span className="text-xs text-rose-600">Clipboard blocked by the browser</span>}
    </div>
  );
}
