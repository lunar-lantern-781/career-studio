import { describe, expect, it } from "vitest";
import { ApiError, NetworkError } from "./api";
import { SIDE_FIRST, listingHref, markSearchPress, mayAskForSimilar, takeSearchPress, rememberScroll, searchHrefFor, sideItems, stateFromError, takeScroll, type SimilarItem } from "./similarJobs";

const item = (n: number): SimilarItem => ({ id: `cs-${n}`, title: `Vintner ${n}`, company: "Contoso Mutual", location: null, remote: false, postedAt: null, employmentType: null, salary: null });
const six = [1, 2, 3, 4, 5, 6].map(item);

describe("who is asked", () => {
  it("only an account that is signed in", () => {
    expect(mayAskForSimilar(null)).toBe(false);
    expect(mayAskForSimilar({ signedIn: false })).toBe(false);
    expect(mayAskForSimilar({ signedIn: true, guest: true })).toBe(false);
    expect(mayAskForSimilar({ signedIn: true })).toBe(true);
    expect(mayAskForSimilar({ signedIn: true, guest: false })).toBe(true);
  });
});

describe("what a failed request means", () => {
  it("403 and 404 draw nothing", () => {
    expect(stateFromError(new ApiError(403, "account_required", "x")).kind).toBe("unavailable");
    expect(stateFromError(new ApiError(404, "not_found", "x")).kind).toBe("unavailable");
  });
  it("anything else says what happened, and what to do", () => {
    for (const e of [new ApiError(500, "server", "x"), new NetworkError("offline")]) {
      const s = stateFromError(e);
      expect(s.kind).toBe("failed");
      if (s.kind === "failed") expect(s.text).toMatch(/did not load.*Try again/);
    }
    const slow = stateFromError(new ApiError(429, "rate_limited", "x"));
    expect(slow.kind === "failed" && slow.text).toMatch(/Too many at once/);
  });
});

describe("the side card's rows", () => {
  it("shows every job on a listing", () => expect(sideItems(six, null, false)).toEqual({ shown: six, more: false }));
  it("shows three of a kept job's six, then all on request", () => {
    expect(sideItems(six, SIDE_FIRST, false)).toEqual({ shown: six.slice(0, 3), more: true });
    expect(sideItems(six, SIDE_FIRST, true)).toEqual({ shown: six, more: false });
  });
  it("offers no more when there are three or fewer", () => expect(sideItems(six.slice(0, 3), SIDE_FIRST, false).more).toBe(false));
});

describe("addresses and scroll", () => {
  it("builds the search and listing addresses with the text encoded", () => {
    expect(searchHrefFor("  Senior .NET & C# Dev ")).toBe("/jobs/search?keywords=Senior%20.NET%20%26%20C%23%20Dev");
    expect(listingHref("cs-0193c1")).toBe("/jobs/search/cs-0193c1");
  });
  it("gives a remembered scroll place once", () => {
    rememberScroll("/jobs/a", 412.6);
    expect(takeScroll("/jobs/a")).toBe(413);
    expect(takeScroll("/jobs/a")).toBeNull();
  });
});

describe("the press that lets a search run by itself", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { setItem: (k: string, v: string) => void m.set(k, v), getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k) };
  };
  it("is read once, for the same words, while fresh", () => {
    const s = memory();
    markSearchPress("Site  Manager", 1000, s);
    expect(takeSearchPress("Site Manager", 2000, s)).toBe(true);
    expect(takeSearchPress("Site Manager", 2000, s)).toBe(false);
  });
  it("is not honoured for other words, when old, or when never pressed", () => {
    const s = memory();
    markSearchPress("Site Manager", 1000, s);
    expect(takeSearchPress("Planner", 2000, s)).toBe(false);
    markSearchPress("Site Manager", 1000, s);
    expect(takeSearchPress("Site Manager", 1000 + 31_000, s)).toBe(false);
    expect(takeSearchPress("Site Manager", 2000, memory())).toBe(false);
  });
});
