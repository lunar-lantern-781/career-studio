import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { latestSearch, matchParts, stepActive, worthSearching, type Suggestion } from "./suggest";

describe("worthSearching", () => {
  it("needs two characters that are not spaces", () => {
    expect(worthSearching("")).toBe(false);
    expect(worthSearching(" a ")).toBe(false);
    expect(worthSearching("MI")).toBe(true);
    expect(worthSearching("  mit ")).toBe(true);
  });
});

describe("stepActive", () => {
  it("wraps round and goes to the last option on Up from nothing", () => {
    expect(stepActive(-1, 1, 3)).toBe(0);
    expect(stepActive(-1, -1, 3)).toBe(2);
    expect(stepActive(2, 1, 3)).toBe(0);
    expect(stepActive(0, -1, 3)).toBe(2);
    expect(stepActive(0, 1, 0)).toBe(-1);
  });
});

describe("matchParts", () => {
  it("marks the words that were typed, at the start of a word, ignoring case and accents", () => {
    expect(matchParts("Université de Montréal", "unive mont")).toEqual([
      { text: "Unive", hit: true },
      { text: "rsité de ", hit: false },
      { text: "Mont", hit: true },
      { text: "réal", hit: false },
    ]);
  });
  it("shows the text plainly when nothing useful was typed", () => {
    expect(matchParts("MIT", "m")).toEqual([{ text: "MIT", hit: false }]);
    expect(matchParts("", "mit")).toEqual([]);
  });
});

describe("latestSearch", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const items = (name: string): Suggestion[] => [{ name }];

  it("waits for a pause in typing and asks once", async () => {
    const run = vi.fn(async (q: string) => items(q));
    const onAnswer = vi.fn();
    const s = latestSearch(run, { onAnswer, onFail: vi.fn() }, 200);
    s.ask("mi");
    vi.advanceTimersByTime(100);
    s.ask("mit");
    vi.advanceTimersByTime(199);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith("mit", items("mit"));
  });

  it("does not ask for text that is too short, and drops a waiting question", async () => {
    const run = vi.fn(async () => []);
    const s = latestSearch(run, { onAnswer: vi.fn(), onFail: vi.fn() }, 50);
    s.ask("m");
    s.ask("mit");
    s.ask("m");
    await vi.advanceTimersByTimeAsync(500);
    expect(run).not.toHaveBeenCalled();
  });

  it("aborts the old request and never lets a late answer replace a newer one", async () => {
    const resolvers: Record<string, (v: Suggestion[]) => void> = {};
    const signals: Record<string, AbortSignal> = {};
    const run = (q: string, signal: AbortSignal) =>
      new Promise<Suggestion[]>((resolve) => {
        resolvers[q] = resolve;
        signals[q] = signal;
      });
    const onAnswer = vi.fn();
    const s = latestSearch(run, { onAnswer, onFail: vi.fn() }, 10);
    s.ask("har");
    await vi.advanceTimersByTimeAsync(10);
    s.ask("harv");
    expect(signals.har!.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(10);
    resolvers.harv!(items("Harvard University"));
    await vi.advanceTimersByTimeAsync(0);
    resolvers.har!(items("Harrisburg University")); // the slow, older answer arrives last
    await vi.advanceTimersByTimeAsync(0);
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith("harv", items("Harvard University"));
  });

  it("reports a failure quietly, and not for a request that was cancelled", async () => {
    const onFail = vi.fn();
    const onAnswer = vi.fn();
    const s = latestSearch(() => Promise.reject(new Error("offline")), { onAnswer, onFail }, 10);
    s.ask("mit");
    await vi.advanceTimersByTimeAsync(10);
    expect(onFail).toHaveBeenCalledWith("mit");

    const failLater = latestSearch(() => new Promise<Suggestion[]>((_, reject) => setTimeout(() => reject(new Error("x")), 50)), { onAnswer, onFail }, 10);
    onFail.mockClear();
    failLater.ask("mit");
    await vi.advanceTimersByTimeAsync(10);
    failLater.cancel();
    await vi.advanceTimersByTimeAsync(100);
    expect(onFail).not.toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalled();
  });
});
