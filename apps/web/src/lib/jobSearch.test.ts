import { describe, expect, it } from "vitest";
import { PEEK, peek, employmentLabel, keepListing, keptListing, leaveHandoff, meaningNote, postedAgo, postingOf, searchProblems, searchQuery, sortListings, tabCounts, inTab, takeHandoff, toHandoff, type JobListing, clearTabMemory, listingsAside, noteAside } from "./jobSearch";

const job: JobListing = {
  id: "1", title: "Senior Backend Engineer", company: "Contoso Mutual", location: "Chicago, IL, US", remote: true,
  postedAt: "2026-12-01T15:00:00Z", source: "LinkedIn", applyUrl: "https://jobs.example/apply/1", description: "Build services.", employmentType: "FULLTIME", salary: null, matchedSkills: [], matchedTopStrengths: 0, sources: ["LinkedIn"], categories: ["linkedin", "direct"],
};
const form = { keywords: " backend engineer ", skills: "", location: " Chicago, IL ", remote: true, posted: "week" as const };

describe("searchProblems", () => {
  it("asks for a title or some skills, and either will do", () => {
    expect(searchProblems({ ...form, keywords: " " }).keywords).toBe('Enter a job title or some skills, for example "data analyst" or "SQL".');
    expect(searchProblems(form)).toEqual({});
    expect(searchProblems({ ...form, keywords: "", skills: "C#, SQL" })).toEqual({});
  });
  it("limits how much is typed", () => {
    expect(searchProblems({ ...form, keywords: "x".repeat(121) }).keywords).toMatch(/120/);
    expect(searchProblems({ ...form, skills: "x".repeat(121) }).skills).toMatch(/120/);
    expect(searchProblems({ ...form, location: "x".repeat(101) }).location).toMatch(/100/);
  });
});

describe("searchQuery", () => {
  it("sends what was chosen, trimmed, leaving out what is at its default", () => {
    expect(searchQuery(form)).toBe("keywords=backend+engineer&location=Chicago%2C+IL&remote=true&posted=week");
    expect(searchQuery({ keywords: "analyst", skills: "", location: "", remote: false, posted: "all" })).toBe("keywords=analyst");
    expect(searchQuery({ keywords: "analyst", skills: "", location: "", remote: false, posted: "all" }, 2)).toBe("keywords=analyst&page=2");
    // The title and the skills travel apart.
    expect(searchQuery({ keywords: "analyst", skills: " SQL, Excel ", location: "", remote: false, posted: "all" })).toBe("keywords=analyst&skills=SQL%2C+Excel");
    expect(searchQuery({ keywords: "", skills: "SQL", location: "", remote: false, posted: "all" })).toBe("skills=SQL");
  });
});

describe("employmentLabel", () => {
  it("reads the service's codes as words", () => {
    expect(employmentLabel("FULLTIME")).toBe("Full time");
    expect(employmentLabel("CONTRACTOR")).toBe("Contract");
    expect(employmentLabel("Part-time")).toBe("Part time");
    expect(employmentLabel("SEASONAL")).toBe("Seasonal");
    expect(employmentLabel(null)).toBeNull();
  });
});

describe("postedAgo", () => {
  const now = new Date("2026-12-02T15:00:00Z");
  it("says how long ago in the nearest sensible unit", () => {
    expect(postedAgo("2026-12-02T14:59:30Z", now)).toBe("just now");
    expect(postedAgo("2026-12-02T14:20:00Z", now)).toBe("40 minutes ago");
    expect(postedAgo("2026-12-02T12:00:00Z", now)).toBe("3 hours ago");
    expect(postedAgo("2026-12-01T15:00:00Z", now)).toBe("yesterday");
    expect(postedAgo("2026-11-27T15:00:00Z", now)).toBe("5 days ago");
  });
  it("words a date that has no time by the day, not by hours since midnight", () => {
    expect(postedAgo("2026-12-02T00:00:00.000Z", now)).toBe("today");
    expect(postedAgo("2026-12-01T00:00:00Z", now)).toBe("yesterday");
    expect(postedAgo("2026-11-29T00:00:00Z", now)).toBe("3 days ago");
    expect(postedAgo("2026-10-01T00:00:00Z", now)).toBe("Oct 1, 2026");
  });
  it("gives nothing for a missing or unreadable date", () => {
    expect(postedAgo(null, now)).toBeNull();
    expect(postedAgo("not a date", now)).toBeNull();
  });
});

describe("tabs", () => {
  it("counts each listing in every tab it belongs to, and all of them under All", () => {
    const vendor = { ...job, id: "v", categories: ["dice", "vendor"] };
    const plain = { ...job, id: "p", categories: [] };
    expect(tabCounts([job, vendor, plain])).toEqual({ all: 3, employer: 0, linkedin: 1, indeed: 0, dice: 1, monster: 0, vendor: 1, government: 0, direct: 1 });
    expect(inTab(plain, "all")).toBe(true);
    expect(inTab(plain, "vendor")).toBe(false);
  });
});

