import { expect } from "@playwright/test";
import { headers, rec, test } from "./ux";
import { PATH } from "../routes";
import { toMe } from "./nav";

// Journey 5: Network -> Find recruiters (search answered by a stand-in) -> save a recruiter -> write a message.
test("network", async ({ page, request }) => {
  const r = rec(page, "network");
  const clear = async () => {
    const items = ((await (await request.get("/api/v1/network/contacts", { headers })).json()) as { items: { id: string }[] }).items;
    for (const c of items) await request.delete(`/api/v1/network/contacts/${c.id}`, { headers });
  };
  await clear();
  // The employer-published recruiter is made up; saving it is answered with a real (fictional) contact kept for the account.
  const saved = (await (await request.post("/api/v1/network/contacts", { headers, data: { name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: "dana@fabrikam.example" } })).json()) as { id: string };
  await clear(); // the real contact is re-made on save below, so the list starts empty
  let contact: unknown = null;
  const published = (id: string, name: string | null) => ({
    id, name, title: name ? "Recruiter" : "Recruiting team", company: "Fabrikam Robotics", kind: name ? "job_contact" : "company_recruiter", email: name ? null : "careers@fabrikam.example", phone: null,
    profileUrl: null, location: "Austin, TX", industry: "Manufacturing", specialization: "Engineering", source: "posting", sourceUrl: "https://careers.example/fabrikam/1",
    firstSeenAt: new Date().toISOString(), lastVerifiedAt: new Date().toISOString(), openJobs: 2, savedId: null,
  });
  await page.route("**/api/v1/network/search?**", (route) => route.fulfill({ json: { contacts: [{ ...published("c1", "Dana Lee"), savedId: contact ? "s1" : null }, published("c2", null)], total: 2, fromEmail: [], search: [{ label: "Recruiters on LinkedIn", url: "https://www.linkedin.com/search/results/people/?keywords=recruiter%20Fabrikam" }], industries: ["Manufacturing", "Technology"] } }));
  await page.route("**/api/v1/network/contacts/save", async (route) => {
    contact = await (await request.post("/api/v1/network/contacts", { headers, data: { name: "Dana Lee", title: "Recruiter", company: "Fabrikam Robotics", kind: "job_contact", email: "dana@fabrikam.example" } })).json();
    await route.fulfill({ json: contact });
  });
  void saved;
  try {
    await r.run(async () => {
      await page.goto(PATH.today);
      await r.screen("Home (signed in)", page.getByRole("button", { name: "Your account" }).or(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: /^Me\b/ })).first());
      await toMe(r, page, PATH.people, "People");
      await expect(page.getByRole("heading", { level: 1, name: "Network" })).toBeVisible();
      await r.screen("Network (Contacts)", page.getByRole("tab", { name: "Find recruiters" }));
      await r.click(page.getByRole("tab", { name: "Find recruiters" }), "tab Find recruiters");
      const find = page.getByRole("tabpanel", { name: "Find recruiters" });
      await r.screen("Find recruiters", find.getByLabel("Company"), find.getByRole("button", { name: "Search" }));
      await r.type(find.getByLabel("Company"), "Fabrikam", "company");
      await r.type(find.getByLabel("Role they hire for"), "Robotics Engineer", "role they hire for");
      await r.click(find.getByRole("button", { name: "Search" }), "Search");
      const results = find.getByRole("list", { name: "Recruiters named by employers" }).getByRole("listitem");
      await expect(results).toHaveCount(2);
      await r.screen("Recruiter results", results.nth(0).getByRole("button", { name: "Save Dana Lee" }));
      await r.click(results.nth(0).getByRole("button", { name: "Save Dana Lee" }), "Save Dana Lee");
      await expect(results.nth(0).getByText("Saved")).toBeVisible();
      await r.click(page.getByRole("tab", { name: /^Contacts/ }), "tab Contacts");
      await r.screen("Contacts after saving (contact not selected; Add someone form open)", page.getByRole("list", { name: "Your contacts" }).getByRole("button", { name: /Dana Lee/ }));
      await r.click(page.getByRole("list", { name: "Your contacts" }).getByRole("button", { name: /Dana Lee/ }), "pick Dana Lee in the list");
      // The "Add someone" form stays open on top of the chosen contact (it opened because there were no contacts at first).
      await r.click(page.getByRole("region", { name: "Add someone" }).getByRole("button", { name: "Cancel" }), "Cancel the Add someone form to see the contact");
      const card = page.getByRole("region", { name: "Dana Lee" });
      await expect(card).toBeVisible();
      const compose = card.getByRole("group", { name: "Write a message to Dana Lee" });
      await r.screen("Contact open", compose.getByRole("button", { name: "Write it" }));
      await r.click(compose.getByRole("button", { name: "Write it" }), "Write it");
      await expect(card.getByRole("article").first()).toBeVisible();
      r.firstValue();
      await r.screen("Message written", card.getByRole("article").first());
    });
  } finally {
    await clear();
  }
});
