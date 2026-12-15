import { expect, test as setup } from "@playwright/test";
import { headers } from "./ux";

// A fictional account for the Sprint 02 run: base resume, a profile with skills, and three jobs. Made once, signed in to afterwards.
const SIGNED_IN = "../../.squadwright/tmp/ux2/auth.json";
const ACCOUNT = { email: "avery.ux2@example.test", password: "Correct-horse-9" };
const DESCRIPTION =
  "We are looking for a Senior Backend Engineer to build REST APIs with C# and ASP.NET Core, work with SQL Server and Docker, and mentor engineers on a payments team at Contoso Bank.";
setup("sign in as the sprint 02 account", async ({ request }) => {
  let r = await request.post("/api/v1/auth/register", { headers, data: ACCOUNT });
  if (r.status() === 409) r = await request.post("/api/v1/auth/sign-in", { headers, data: ACCOUNT });
  expect(r.status()).toBe(200);
  const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
  const content = {
    schemaVersion: 1,
    contact: { fullName: "Avery Example", email: "avery@example.test", phone: "", location: "Chicago, IL", linkedin: "", portfolio: "" },
    sections: [
      { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["Docker", "C#", "SQL Server", "ASP.NET Core"])] },
      { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Mentored 5 engineers.", "Rebuilt the payments ledger."])] },
    ],
  };
  expect((await request.post("/api/v1/profile/base-resume", { headers, data: { content } })).status()).toBe(200);
  const prof = await request.get("/api/v1/profile", { headers });
  const etag = prof.headers()["etag"] ?? "";
  const put = await request.put("/api/v1/profile", { headers: { ...headers, "If-Match": etag }, data: { fullName: "Avery Example", currentTitle: "Lead Engineer", targetRole: "Senior Backend Engineer", skills: [{ name: "C#", level: "advanced" }, { name: "Docker", level: "advanced" }, { name: "SQL Server", level: "intermediate" }], links: { linkedin: "", github: "", portfolio: "", website: "" } } });
  expect(put.ok(), await put.text()).toBeTruthy();
  const existing = (await (await request.get("/api/v1/positions", { headers })).json()) as { items?: { title: string }[] };
  const have = (existing.items ?? []).map((p) => p.title);
  for (const [title, client, url, src] of ([["Senior Backend Engineer", "Contoso Mutual", "https://jobs.example/apply/s1", "LinkedIn"], ["Platform Engineer", "Fabrikam Robotics", "https://jobs.example/apply/s2", "Indeed"], ["Data Engineer", "Northwind Traders", "https://jobs.example/apply/s3", "Company site"]] as const))
    if (!have.includes(title)) expect((await request.post("/api/v1/positions", { headers, data: { title, clientName: client, description: DESCRIPTION, applyUrl: url, source: src } })).status()).toBe(201);
  await request.storageState({ path: SIGNED_IN });
});
