import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, LEGACY_THEME_MAP, THEME_BOOT_SCRIPT, THEMES, applyPrefs, parsePrefs } from "./theme";

describe("theme preferences", () => {
  it("parses valid values", () => {
    expect(parsePrefs('{"mode":"dark","theme":"ocean"}')).toEqual({ mode: "dark", theme: "ocean" });
    expect(parsePrefs('{"mode":"light","theme":"graphite","wash":"rich"}')).toEqual({ mode: "light", theme: "graphite" });
    expect(parsePrefs('{"theme":"forest","wash":"neon"}')).toEqual({ mode: "system", theme: "forest" });
  });

  // Saved before the redesign: every old id resolves to the nearest of the four accents (card T).
  it.each(Object.entries(LEGACY_THEME_MAP))("old theme id %s resolves to %s", (oldId, accent) => {
    expect(parsePrefs(JSON.stringify({ mode: "dark", theme: oldId, wash: "rich" }))).toEqual({ mode: "dark", theme: accent });
    expect(THEMES.some((t) => t.id === accent)).toBe(true);
  });

  it.each([null, "", "{not json", "null", "[]", '{"mode":"neon","theme":"<script>"}', '{"mode":1}', '{"theme":"__proto__"}', '{"theme":"constructor"}'])(
    "falls back to defaults for %s",
    (raw) => expect(parsePrefs(raw)).toEqual(DEFAULT_PREFS),
  );

  it("keeps the valid half of a partly invalid value", () => {
    expect(parsePrefs('{"mode":"light","theme":"nope"}')).toEqual({ mode: "light", theme: "persimmon" });
  });

  it("sets and clears the attributes on the root element", () => {
    const root = { dataset: {} as DOMStringMap };
    applyPrefs({ mode: "dark", theme: "forest" }, root);
    expect(root.dataset).toEqual({ mode: "dark", theme: "forest" });
    applyPrefs({ mode: "system", theme: "persimmon" }, root);
    expect(root.dataset).toEqual({});
  });

  it("boot script applies only allow-listed values", () => {
    const run = (stored: string | null) => {
      const d = { dataset: {} as Record<string, string> };
      new Function("localStorage", "document", THEME_BOOT_SCRIPT)({ getItem: () => stored }, { documentElement: d });
      return d.dataset;
    };
    expect(run('{"mode":"dark","theme":"forest"}')).toEqual({ mode: "dark", theme: "forest" });
    expect(run('{"mode":"system","theme":"persimmon"}')).toEqual({});
    expect(run('{"mode":"system","theme":"aurora"}')).toEqual({});
    expect(run('{"theme":"midnight","wash":"medium"}')).toEqual({ theme: "graphite" });
    expect(run('{"theme":"plain"}')).toEqual({ theme: "graphite" });
    expect(run('{"theme":"sunset"}')).toEqual({});
    expect(run('{"wash":"subtle"}')).toEqual({});
    expect(run('{"wash":"<img>"}')).toEqual({});
    expect(run('{"theme":"__proto__"}')).toEqual({});
    expect(run('{"mode":"x\\" onload=","theme":"evil"}')).toEqual({});
    expect(run("{broken")).toEqual({});
    expect(run(null)).toEqual({});
  });
});
