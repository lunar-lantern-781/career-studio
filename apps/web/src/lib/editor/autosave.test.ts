import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../api";
import { Autosaver, type SaveState } from "./autosave";

type Save = (doc: string, etag: string, signal: AbortSignal) => Promise<{ etag: string; result: string }>;

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

function setup(save: Save) {
  const states: SaveState[] = [];
  const saved: string[] = [];
  const spy = vi.fn(save);
  const autosaver = new Autosaver<string, string>("e0", {
    save: spy,
    onState: (s) => states.push(s),
    onSaved: (_r, doc) => saved.push(doc),
    delayMs: 800,
    retryBaseMs: 2000,
    retryMaxMs: 8000,
  });
  return { autosaver, states, saved, spy, statuses: () => states.map((s) => s.status) };
}

const ok = (n = { i: 0 }): Save => async () => ({ etag: `e${++n.i}`, result: "ok" });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Autosaver", () => {
  it("saves once after 800 ms of idle, sending the latest snapshot", async () => {
    const t = setup(ok());
    t.autosaver.change("a");
    await vi.advanceTimersByTimeAsync(500);
    t.autosaver.change("ab");
    await vi.advanceTimersByTimeAsync(799);
    expect(t.spy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(t.spy).toHaveBeenCalledTimes(1);
    expect(t.spy.mock.calls[0]!.slice(0, 2)).toEqual(["ab", "e0"]);
    expect(t.statuses()).toEqual(["dirty", "dirty", "saving", "saved"]);
    expect(t.autosaver.currentEtag).toBe("e1");
    expect(t.autosaver.hasUnsaved).toBe(false);
  });

  it("flush saves immediately and is a no-op when clean", async () => {
    const t = setup(ok());
    t.autosaver.flush();
    expect(t.spy).not.toHaveBeenCalled();
    t.autosaver.change("a");
    t.autosaver.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.spy).toHaveBeenCalledTimes(1);
    expect(t.autosaver.status).toBe("saved");
  });

  it("never runs two saves at once; edits made while saving go out next with the new ETag", async () => {
    const first = deferred<{ etag: string; result: string }>();
    let call = 0;
    const t = setup(() => (++call === 1 ? first.promise : Promise.resolve({ etag: "e2", result: "ok" })));

    t.autosaver.change("a");
    await vi.advanceTimersByTimeAsync(800);
    t.autosaver.change("ab");
    await vi.advanceTimersByTimeAsync(5000); // timer fires during the in-flight save
    expect(t.spy).toHaveBeenCalledTimes(1);
    expect(t.autosaver.status).toBe("saving");

    first.resolve({ etag: "e1", result: "ok" });
    await vi.advanceTimersByTimeAsync(0);
    expect(t.autosaver.status).toBe("dirty"); // not "saved": "ab" is still unsent
    await vi.advanceTimersByTimeAsync(800);

    expect(t.spy).toHaveBeenCalledTimes(2);
    expect(t.spy.mock.calls[1]!.slice(0, 2)).toEqual(["ab", "e1"]);
    expect(t.autosaver.status).toBe("saved");
    expect(t.saved).toEqual(["a", "ab"]);
  });

  it("flush during a save triggers the follow-up immediately", async () => {
    const first = deferred<{ etag: string; result: string }>();
    let call = 0;
    const t = setup(() => (++call === 1 ? first.promise : Promise.resolve({ etag: "e2", result: "ok" })));
    t.autosaver.change("a");
    t.autosaver.flush();
    t.autosaver.change("ab");
    t.autosaver.flush();
    first.resolve({ etag: "e1", result: "ok" });
    await vi.advanceTimersByTimeAsync(0);
    expect(t.spy).toHaveBeenCalledTimes(2);
  });

  it("network failure: never reports saved, keeps the draft and retries with backoff", async () => {
    let online = false;
    const t = setup(async () => {
      if (!online) throw new NetworkError();
      return { etag: "e1", result: "ok" };
    });

    t.autosaver.change("draft");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.autosaver.status).toBe("offline");
    expect(t.autosaver.hasUnsaved).toBe(true);

    await vi.advanceTimersByTimeAsync(2000); // retry 1
    await vi.advanceTimersByTimeAsync(4000); // retry 2
    expect(t.spy).toHaveBeenCalledTimes(3);
    expect(t.statuses()).not.toContain("saved");

    online = true;
    await vi.advanceTimersByTimeAsync(8000); // retry 3 (capped backoff)
    expect(t.autosaver.status).toBe("saved");
    expect(t.spy.mock.calls.at(-1)![0]).toBe("draft");
    expect(t.saved).toEqual(["draft"]);
  });

  it("offline: a newer edit replaces the retried snapshot, and flush retries now", async () => {
    let online = false;
    const t = setup(async () => {
      if (!online) throw new ApiError(503, "service_unavailable", "down");
      return { etag: "e1", result: "ok" };
    });
    t.autosaver.change("v1");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.autosaver.status).toBe("offline");

    t.autosaver.change("v2");
    online = true;
    t.autosaver.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.spy.mock.calls.at(-1)![0]).toBe("v2");
    expect(t.autosaver.status).toBe("saved");
  });

  it("stale ETag: stops autosaving, keeps local edits, and does not retry", async () => {
    const t = setup(async () => {
      throw new ApiError(412, "stale_etag", "changed elsewhere");
    });
    t.autosaver.change("mine");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.autosaver.status).toBe("conflict");

    t.autosaver.change("mine + more");
    t.autosaver.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.spy).toHaveBeenCalledTimes(1); // never silently overwrites
    expect(t.autosaver.status).toBe("conflict");
    expect(t.autosaver.hasUnsaved).toBe(true);
  });

  it("reset adopts the reloaded ETag and resumes autosaving", async () => {
    let fail = true;
    const t = setup(async (_doc, etag) => {
      if (fail) throw new ApiError(412, "stale_etag", "x");
      return { etag: etag + "+", result: "ok" };
    });
    t.autosaver.change("mine");
    await vi.advanceTimersByTimeAsync(800);
    fail = false;
    t.autosaver.reset("server-etag");
    expect(t.autosaver.status).toBe("saved");
    expect(t.autosaver.hasUnsaved).toBe(false);

    t.autosaver.change("fresh");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.spy.mock.calls.at(-1)!.slice(0, 2)).toEqual(["fresh", "server-etag"]);
  });

  it("validation rejection: shows the server message and waits for the next edit", async () => {
    let valid = false;
    const t = setup(async () => {
      if (!valid) throw new ApiError(422, "validation_failed", "One or more values are invalid.");
      return { etag: "e1", result: "ok" };
    });
    t.autosaver.change("bad");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.states.at(-1)).toEqual({ status: "error", message: "One or more values are invalid." });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.spy).toHaveBeenCalledTimes(1);

    valid = true;
    t.autosaver.change("fixed");
    await vi.advanceTimersByTimeAsync(800);
    expect(t.autosaver.status).toBe("saved");
  });

  it("dispose cancels pending work", async () => {
    const t = setup(ok());
    t.autosaver.change("a");
    t.autosaver.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.spy).not.toHaveBeenCalled();
  });
});
