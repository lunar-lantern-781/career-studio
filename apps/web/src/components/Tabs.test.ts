import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Segmented, Tabs, focusableTabId, nextTabId, type TabItem } from "./Tabs";

const TABS: TabItem[] = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
  { id: "c", label: "Gamma" },
];

describe("nextTabId", () => {
  it("moves right and left, wrapping round", () => {
    expect(nextTabId(TABS, "a", "ArrowRight")).toBe("b");
    expect(nextTabId(TABS, "c", "ArrowRight")).toBe("a");
    expect(nextTabId(TABS, "a", "ArrowLeft")).toBe("c");
    expect(nextTabId(TABS, "b", "ArrowLeft")).toBe("a");
  });
  it("Home and End go to the first and last", () => {
    expect(nextTabId(TABS, "b", "Home")).toBe("a");
    expect(nextTabId(TABS, "a", "End")).toBe("c");
  });
  it("skips disabled tabs, including for Home and End", () => {
    const some = [{ id: "a", label: "A", disabled: true }, { id: "b", label: "B" }, { id: "c", label: "C", disabled: true }, { id: "d", label: "D" }];
    expect(nextTabId(some, "b", "ArrowRight")).toBe("d");
    expect(nextTabId(some, "d", "ArrowRight")).toBe("b");
    expect(nextTabId(some, "b", "Home")).toBe("b");
    expect(nextTabId(some, "b", "End")).toBe("d");
  });
  it("ignores other keys and an empty list", () => {
    expect(nextTabId(TABS, "a", "Enter")).toBeNull();
    expect(nextTabId(TABS, "a", "ArrowDown")).toBeNull();
    expect(nextTabId([], "a", "ArrowRight")).toBeNull();
  });
});

describe("focusableTabId", () => {
  it("keeps the chosen tab when it is an enabled tab", () => expect(focusableTabId(TABS, "b")).toBe("b"));
  it("falls back to the first enabled tab when the value is unknown or disabled", () => {
    expect(focusableTabId(TABS, "gone")).toBe("a");
    expect(focusableTabId([{ id: "a", label: "A", disabled: true }, { id: "b", label: "B" }], "a")).toBe("b");
    expect(focusableTabId([], "a")).toBeNull();
  });
  it("gives the tab stop to that fallback in the markup", () => {
    const html = renderToStaticMarkup(createElement(Tabs, { label: "P", tabs: TABS, value: "gone", onChange: () => undefined, tabPrefix: "t", panelPrefix: "p" }));
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html.match(/<button[^>]*id="t-a"[^>]*>/)![0]).toContain('tabindex="0"');
  });
});

describe("Tabs markup", () => {
  const html = renderToStaticMarkup(
    createElement(Tabs, {
      label: "Parts",
      tabs: [...TABS.slice(0, 2), { id: "c", label: "Gamma", note: 0 }],
      value: "b",
      onChange: () => undefined,
      tabPrefix: "x-tab",
      panelPrefix: "x-panel",
    }),
  );
  it("is a labelled tablist of tabs wired to their panels, with a roving tabindex", () => {
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Parts"');
    expect(html).toContain('id="x-tab-a"');
    expect(html).toContain('aria-controls="x-panel-a"');
    const tab = (id: string) => html.match(new RegExp(`<button[^>]*id="x-tab-${id}"[^>]*>`))![0];
    expect(tab("b")).toContain('aria-selected="true"');
    expect(tab("b")).toContain('tabindex="0"');
    expect(tab("a")).toContain('aria-selected="false"');
    expect(tab("a")).toContain('tabindex="-1"');
  });
  it("shows a note, even a zero", () => {
    expect(html).toContain('<span class="tab-note">0</span>');
  });
});

describe("Segmented markup", () => {
  it("is a labelled group of buttons with one pressed", () => {
    const html = renderToStaticMarkup(createElement(Segmented, { label: "Show", options: [{ id: "x", label: "X" }, { id: "y", label: "Y" }], value: "y", onChange: () => undefined }));
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Show"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1);
  });
});
