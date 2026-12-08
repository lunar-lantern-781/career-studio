import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, THEME_BOOT_SCRIPT, applyPrefs, parsePrefs } from "./theme";

describe("theme preferences", () => {
  it("parses valid values", () => {
    expect(parsePrefs('{"mode":"dark","theme":"ocean"}')).toEqual({ mode: "dark", theme: "ocean", wash: "subtle" });
    expect(parsePrefs('{"mode":"light","theme":"midnight","wash":"rich"}')).toEqual({ mode: "light", theme: "midnight", wash: "rich" });
    expect(parsePrefs('{"theme":"sand","wash":"neon"}')).toEqual({ mode: "system", theme: "sand", wash: "subtle" });
  });

  it.each([null, "", "{not json", "null", "[]", '{"mode":"neon","theme":"<script>"}', '{"mode":1}'])(
    "falls back to defaults for %s",
    (raw) => expect(parsePrefs(raw)).toEqual(DEFAULT_PREFS),
  );

  it("keeps the valid half of a partly invalid value", () => {
    expect(parsePrefs('{"mode":"light","theme":"nope"}')).toEqual({ mode: "light", theme: "aurora", wash: "subtle" });
  });

  it("sets and clears the attributes on the root element", () => {
    const root = { dataset: {} as DOMStringMap };
    applyPrefs({ mode: "dark", theme: "sunset", wash: "rich" }, root);
    expect(root.dataset).toEqual({ mode: "dark", theme: "sunset", wash: "rich" });
    applyPrefs({ mode: "system", theme: "aurora", wash: "subtle" }, root);
    expect(root.dataset).toEqual({});
  });

  it("boot script applies only allow-listed values", () => {
    const run = (stored: string | null) => {
      const d = { dataset: {} as Record<string, string> };
      new Function("localStorage", "document", THEME_BOOT_SCRIPT)({ getItem: () => stored }, { documentElement: d });
      return d.dataset;
    };
    expect(run('{"mode":"dark","theme":"forest"}')).toEqual({ mode: "dark", theme: "forest" });
    expect(run('{"mode":"system","theme":"aurora"}')).toEqual({});
    expect(run('{"theme":"graphite","wash":"medium"}')).toEqual({ theme: "graphite", wash: "medium" });
    expect(run('{"wash":"subtle"}')).toEqual({});
    expect(run('{"wash":"<img>"}')).toEqual({});
    expect(run('{"mode":"x\\" onload=","theme":"evil"}')).toEqual({});
    expect(run("{broken")).toEqual({});
    expect(run(null)).toEqual({});
  });
});
