// Helpers for the Sprint 02 flow audit: walks each path as a user would, and records every page's URL, headline and back arrows,
// then clicks the back arrow and records where it goes. Raw output goes to .squadwright/tmp/ux2/audit-<viewport>.json.
import type { Locator, Page } from "@playwright/test";
import * as fs from "node:fs";
import { headers, proposal } from "./ux";

export { headers };
const SHOTS = "../../.squadwright/sprints/sprint-04b/shots/audit";
const OUT = "../../.squadwright/tmp/ux4b";

export type Mark = { flow: string; step: string; url: string; h1: string; backs: { label: string; href: string | null }[]; clicks: number; keys: number; pages: number; note?: string };

export class Audit {
  marks: Mark[] = [];
  clicks = 0;
  keys = 0;
  pages = 0;
  n = 0;
  vp: string;
  constructor(public page: Page, public flow: string) {
    this.vp = page.viewportSize()!.width >= 1000 ? "desktop" : "mobile";
  }
  /** One action a person does: a tap or click. */
  async click(l: Locator, label: string) {
    this.clicks++;
    await l.first().click({ timeout: 10_000 });
    this.note(label);
  }
  async type(l: Locator, text: string) {
    this.keys += text.length;
    await l.first().fill(text);
  }
  private last = "";
  note(s: string) { this.last = s; }
  async mark(step: string, note?: string) {
    const p = this.page;
    await p.waitForTimeout(900);
    const info = await p.evaluate(() => {
      const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
      const backs = [...document.querySelectorAll("main .back-link, [data-testid$='-back']")].filter(vis).map((e) => ({ label: e.getAttribute("title") || e.textContent?.trim().replace(/\s+/g, " ") || "", href: e.getAttribute("href") }));
      for (const b of [...document.querySelectorAll("main button")].filter(vis)) if (/^\s*(✕\s*)?Back to /.test(b.textContent ?? "") && !b.matches(".back-link,[data-testid$='-back']")) backs.push({ label: (b.textContent ?? "").trim(), href: null });
      return { h1: document.querySelector("main h1")?.textContent?.trim() ?? "", backs };
    });
    this.n++;
    this.marks.push({ flow: this.flow, step, url: p.url().replace(/^https?:\/\/[^/]+/, ""), h1: info.h1, backs: info.backs, clicks: this.clicks, keys: this.keys, pages: this.pages, note });
    await p.screenshot({ path: `${SHOTS}/${this.vp}-${this.flow}-${String(this.n).padStart(2, "0")}-${step.replace(/\W+/g, "-").toLowerCase().slice(0, 40)}.png` });
  }
  /** A page change counted for the flow (navigation by link, not a tab or a panel). */
  navigated() { this.pages++; }
  /** Clicks the first back arrow on the page and records where it lands. Does not count towards the flow. */
  async backArrow(step: string): Promise<string> {
    const p = this.page;
    const before = p.url();
    const arrow = p.locator("main .back-link, [data-testid$='-back']").first();
    if (!(await arrow.isVisible().catch(() => false))) { this.marks.push({ flow: this.flow, step: `${step} (no back arrow)`, url: before.replace(/^https?:\/\/[^/]+/, ""), h1: "", backs: [], clicks: this.clicks, keys: this.keys, pages: this.pages }); return "none"; }
    await arrow.click({ timeout: 8000 });
    await p.waitForTimeout(1000);
    const after = p.url().replace(/^https?:\/\/[^/]+/, "");
    this.marks.push({ flow: this.flow, step: `BACK ARROW from ${step}`, url: after, h1: (await p.locator("main h1").first().textContent().catch(() => "")) ?? "", backs: [], clicks: this.clicks, keys: this.keys, pages: this.pages, note: `from ${before.replace(/^https?:\/\/[^/]+/, "")}` });
    return after;
  }
  /** The browser's own Back button. */
  async browserBack(step: string): Promise<string> {
    const before = this.page.url();
    await this.page.goBack({ waitUntil: "domcontentloaded" }).catch(() => undefined);
    await this.page.waitForTimeout(1000);
    const after = this.page.url().replace(/^https?:\/\/[^/]+/, "");
    this.marks.push({ flow: this.flow, step: `BROWSER BACK from ${step}`, url: after, h1: (await this.page.locator("main h1").first().textContent().catch(() => "")) ?? "", backs: [], clicks: this.clicks, keys: this.keys, pages: this.pages, note: `from ${before.replace(/^https?:\/\/[^/]+/, "")}` });
    return after;
  }
  async step(name: string, fn: () => Promise<void>) {
    try { await fn(); this.save(); } catch (e) {
      const msg = String((e as Error).message).split("\n")[0]!.slice(0, 160);
      this.marks.push({ flow: this.flow, step: `ERROR in ${name}`, url: this.page.url().replace(/^https?:\/\/[^/]+/, ""), h1: "", backs: [], clicks: this.clicks, keys: this.keys, pages: this.pages, note: msg });
      await this.page.screenshot({ path: `${SHOTS}/${this.vp}-${this.flow}-ERR-${name.replace(/\W+/g, "-").slice(0, 30)}.png` }).catch(() => undefined);
      this.save();
    }
  }
  save() {
    fs.mkdirSync(OUT, { recursive: true });
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.writeFileSync(`${OUT}/audit-${this.vp}-${this.flow}.json`, JSON.stringify(this.marks, null, 1));
  }
}

