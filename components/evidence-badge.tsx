"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import type { Evidence, Source } from "@/lib/schema";
import { EVIDENCE_META, SOURCE_TYPE_LABEL } from "@/lib/guide-utils";
import { EVIDENCE_STYLES, EVIDENCE_TEXT, EvidenceIcon } from "./badges";

type SourceRef = { n: number; source: Source };
const SourcesContext = createContext<Map<string, SourceRef>>(new Map());

export function SourcesProvider({ sources, children }: { sources: Source[]; children: React.ReactNode }) {
  const [map] = useState(() => new Map(sources.map((s, i) => [s.id, { n: i + 1, source: s }])));
  return <SourcesContext.Provider value={map}>{children}</SourcesContext.Provider>;
}

/**
 * Evidence label. Hover shows a summary (title attr); click opens a panel with the
 * note and the cited sources.
 */
export function EvidenceBadge({ evidence, compact = false }: { evidence: Evidence; compact?: boolean }) {
  const sources = useContext(SourcesContext);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const panelId = useId();
  const meta = EVIDENCE_META[evidence.status];
  const refs = (evidence.sourceIds ?? []).map((id) => sources.get(id)).filter((r): r is SourceRef => !!r);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const hover = [meta.label, evidence.note, refs.length ? `Sources: ${refs.map((r) => `[${r.n}]`).join(" ")}` : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <span ref={ref} className="relative inline-flex align-middle">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={hover}
        aria-expanded={open}
        aria-controls={panelId}
        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-medium leading-none ${EVIDENCE_STYLES[evidence.status]}`}
      >
        <EvidenceIcon status={evidence.status} />
        {!compact && meta.label}
        {refs.length > 0 && <span className="font-mono opacity-80">{refs.map((r) => r.n).join(",")}</span>}
      </button>
      {open && (
        <span
          id={panelId}
          role="dialog"
          className="absolute left-0 top-full z-40 mt-1.5 block w-72 rounded-lg border border-border bg-background p-3 text-left text-xs font-normal leading-relaxed text-foreground shadow-lg"
        >
          <span className={`mb-1.5 inline-flex items-center gap-1 font-semibold ${EVIDENCE_TEXT[evidence.status]}`}>
            <EvidenceIcon status={evidence.status} /> {meta.label}
          </span>
          <span className="block text-muted">{meta.description}</span>
          {evidence.note && <span className="mt-2 block">{evidence.note}</span>}
          {refs.length > 0 && (
            <span className="mt-2 block space-y-1">
              {refs.map((r) => (
                <a
                  key={r.source.id}
                  href={r.source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-blue-600 hover:underline dark:text-blue-400"
                >
                  [{r.n}] {r.source.title}{" "}
                  <span className="text-muted">({SOURCE_TYPE_LABEL[r.source.type]})</span>
                </a>
              ))}
            </span>
          )}
          <Link href="/methodology#evidence" className="mt-2 block text-muted underline-offset-2 hover:underline">
            What do these labels mean?
          </Link>
        </span>
      )}
    </span>
  );
}

export function EvidenceLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
      {(Object.keys(EVIDENCE_META) as (keyof typeof EVIDENCE_META)[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1" title={EVIDENCE_META[s].description}>
          <span className={`inline-flex rounded-full border p-0.5 ${EVIDENCE_STYLES[s]}`}>
            <EvidenceIcon status={s} />
          </span>
          {EVIDENCE_META[s].label}
        </span>
      ))}
      <Link href="/methodology#evidence" className="underline underline-offset-2 hover:text-foreground">
        How we label evidence
      </Link>
    </div>
  );
}
