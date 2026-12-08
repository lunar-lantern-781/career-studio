/** Appearance preferences (Settings → Theme). Kept in this browser only. */
export const MODES = ["system", "light", "dark"] as const;
export type Mode = (typeof MODES)[number];

export const THEMES = [
  { id: "aurora", name: "Aurora", blurb: "Indigo, teal and pink", colors: ["#6366f1", "#14b8a6", "#f472b6"] },
  { id: "ocean", name: "Ocean", blurb: "Blues and aqua", colors: ["#0ea5e9", "#2dd4bf", "#6366f1"] },
  { id: "sunset", name: "Sunset", blurb: "Orange, rose and violet", colors: ["#f97316", "#f43f5e", "#a855f7"] },
  { id: "forest", name: "Forest", blurb: "Greens and teal", colors: ["#22c55e", "#a3be28", "#14b8a6"] },
  // Richer themes: these tint the whole page (its background, cards and borders), not only the accents.
  { id: "midnight", name: "Midnight", blurb: "Deep navy with a violet glow", colors: ["#1e1b4b", "#6366f1", "#a855f7"] },
  { id: "sand", name: "Sand", blurb: "Warm cream and gold", colors: ["#f6ead2", "#d9a441", "#b45309"] },
  { id: "graphite", name: "Graphite", blurb: "Neutral greys, one bright accent", colors: ["#1f2226", "#64748b", "#06b6d4"] },
  { id: "plain", name: "Plain", blurb: "No background colour", colors: ["#d5dae2", "#eef0f4", "#f5f6f8"] },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

/** How strongly the theme's colours show behind the page. */
export const WASHES = [
  { id: "subtle", name: "Subtle", blurb: "A hint of colour in the corners" },
  { id: "medium", name: "Medium", blurb: "Clearly tinted" },
  { id: "rich", name: "Rich", blurb: "Full colour behind the page" },
] as const;
export type WashId = (typeof WASHES)[number]["id"];

export interface ThemePrefs {
  mode: Mode;
  theme: ThemeId;
  wash: WashId;
}

export const DEFAULT_PREFS: ThemePrefs = { mode: "system", theme: "aurora", wash: "subtle" };
export const STORAGE_KEY = "careerstudio:theme";

/** Tolerant parse: anything unknown falls back to the default, so a stale value can never break the UI. */
export function parsePrefs(raw: string | null | undefined): ThemePrefs {
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<Record<keyof ThemePrefs, unknown>> | null;
    return {
      mode: MODES.find((m) => m === v?.mode) ?? DEFAULT_PREFS.mode,
      theme: THEMES.find((t) => t.id === v?.theme)?.id ?? DEFAULT_PREFS.theme,
      wash: WASHES.find((w) => w.id === v?.wash)?.id ?? DEFAULT_PREFS.wash,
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
  if (prefs.wash === DEFAULT_PREFS.wash) delete root.dataset.wash;
  else root.dataset.wash = prefs.wash;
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
 * Self-contained on purpose (it is serialised into the page); it only ever sets three
 * data attributes from allow-listed values.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var v=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||"{}")||{},d=document.documentElement;if(v.mode==="light"||v.mode==="dark")d.dataset.mode=v.mode;if(${JSON.stringify(THEMES.map((t) => t.id).filter((id) => id !== "aurora"))}.indexOf(v.theme)>=0)d.dataset.theme=v.theme;if(${JSON.stringify(WASHES.map((w) => w.id).filter((id) => id !== "subtle"))}.indexOf(v.wash)>=0)d.dataset.wash=v.wash;}catch(e){}})();`;