describe("ordering listings", () => {
  const a = { ...job, id: "old-3", postedAt: "2026-11-28T00:00:00Z", matchedSkills: ["C#", "SQL", "Azure"] };
  const b = { ...job, id: "new-1", postedAt: "2026-12-02T00:00:00Z", matchedSkills: ["C#"] };
  const c = { ...job, id: "undated-2", postedAt: null, matchedSkills: ["C#", "SQL"] };
  const d = { ...job, id: "new-0", postedAt: "2026-12-02T00:00:00Z", matchedSkills: [] };

  it("puts the most recent on top, an undated one last, and breaks ties by skills", () => {
    expect(sortListings([a, d, c, b], "recent").map((j) => j.id)).toEqual(["new-1", "new-0", "old-3", "undated-2"]);
  });

  it("puts the best match for the skills on top, and breaks ties by date", () => {
    expect(sortListings([d, b, c, a], "skills").map((j) => j.id)).toEqual(["old-3", "undated-2", "new-1", "new-0"]);
  });

  it("counts a top strength twice when ordering by skills", () => {
    const two = { ...job, id: "two-plain", matchedSkills: ["Git", "Docker"] };
    const strong = { ...job, id: "two-strong", matchedSkills: ["C#", "SQL"], matchedTopStrengths: 2 };
    expect(sortListings([two, strong], "skills").map((j) => j.id)).toEqual(["two-strong", "two-plain"]);
  });

  it("leaves what it was given as it was", () => {
    const given = [a, b];
    sortListings(given, "recent");
    expect(given.map((j) => j.id)).toEqual(["old-3", "new-1"]);
  });
});

describe("handing a listing to the job form", () => {
  const store = () => {
    const kept = new Map<string, string>();
    return { kept, setItem: (k: string, v: string) => void kept.set(k, v), getItem: (k: string) => kept.get(k) ?? null, removeItem: (k: string) => void kept.delete(k) };
  };

  it("carries the title, the company and the description, cut to what the form accepts", () => {
    expect(toHandoff(job)).toEqual({ title: "Senior Backend Engineer", clientName: "Contoso Mutual", description: "Build services.", applyUrl: "https://jobs.example/apply/1", source: "LinkedIn" });
    const long = toHandoff({ ...job, title: "t".repeat(300), company: null, description: "d".repeat(30_000) });
    expect([long.title.length, long.clientName, long.description.length]).toEqual([200, "", 20_000]);
  });

  it("is taken once and then gone", () => {
    const s = store();
    leaveHandoff(job, s);
    expect(takeHandoff(s)).toEqual({ title: "Senior Backend Engineer", clientName: "Contoso Mutual", description: "Build services.", applyUrl: "https://jobs.example/apply/1", source: "LinkedIn" });
    expect(takeHandoff(s)).toBeNull();
  });

  it("drops a posting address left in the browser that is not an ordinary web address", () => {
    const s = store();
    s.setItem("careerstudio.job-handoff", JSON.stringify({ title: "T", clientName: "", description: "D", applyUrl: "javascript:alert(1)", source: "LinkedIn" }));
    expect(takeHandoff(s)).toEqual({ title: "T", clientName: "", description: "D", applyUrl: null, source: null });
  });

  it("ignores anything that is not a listing", () => {
    for (const bad of ["not json", "null", "[]", '{"title":5}', '{"title":"x"}']) {
      const s = store();
      s.setItem("careerstudio.job-handoff", bad);
      expect(takeHandoff(s)).toBeNull();
      expect(s.kept.size).toBe(0);
    }
  });
});

describe("postingOf", () => {
  it("keeps the posting's web address and where it was found, and the employer's own site in words", () => {
    expect(postingOf(job)).toEqual({ applyUrl: "https://jobs.example/apply/1", source: "LinkedIn" });
    expect(postingOf({ ...job, fromEmployer: true })).toEqual({ applyUrl: "https://jobs.example/apply/1", source: "the employer’s site" });
    expect(postingOf({ ...job, source: null })).toEqual({ applyUrl: "https://jobs.example/apply/1", source: null });
  });

  it("keeps nothing for an address that is not an ordinary web address or is too long", () => {
    for (const applyUrl of [null, "", "javascript:alert(1)", "data:text/html,x", "jobs.example/apply", `https://jobs.example/${"a".repeat(2000)}`])
      expect(postingOf({ ...job, applyUrl })).toEqual({ applyUrl: null, source: null });
  });
});

