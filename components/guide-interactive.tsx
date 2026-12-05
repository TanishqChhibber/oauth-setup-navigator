"use client";

import Link from "next/link";
import { useState } from "react";
import type { Guide, Path, Step } from "@/lib/schema";
import { DIFFICULTY_RUBRIC } from "@/lib/guide-utils";
import { useSearchParamState, useStoredSet } from "@/lib/client-store";
import { DifficultyMeter } from "./badges";
import { EvidenceBadge, EvidenceLegend } from "./evidence-badge";
import { Markdown } from "./markdown";

/**
 * Everything that depends on the chosen path: summary stats, path picker,
 * steps checklist (persisted per guide + path) and filtered requirements.
 * The chosen path lives in ?path= so share links keep it.
 */
export function GuideInteractive({ guide, afterSummary }: { guide: Guide; afterSummary?: React.ReactNode }) {
  const [pathParam, setPathParam] = useSearchParamState("path");
  const path = guide.paths.find((p) => p.id === pathParam) ?? defaultPath(guide);

  return (
    <>
      <SummaryCard guide={guide} path={path} />
      {afterSummary}
      <section aria-labelledby="paths-heading" className="mt-10">
        <SectionHeading id="paths-heading" title="Choose your path" subtitle="Difficulty depends on how you'll distribute the app." />
        <div role="tablist" aria-label="Paths" className="mt-4 flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
          {guide.paths.map((p) => {
            const active = p.id === path.id;
            return (
              <button
                key={p.id}
                role="tab"
                aria-selected={active}
                onClick={() => setPathParam(p.id === defaultPath(guide).id ? null : p.id)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm transition ${
                  active ? "bg-background font-medium shadow-sm ring-1 ring-border" : "text-muted hover:text-foreground"
                }`}
              >
                {p.name}
                {!guide.partial && <DifficultyMeter value={p.difficulty} />}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-muted">
          <span className="font-medium text-foreground">When to choose:</span> {path.whenToChoose}
        </p>
      </section>

      <StepsChecklist key={path.id} guide={guide} path={path} />
      <Requirements guide={guide} path={path} />
    </>
  );
}

function defaultPath(guide: Guide): Path {
  // Open on the path that matches the headline difficulty (the common public path).
  return guide.paths.find((p) => p.difficulty === guide.summary.overallDifficulty && !/test/i.test(p.id)) ?? guide.paths[0];
}

export function SectionHeading({ id, title, subtitle, right }: { id?: string; title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

function SummaryCard({ guide, path }: { guide: Guide; path: Path }) {
  const rubric = DIFFICULTY_RUBRIC[path.difficulty];
  return (
    <section aria-label="Summary" className="mt-8 rounded-xl border border-border bg-card">
      <p className="border-b border-border px-5 py-4 text-[15px]">{guide.summary.oneLiner}</p>
      <div className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat label="Difficulty" hint={`For the “${path.name}” path`}>
          {guide.partial ? (
            <span className="text-lg font-semibold text-muted">Not assessed</span>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <DifficultyMeter value={path.difficulty} size="lg" />
                <span className="text-lg font-semibold">{path.difficulty}/5</span>
              </div>
              <Link href="/methodology#difficulty" className="mt-1 block text-xs text-muted hover:underline" title={rubric.description}>
                {rubric.label}: {rubric.description}
              </Link>
            </>
          )}
        </Stat>
        <Stat label="Your effort" hint="Hours of active work">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{path.effort.label}</span>
            <EvidenceBadge evidence={path.effort.evidence} />
          </div>
        </Stat>
        <Stat label="Waiting on provider" hint="Review / approval time">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{path.wait.label}</span>
            <EvidenceBadge evidence={path.wait.evidence} />
          </div>
        </Stat>
      </div>
    </section>
  );
}

function Stat({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="px-5 py-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
        <span className="text-[11px] text-muted">{hint}</span>
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function StepsChecklist({ guide, path }: { guide: Guide; path: Path }) {
  const { set: done, toggle, reset } = useStoredSet(`osn:steps:${guide.slug}:${path.id}`);
  const total = path.steps.length;
  const count = path.steps.filter((s) => done.has(s.id)).length;
  const pct = Math.round((count / total) * 100);

  return (
    <section aria-labelledby="steps-heading" className="mt-10">
      <SectionHeading
        id="steps-heading"
        title="Steps"
        subtitle="🤖 Agent can do it · 👤 You must do it. Progress is saved in this browser."
        right={<EvidenceLegend />}
      />
      <div className="mt-4 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" role="progressbar" aria-valuenow={count} aria-valuemin={0} aria-valuemax={total} aria-label="Steps completed">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="font-mono text-xs text-muted">
          {count}/{total}
        </span>
        {count > 0 && (
          <button type="button" onClick={reset} className="text-xs text-muted hover:text-foreground">
            Reset
          </button>
        )}
      </div>
      <ol className="mt-4 space-y-2">
        {path.steps.map((s, i) => (
          <StepItem key={s.id} step={s} index={i} checked={done.has(s.id)} onToggle={() => toggle(s.id)} />
        ))}
      </ol>
    </section>
  );
}

function StepItem({ step, index, checked, onToggle }: { step: Step; index: number; checked: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const detailId = `step-${step.id}-detail`;
  return (
    <li className={`rounded-lg border border-border bg-card transition ${checked ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3 p-4">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          aria-label={`Mark step ${index + 1} done`}
          className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-xs text-muted">{String(index + 1).padStart(2, "0")}</span>
            <span
              title={step.owner === "agent" ? "Agent can do this" : "You must do this"}
              aria-label={step.owner === "agent" ? "Agent can do this" : "You must do this"}
            >
              {step.owner === "agent" ? "🤖" : "👤"}
            </span>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls={detailId}
              className={`text-left font-medium hover:underline ${checked ? "line-through" : ""}`}
            >
              {step.title}
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            {step.estTime && <span className="font-mono">~{step.estTime}</span>}
            <EvidenceBadge evidence={step.evidence} />
            <button type="button" onClick={() => setOpen((o) => !o)} className="hover:text-foreground">
              {open ? "Hide details ▴" : "Details ▾"}
            </button>
          </div>
          {open && (
            <div id={detailId} className="mt-3 border-t border-border pt-3 text-sm">
              <Markdown>{step.detail}</Markdown>
              {step.agentHelp && (
                <p className="mt-3 rounded-md bg-violet-500/10 px-3 py-2 text-sm text-violet-800 dark:text-violet-300">
                  🤖 <span className="font-medium">Agent can help:</span> {step.agentHelp}
                </p>
              )}
              {step.evidence.note && <p className="mt-2 text-xs text-muted">Evidence note: {step.evidence.note}</p>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function Requirements({ guide, path }: { guide: Guide; path: Path }) {
  const reqs = guide.requirements.filter((r) => r.appliesTo.includes(path.id));
  const { set: have, toggle } = useStoredSet(`osn:reqs:${guide.slug}`);
  return (
    <section aria-labelledby="reqs-heading" className="mt-10">
      <SectionHeading id="reqs-heading" title="Requirements" subtitle={`What “${path.name}” needs before you can finish.`} />
      {reqs.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-border p-4 text-sm text-muted">
          No special requirements listed for this path.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-card">
          {reqs.map((r) => (
            <li key={r.name} className="flex items-start gap-3 p-4">
              <input
                type="checkbox"
                checked={have.has(r.name)}
                onChange={() => toggle(r.name)}
                aria-label={`I have: ${r.name}`}
                className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.name}</span>
                  <EvidenceBadge evidence={r.evidence} />
                </div>
                <p className="mt-1 text-sm text-muted">{r.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
