import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError, api, parseProblem, request } from "./api";

function mockFetch(impl: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const spy = vi.fn(impl);
  vi.stubGlobal("fetch", spy);
  return spy;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/problem+json", ...headers } });

afterEach(() => vi.unstubAllGlobals());

describe("request", () => {
  it("sends the CSRF guard header on unsafe methods only", async () => {
    const spy = mockFetch(() => json(200, {}));
    await request("GET", "/resumes");
    await request("POST", "/resumes", { body: { name: "x" }, idempotencyKey: "k1" });

    const get = spy.mock.calls[0]![1].headers as Record<string, string>;
    const post = spy.mock.calls[1]![1].headers as Record<string, string>;
    expect(get["X-CareerStudio-Client"]).toBeUndefined();
    expect(post["X-CareerStudio-Client"]).toBe("web");
    expect(post["Idempotency-Key"]).toBe("k1");
    expect(post["Content-Type"]).toBe("application/json");
  });

  it("returns data with the ETag and passes If-Match", async () => {
    const spy = mockFetch(() => json(200, { revisionNo: 2 }, { etag: '"abc"' }));
    const result = await api.saveResume("id1", { name: "n", content: {} as never, design: {} as never }, '"old"');
    expect(result.etag).toBe('"abc"');
    expect(result.data.revisionNo).toBe(2);
    expect((spy.mock.calls[0]![1].headers as Record<string, string>)["If-Match"]).toBe('"old"');
  });

  it("maps problem responses to ApiError with field errors", async () => {
    mockFetch(() => json(422, { code: "validation_failed", detail: "Invalid.", errors: { name: ["Enter a name."] }, traceId: "t1" }));
    const error = await request("POST", "/resumes", { body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, code: "validation_failed", errors: { name: ["Enter a name."] }, traceId: "t1" });
  });

  it("treats a stale ETag as an ApiError the caller can branch on", async () => {
    mockFetch(() => json(412, { code: "stale_etag", detail: "Changed elsewhere." }));
    await expect(request("PUT", "/resumes/1", { body: {}, ifMatch: '"x"' })).rejects.toMatchObject({ status: 412, code: "stale_etag" });
  });

  it("maps fetch failures and non-JSON gateway errors to NetworkError", async () => {
    mockFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    await expect(request("GET", "/resumes")).rejects.toBeInstanceOf(NetworkError);

    mockFetch(() => new Response("Bad gateway", { status: 502, headers: { "content-type": "text/plain" } }));
    await expect(request("GET", "/resumes")).rejects.toBeInstanceOf(NetworkError);
  });

  it("lets aborts propagate untouched", async () => {
    mockFetch(() => Promise.reject(new DOMException("Aborted", "AbortError")));
    await expect(request("GET", "/resumes")).rejects.toMatchObject({ name: "AbortError" });
  });

  it("handles 204 without a body", async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    expect((await api.deleteResume("1")).status).toBe(204);
  });
});

describe("parseProblem", () => {
  it("never throws on unexpected shapes", () => {
    expect(parseProblem(500, null)).toMatchObject({ status: 500, code: "unexpected_error" });
    expect(parseProblem(400, "text").message).toBe("That could not be understood. Copy anything you typed, then reload the page and try again.");
    expect(parseProblem(500, null).message).toBe(
      "Career Studio could not finish that. Wait a minute, then try again. If it keeps happening, copy anything you typed, then reload the page.",
    );
  });
  it("gives a status word with no detail words a person can act on", () => {
    expect(parseProblem(403, { title: "Forbidden" }).message).toBe("You cannot do that. If you think you should be able to, sign out and sign in again.");
    expect(parseProblem(404, { title: "Not Found" }).message).toBe("That could not be found. It may have been deleted. Go back and open it again.");
    expect(parseProblem(405, { title: "Method Not Allowed" }).message).toBe(parseProblem(415, {}).message);
  });
  it("keeps the server's own words when it sends them", () => {
    expect(parseProblem(409, { detail: "That name is taken. Choose another." }).message).toBe("That name is taken. Choose another.");
  });
});
