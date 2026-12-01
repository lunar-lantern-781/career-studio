import { describe, expect, it } from "vitest";
import { displayMonth, newId, pages, relativeDay } from "./format";

describe("relativeDay", () => {
  const now = new Date(2026, 10, 30, 15, 0, 0);
  it("labels today, yesterday and recent days", () => {
    expect(relativeDay(new Date(2026, 10, 30, 0, 5).toISOString(), now)).toBe("today");
    expect(relativeDay(new Date(2026, 10, 29, 23, 59).toISOString(), now)).toBe("yesterday");
    expect(relativeDay(new Date(2026, 10, 26, 12).toISOString(), now)).toBe("4 days ago");
  });
  it("falls back to a date, with the year only when it differs", () => {
    expect(relativeDay(new Date(2026, 2, 3).toISOString(), now)).toBe("Mar 3");
    expect(relativeDay(new Date(2025, 2, 3).toISOString(), now)).toBe("Mar 3, 2025");
  });
  it("tolerates clock skew and bad input", () => {
    expect(relativeDay(new Date(2026, 11, 1).toISOString(), now)).toBe("today");
    expect(relativeDay("nonsense", now)).toBe("");
  });
});

describe("formatting helpers", () => {
  it("pluralises pages", () => {
    expect(pages(1)).toBe("1 page");
    expect(pages(2)).toBe("2 pages");
    expect(pages(null)).toBe("");
  });
  it("formats stored months and rejects invalid ones", () => {
    expect(displayMonth("2024-03")).toBe("Mar 2024");
    expect(displayMonth("2024-13")).toBe("");
    expect(displayMonth("")).toBe("");
    expect(displayMonth(undefined)).toBe("");
  });
  it("generates ids the server accepts", () => {
    expect(newId("ent")).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(newId("ent")).not.toBe(newId("ent"));
  });
});