/** Tailoring stand-in that makes a REAL tailored resume on apply (so the resume pages open), keeping each change's decision. */
export async function standInRealTailoring(page: Page, opts: { alreadyProposed?: boolean } = {}) {
  const state = new Map<string, { proposed: boolean; applied: { resumeId: string; accepted: string[] } | null }>();
  const content = (extra: boolean) => ({
    schemaVersion: 1,
    contact: { fullName: "Avery Example", email: "avery@example.test", phone: "", location: "Chicago, IL", linkedin: "", portfolio: "" },
    sections: [
      { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [{ id: "ent_sk", fields: { name: "Technologies" }, bullets: ["C#", "SQL Server", "Docker"].map((text, i) => ({ id: `b${i}`, text })) }] },
      { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [{ id: "ent_1", fields: { employer: "Northwind", title: "Lead Engineer" }, bullets: [{ id: "x1", text: extra ? "Coached and mentored 5 engineers on backend design." : "Mentored 5 engineers." }] }] },
    ],
  });
  await page.route("**/api/v1/positions/*/tailoring**", async (r) => {
    const url = new URL(r.request().url());
    const id = url.pathname.split("/")[4]!;
    const s = state.get(id) ?? { proposed: opts.alreadyProposed === true, applied: null };
    state.set(id, s);
    const m = r.request().method();
    const withDecisions = () => {
      const p = proposal();
      if (!s.applied) return p;
      return { ...p, status: "applied", tailoredResume: { id: s.applied.resumeId, name: "Tailored resume" }, changes: p.changes.map((c) => ({ ...c, decision: s.applied!.accepted.includes(c.id) ? "accepted" : "rejected" })) };
    };
    if (m === "GET") return r.fulfill({ json: { tailoring: s.proposed ? withDecisions() : null, aiEnabled: true } });
    if (url.pathname.endsWith("/apply")) {
      const accepted = (r.request().postDataJSON() as { accepted: string[] }).accepted;
      const made = await page.request.post("/api/v1/resumes", { headers, data: { name: `Tailored resume ${Date.now().toString(36)}`, title: "Senior Backend Engineer", content: content(accepted.includes("chg_1")), design: null } });
      const body = (await made.json()) as { id: string; name: string };
      s.applied = { resumeId: body.id, accepted };
      return r.fulfill({ json: withDecisions() });
    }
    s.proposed = true; s.applied = null;
    return r.fulfill({ json: proposal() });
  });
}

export const MAIL_LEAD = (over: Record<string, unknown> = {}) => ({
  id: "00000000-0000-7000-8000-00000000e001", source: "gmail", fromName: "Dana Lee", fromAddress: "dana@fabrikam-staffing.example", subject: "Urgent requirement - Platform Engineer | Austin, TX",
  receivedAt: new Date().toISOString(), title: "Platform Engineer", company: "Fabrikam Robotics", location: "Austin, TX (hybrid)", terms: "Duration: 12 months",
  status: "new", positionId: null, method: "ai", matchedSkills: ["C#", "Docker"], topStrengthsNamed: 1, preparedAt: null, hasDraft: false, prepNotes: [], ...over,
});

/** Job emails stand-in: Gmail connected (so the page shows its Check button and Promotions switch); "Add to My jobs" lands on a real kept job. */
export async function standInMail(page: Page, positionId: string) {
  const lead = MAIL_LEAD();
  const status = { forwardAddress: "abcdefghijklmnop@in.example.test", forwardConfirm: null, gmail: { available: true, connected: true, address: "avery@example.test", checkedAt: new Date().toISOString(), problem: null, canDraft: true, includePromotions: false }, auto: { on: false, minTopStrengths: 1 }, digest: { on: false, hour: 8, timeZone: "UTC" }, canEmail: true, newCount: 1, readByAi: true };
  await page.route("**/api/v1/mail**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace("/api/v1/mail", "") || "/";
    const method = req.method();
    if (method === "GET" && path === "/") return route.fulfill({ json: status });
    if (method === "GET" && path === "/leads") return route.fulfill({ json: { items: [lead] } });
    if (method === "GET" && path.startsWith("/leads/")) return route.fulfill({ json: { ...lead, description: "Hi Avery,\n\nWe have an opening with our client.\nMust have 8+ years of C#." } });
    if (method === "POST" && path.endsWith("/add")) return route.fulfill({ json: Object.assign(lead, { status: "added", positionId }) });
    if (method === "POST" && path.endsWith("/prepare")) return route.fulfill({ json: Object.assign(lead, { status: "added", positionId, preparedAt: new Date().toISOString(), hasDraft: true, prepNotes: ["Fill in before sending: your hourly rate."] }) });
    if (method === "PUT" && path === "/gmail/promotions") { (status.gmail as { includePromotions: boolean }).includePromotions = (req.postDataJSON() as { on: boolean }).on; return route.fulfill({ json: status }); }
    if (method === "POST" && path === "/check") return route.fulfill({ json: { checked: 7, found: 1 } });
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ status: 404, code: "not_found", title: "Not found", detail: "Not found." }) });
  });
}

