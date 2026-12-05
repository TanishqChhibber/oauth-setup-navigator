"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * Small hydration-safe stores over localStorage and the URL.
 * Server snapshot is always "nothing stored", the client updates after hydration.
 */

const LOCAL_EVENT = "osn-local-storage";
const URL_EVENT = "osn-url";

function subscribeLocal(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(LOCAL_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(LOCAL_EVENT, cb);
  };
}

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage disabled: progress just won't persist */
  }
  window.dispatchEvent(new Event(LOCAL_EVENT));
}

export function useLocalValue(key: string): string | null {
  return useSyncExternalStore(
    subscribeLocal,
    () => readLocal(key),
    () => null,
  );
}

/** A persisted set of ids, e.g. checked steps for one guide + path. */
export function useStoredSet(key: string) {
  const raw = useLocalValue(key);
  const set = useMemo(() => {
    try {
      const arr = raw ? JSON.parse(raw) : [];
      return new Set<string>(Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : []);
    } catch {
      return new Set<string>();
    }
  }, [raw]);

  const toggle = useCallback(
    (id: string) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeLocal(key, next.size ? JSON.stringify([...next]) : null);
    },
    [key, set],
  );
  const reset = useCallback(() => writeLocal(key, null), [key]);

  return { set, toggle, reset };
}

// ---------- URL search param ----------

function subscribeUrl(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener(URL_EVENT, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(URL_EVENT, cb);
  };
}

/** Read/write one search param without a navigation (keeps the page static & shareable). */
export function useSearchParamState(name: string): [string | null, (v: string | null) => void] {
  const value = useSyncExternalStore(
    subscribeUrl,
    () => new URLSearchParams(window.location.search).get(name),
    () => null,
  );
  const set = useCallback(
    (v: string | null) => {
      const url = new URL(window.location.href);
      if (v === null) url.searchParams.delete(name);
      else url.searchParams.set(name, v);
      window.history.replaceState(window.history.state, "", url);
      window.dispatchEvent(new Event(URL_EVENT));
    },
    [name],
  );
  return [value, set];
}

// ---------- Theme ----------

export type ThemePref = "system" | "light" | "dark";
export const THEME_KEY = "osn-theme";

/** Runs before first paint (inlined in <head>) so there's no light/dark flash. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var e=document.documentElement;e.classList.toggle('dark',d);e.style.colorScheme=d?'dark':'light'}catch(_){}})()`;

export function applyTheme(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}