describe("savedJobFor", () => {
  it("finds the kept job a listing became by its title and employer, however they are capitalised", async () => {
    const { savedJobFor } = await import("./jobSearch");
    const saved = [
      { id: "1", title: "Backend Engineer", clientName: "Contoso" },
      { id: "2", title: "Backend Engineer", clientName: null },
    ];
    const listing = (title: string, company: string | null) => ({ title, company, description: "x" });
    expect(savedJobFor(listing("  backend engineer ", "CONTOSO"), saved)?.id).toBe("1");
    expect(savedJobFor(listing("Backend Engineer", null), saved)?.id).toBe("2");
    expect(savedJobFor(listing("Backend Engineer", "Fabrikam"), saved)).toBeNull();
    expect(savedJobFor(listing("Frontend Engineer", "Contoso"), saved)).toBeNull();
  });
});

describe("keepListing and keptListing", () => {
  const listing = { id: "x1", title: "Engineer", company: null, location: null, remote: false, postedAt: null, source: null, applyUrl: null, description: "Text", employmentType: null, salary: null, matchedSkills: [], matchedTopStrengths: 0, sources: [], categories: [] } as never;
  const store = () => {
    const m = new Map<string, string>();
    return { setItem: (k: string, v: string) => void m.set(k, v), getItem: (k: string) => m.get(k) ?? null };
  };
  it("gives the listing back for its own id, and every time", () => {
    const s = store();
    keepListing(listing, s);
    expect(keptListing("x1", s)?.title).toBe("Engineer");
    expect(keptListing("x1", s)?.title).toBe("Engineer");
  });
  it("gives nothing for another id or a damaged value", () => {
    const s = store();
    keepListing(listing, s);
    expect(keptListing("other", s)).toBeNull();
    s.setItem("careerstudio.job-listing", "{oops");
    expect(keptListing("x1", s)).toBeNull();
  });
});

describe("peek (the first lines of an opened free-try listing)", () => {
  it("returns a short description whole", () => {
    expect(peek("Build services in C#.")).toBe("Build services in C#.");
    expect(peek("x".repeat(PEEK))).toBe("x".repeat(PEEK));
  });

  it("cuts a long one at a word and marks the cut", () => {
    const text = "We are looking for a Senior Backend Engineer to build REST APIs with C# and ASP.NET Core, work with SQL Server and Docker, and mentor engineers on a payments team at Contoso Bank, a large mutual insurer in Chicago.";
    const out = peek(text);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(PEEK + 1);
    expect(text.startsWith(out.slice(0, -1))).toBe(true);
    expect(text[out.length - 1]).toBe(" "); // cut between words
  });

  it("cuts a long text with no spaces at the limit", () => {
    expect(peek("x".repeat(PEEK + 50))).toBe(`${"x".repeat(PEEK)}…`);
  });
});

describe("meaningNote", () => {
  it("says a job found by meaning is a similar role, in words only, and says nothing for any other", () => {
    expect(meaningNote({ foundByMeaning: true })).toBe("Similar role");
    expect(meaningNote({ foundByMeaning: false })).toBeNull();
    expect(meaningNote({})).toBeNull();
    // A job from an older answer, which has no such field, is shown as ever.
    expect(meaningNote(job)).toBeNull();
  });
});

describe("sortListings with similar roles", () => {
  const exact = (id: string, postedAt: string, skills = 0): JobListing => ({ ...job, id, postedAt, matchedSkills: Array(skills).fill("Go") });
  const similar = (id: string, postedAt: string, skills = 0): JobListing => ({ ...exact(id, postedAt, skills), foundByMeaning: true });

  it("keeps exact matches first in every order and similar roles after them in the order given", () => {
    const items = [similar("s1", "2026-12-20T00:00:00Z", 3), exact("e-old", "2026-11-01T00:00:00Z"), similar("s2", "2026-12-25T00:00:00Z", 5), exact("e-new", "2026-12-10T00:00:00Z", 1)];
    expect(sortListings(items, "recent").map((j) => j.id)).toEqual(["e-new", "e-old", "s1", "s2"]);
    expect(sortListings(items, "skills").map((j) => j.id)).toEqual(["e-new", "e-old", "s1", "s2"]);
  });
});

describe("what this tab keeps of a search", () => {
  const box = () => {
    const m = new Map<string, string>();
    return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } as Storage;
  };
  it("notes a listing set aside once, takes it back with undo, and starts afresh after a new search", () => {
    const s = box();
    noteAside("1", false, s);
    noteAside("1", false, s);
    noteAside("2", false, s);
    expect(listingsAside(s)).toEqual(["1", "2"]);
    noteAside("1", true, s);
    expect(listingsAside(s)).toEqual(["2"]);
    noteAside(null, false, s);
    expect(listingsAside(s)).toEqual([]);
    s.setItem("careerstudio:find-jobs-aside", "{broken");
    expect(listingsAside(s)).toEqual([]);
  });
  it("forgets only this app's keys", () => {
    const s = box();
    for (const k of ["careerstudio:find-jobs-last", "careerstudio.job-listing", "other"]) s.setItem(k, "x");
    clearTabMemory(s);
    expect([s.length, s.getItem("other")]).toEqual([1, "x"]);
  });
});