/** "Tailor my resume" in one step (POST /positions/from-listing): makes the REAL job from the listing and answers as the API does when a proposal was made. */
export async function standInOneStep(page: Page) {
  await page.route("**/api/v1/positions/from-listing", async (route) => {
    const b = route.request().postDataJSON() as { title: string; clientName?: string | null; description: string; applyUrl?: string | null; source?: string | null };
    const made = await page.request.post("/api/v1/positions", { headers, data: { title: b.title, clientName: b.clientName ?? null, description: b.description, applyUrl: b.applyUrl ?? null, source: b.source ?? null } });
    const position = (await made.json()) as { id: string };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ positionId: position.id, created: true, position, tailoring: { id: "t" }, tailoringError: null }) });
  });
}

/** The job as the API gives it when it came from an email: the position and its reply carry the email, and the reply is stored with its draft. */
export async function standInEmailJobPage(page: Page, id: string) {
  const email = { leadId: "00000000-0000-7000-8000-00000000e001", fromName: "Dana Lee", fromAddress: "dana@fabrikam.example", replyTo: null, subject: "Platform Engineer at Fabrikam", receivedAt: new Date().toISOString(), body: "Hi Avery, we have a Platform Engineer role. Are you available for a call this week? What is your expected rate?", hasDraft: true, preparedAt: new Date().toISOString() };
  const reply = { subject: "Re: Platform Engineer at Fabrikam", body: "Hello Dana,\n\nThank you. I am available this week. My expected rate is [your expected rate].\n\nBest regards,\nAvery", to: "dana@fabrikam.example", toFill: ["your expected rate"], warnings: [], method: "basic", model: null, createdAt: new Date().toISOString(), resumeId: "00000000-0000-7000-8000-00000000f001", resumeName: "Avery Example, tailored for Fabrikam" };
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(new RegExp(`/api/v1/positions/${id}$`), async (route) => {
    const real = await route.fetch();
    await route.fulfill({ response: real, json: { ...(await real.json()), sourceEmail: email } });
  });
  await page.route(`**/api/v1/positions/${id}/reply`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ recruiterEmail: null, reply, sourceEmail: email })) : route.fallback()));
  await page.route(`**/api/v1/positions/${id}/tailoring`, (route) => (route.request().method() === "GET" ? route.fulfill(json({ tailoring: { id: "00000000-0000-7000-8000-00000000f100", status: "applied", method: "basic", model: null, createdAt: new Date().toISOString(), changes: [], droppedCount: 0, tailoredResume: { id: "00000000-0000-7000-8000-00000000f001", name: "Avery Example, tailored for Fabrikam" }, warnings: [] }, aiEnabled: false })) : route.fallback()));
}

/**
 * Sprint 04b: the send-preview and the send of a reply, stood in for with the same shapes as e2e/send-reply.spec.ts. With sending on the preview says
 * canSend and the send is answered "sent" by a fake sender (nothing can reach Gmail); with sending off the preview carries the blocker `sending_off`, as
 * the host answers when sending is not switched on. Every POST to /reply/send is recorded.
 */
export async function standInSend(page: Page, id: string, sendingOn: boolean, over: object = {}) {
  const posts: unknown[] = [];
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const preview = { to: "dana@fabrikam.example", from: "avery@example.test", subject: "Re: Platform Engineer at Fabrikam", body: "Hello Dana,\n\nThank you. I am available this week.\n\nBest regards,\nAvery", attachmentName: "Avery-Example-Fabrikam.docx", warnings: [], replyToCheck: null, canSend: true, blocker: null, blockerMessage: null, previewToken: "tok-ux", unresolved: null, replySent: null, earlierSends: [], draftMayRemain: false };
  await page.route(`**/api/v1/positions/${id}/reply/send-preview`, (route) => route.fulfill(json(sendingOn ? { ...preview, ...over } : { ...preview, canSend: false, blocker: "sending_off", blockerMessage: "Sending is not switched on.", previewToken: null })));
  await page.route(`**/api/v1/positions/${id}/reply/send`, (route) => {
    const b = route.request().postDataJSON() as { clientKey: string };
    posts.push(b);
    return route.fulfill(json({ status: "sent", to: preview.to, subject: preview.subject, attachmentName: preview.attachmentName, sentAt: new Date().toISOString(), clientKey: b.clientKey }));
  });
  return posts;
}
