/** Appearance preferences (Settings → Theme). Kept in this browser only. */
export const MODES = ["system", "light", "dark"] as const;
export type Mode = (typeof MODES)[number];

/** Four accent colours (Sprint 01, card T). They recolour the main button and highlights; the pastels keep their meaning. */
export const THEMES = [
  { id: "persimmon", name: "Persimmon", blurb: "Warm orange-red (default)", colors: ["#C4472D", "#FFE4D4", "#F2876A"] },
  { id: "ocean", name: "Ocean", blurb: "Calm blue", colors: ["#1E5FA8", "#DCEAFB", "#7FB5F0"] },
  { id: "forest", name: "Forest", blurb: "Deep green", colors: ["#2A7447", "#DAF1E3", "#7FD1A0"] },
  { id: "graphite", name: "Graphite", blurb: "Neutral, nearly black", colors: ["#3B4048", "#EFE7DC", "#C9CFD6"] },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

/** Theme ids saved before the redesign, and the accent each one now resolves to. */
export const LEGACY_THEME_MAP: Record<string, ThemeId> = {
  aurora: "persimmon",
  sunset: "persimmon",
  sand: "persimmon",
  ocean: "ocean",
  forest: "forest",
  midnight: "graphite",
  graphite: "graphite",
  plain: "graphite",
};

export interface ThemePrefs {
  mode: Mode;
  theme: ThemeId;
}

export const DEFAULT_PREFS: ThemePrefs = { mode: "system", theme: "persimmon" };
export const STORAGE_KEY = "careerstudio:theme";

/** Any stored theme id (current or from before the redesign) to a valid accent; unknown values give the default. */
export function resolveTheme(id: unknown): ThemeId {
  if (typeof id === "string" && Object.prototype.hasOwnProperty.call(LEGACY_THEME_MAP, id)) return LEGACY_THEME_MAP[id] ?? DEFAULT_PREFS.theme;
  return DEFAULT_PREFS.theme;
}

/** Tolerant parse: anything unknown falls back to the default, so a stale value can never break the UI. */
export function parsePrefs(raw: string | null | undefined): ThemePrefs {
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<Record<keyof ThemePrefs, unknown>> | null;
    return {
      mode: MODES.find((m) => m === v?.mode) ?? DEFAULT_PREFS.mode,
      theme: resolveTheme(v?.theme),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function loadPrefs(): ThemePrefs {
  try {
    return parsePrefs(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Reflects the preferences on <html>; the CSS in globals.css does the rest. */
export function applyPrefs(prefs: ThemePrefs, root: { dataset: DOMStringMap } = document.documentElement): void {
  if (prefs.mode === "system") delete root.dataset.mode;
  else root.dataset.mode = prefs.mode;
  if (prefs.theme === DEFAULT_PREFS.theme) delete root.dataset.theme;
  else root.dataset.theme = prefs.theme;
  delete root.dataset.wash; // the background wash was removed in the redesign
}

export function savePrefs(prefs: ThemePrefs): void {
  applyPrefs(prefs);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage unavailable: the choice still applies for this page view.
  }
}

/**
 * Runs in <head> before first paint so the saved theme never flashes in late.
 * Self-contained on purpose (it is serialised into the page); it only ever sets two
 * data attributes from allow-listed values.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var v=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||"{}")||{},d=document.documentElement,m=${JSON.stringify(LEGACY_THEME_MAP)};if(v.mode==="light"||v.mode==="dark")d.dataset.mode=v.mode;if(typeof v.theme==="string"&&Object.prototype.hasOwnProperty.call(m,v.theme)&&m[v.theme]!==${JSON.stringify(DEFAULT_PREFS.theme)})d.dataset.theme=m[v.theme];}catch(e){}})();`;
