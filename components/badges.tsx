import type { Difficulty, EvidenceStatus, Guide } from "@/lib/schema";
import { DIFFICULTY_RUBRIC, guideBadge } from "@/lib/guide-utils";

/** Static (server-safe) badges and meters. */

export const EVIDENCE_STYLES: Record<EvidenceStatus, string> = {
  tested: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  sourced: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400",
  inferred: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  unknown: "border-zinc-400/40 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
};

export const EVIDENCE_TEXT: Record<EvidenceStatus, string> = {
  tested: "text-emerald-700 dark:text-emerald-400",
  sourced: "text-blue-700 dark:text-blue-400",
  inferred: "text-amber-700 dark:text-amber-400",
  unknown: "text-zinc-600 dark:text-zinc-400",
};

export function EvidenceIcon({ status, className = "h-3 w-3" }: { status: EvidenceStatus; className?: string }) {
  const common = { className, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.8, "aria-hidden": true };
  switch (status) {
    case "tested": // check
      return (
        <svg {...common}>
          <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "sourced": // document
      return (
        <svg {...common}>
          <path d="M4 1.75h5.5L12.5 4.75v9.5h-8.5z M9.5 1.75v3h3 M6 8h4.5 M6 10.75h4.5" strokeLinejoin="round" />
        </svg>
      );
    case "inferred": // tilde-ish
      return (
        <svg {...common}>
          <path d="M2.5 9c1.5-2.5 3-2.5 4.5-1s3 1.5 4.5-1" strokeLinecap="round" />
        </svg>
      );
    case "unknown": // question mark
      return (
        <svg {...common}>
          <path d="M5.75 6a2.25 2.25 0 1 1 3.2 2.05c-.6.3-.95.8-.95 1.45v.5" strokeLinecap="round" />
          <circle cx="8" cy="12.5" r=".6" fill="currentColor" />
        </svg>
      );
  }
}

export function DifficultyMeter({ value, size = "sm" }: { value: Difficulty; size?: "sm" | "lg" }) {
  const dot = size === "lg" ? "h-2.5 w-2.5" : "h-2 w-2";
  const color = value <= 2 ? "bg-emerald-500" : value === 3 ? "bg-amber-500" : "bg-rose-500";
  return (
    <span className="inline-flex items-center gap-1" role="img" aria-label={`Difficulty ${value} of 5: ${DIFFICULTY_RUBRIC[value].label}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={`${dot} rounded-full ${n <= value ? color : "bg-zinc-300 dark:bg-zinc-700"}`} />
      ))}
    </span>
  );
}

export function GuideStatusBadge({ guide }: { guide: Guide }) {
  const kind = guideBadge(guide);
  const styles = {
    verified: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    agent: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400",
    unverified: "border-zinc-400/40 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
  }[kind];
  const label = { verified: "✓ Verified", agent: "🤖 Agent-generated", unverified: "Not yet verified" }[kind];
  const title = {
    verified: "Hand-verified: steps marked Tested were done by a person.",
    agent: "Researched and written by the agent. Nothing in it was tested by hand.",
    unverified: "Seed guide awaiting hand verification.",
  }[kind];
  return (
    <span title={title} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${styles}`}>
      {label}
    </span>
  );
}

export function ConfidenceBadge({ value }: { value: Guide["summary"]["confidence"] }) {
  const styles = {
    high: "text-emerald-700 dark:text-emerald-400",
    medium: "text-amber-700 dark:text-amber-400",
    low: "text-rose-700 dark:text-rose-400",
  }[value];
  return (
    <span className="text-xs text-muted">
      Confidence: <span className={`font-medium ${styles}`}>{value}</span>
    </span>
  );
}

export function Chip({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs ${className}`}>
      <span className="text-muted">{label}</span>
      <span className="font-medium">{value}</span>
    </span>
  );
}
