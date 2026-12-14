import { expect, test as setup } from "@playwright/test";
import { headers } from "./ux";

// A fictional account for the baseline run; made once, signed in to afterwards.
const SIGNED_IN = ".squadwright/tmp/ux/auth.json";
const ACCOUNT = { email: "avery.ux@example.test", password: "Correct-horse-9" };
setup("sign in as the baseline account", async ({ request }) => {
  let r = await request.post("/api/v1/auth/register", { headers, data: ACCOUNT });
  if (r.status() === 409) r = await request.post("/api/v1/auth/sign-in", { headers, data: ACCOUNT });
  expect(r.status()).toBe(200);
  // The account has a base resume, as a returning user does (the AI reader that would make one is blanked here).
  const entry = (id: string, fields: Record<string, string>, bullets: string[]) => ({ id, fields, bullets: bullets.map((text, i) => ({ id: `${id}_b${i}`, text })) });
  const content = {
    schemaVersion: 1,
    contact: { fullName: "Avery Example", email: "avery@example.test", phone: "", location: "Chicago, IL", linkedin: "", portfolio: "" },
    sections: [
      { id: "sec_sk", type: "skills", title: "Skills", visible: true, entries: [entry("ent_sk", { name: "Technologies" }, ["Docker", "C#", "SQL Server", "ASP.NET Core"])] },
      { id: "sec_exp", type: "experience", title: "Experience", visible: true, entries: [entry("ent_1", { employer: "Northwind", title: "Lead Engineer" }, ["Mentored 5 engineers."])] },
    ],
  };
  const base = await request.post("/api/v1/profile/base-resume", { headers, data: { content } });
  expect(base.status()).toBe(200);
  await request.storageState({ path: SIGNED_IN });
});
