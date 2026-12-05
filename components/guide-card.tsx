import Link from "next/link";
import type { Guide } from "@/lib/schema";
import { primaryPath } from "@/lib/guide-utils";
import { Chip, DifficultyMeter, GuideStatusBadge } from "./badges";

export function GuideCard({ guide }: { guide: Guide }) {
  const path = primaryPath(guide);
  return (
    <Link
      href={`/guides/${guide.slug}`}
      className="group flex flex-col rounded-xl border border-border bg-card p-5 transition hover:border-zinc-400 dark:hover:border-zinc-600"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold tracking-tight group-hover:underline">{guide.appName}</h3>
        <GuideStatusBadge guide={guide} />
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-muted">{guide.summary.oneLiner}</p>
      <div className="mt-4 flex items-center gap-2 text-xs text-muted">
        {guide.partial ? (
          <span>Difficulty not assessed (partial guide)</span>
        ) : (
          <>
            <DifficultyMeter value={guide.summary.overallDifficulty} />
            <span>{guide.summary.overallDifficulty}/5</span>
          </>
        )}
        <span className="truncate">· {path.name}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Chip label="Effort" value={path.effort.label} />
        <Chip label="Wait" value={path.wait.label} />
      </div>
      <p className="mt-4 font-mono text-[11px] text-muted">Last checked {guide.lastChecked}</p>
    </Link>
  );
}
