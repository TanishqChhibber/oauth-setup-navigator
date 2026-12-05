"use client";

import { useEffect } from "react";
import { applyTheme, THEME_KEY, useLocalValue, writeLocal, type ThemePref } from "@/lib/client-store";

const ORDER: ThemePref[] = ["system", "light", "dark"];
const LABEL: Record<ThemePref, string> = { system: "System", light: "Light", dark: "Dark" };

export function ThemeToggle() {
  const stored = useLocalValue(THEME_KEY);
  const pref: ThemePref = stored === "light" || stored === "dark" ? stored : "system";

  // Follow OS changes while on "system".
  useEffect(() => {
    applyTheme(pref);
    if (pref !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  const next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length];
  return (
    <button
      type="button"
      onClick={() => writeLocal(THEME_KEY, next === "system" ? null : next)}
      className="rounded-md border border-border px-2.5 py-1 text-xs text-muted hover:text-foreground"
      title={`Theme: ${LABEL[pref]} (click for ${LABEL[next]})`}
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[next]}`}
    >
      <span suppressHydrationWarning>{pref === "dark" ? "☾" : pref === "light" ? "☀" : "◐"}</span>{" "}
      <span suppressHydrationWarning>{LABEL[pref]}</span>
    </button>
  );
}
