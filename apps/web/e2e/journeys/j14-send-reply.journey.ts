import { expect } from "@playwright/test";
import { headers, standInEmailJobPage, standInSend } from "./audit";
import { rec, standInPostings, test } from "./ux";
import { PATH, barLink, jobTab } from "../routes";
import { filled } from "./nav";

// Journey 14 (new, Sprint 04b): send a reply from the job page. Jobs > the email job's row > Reply tab > Send > confirm. Measured with sending ON (fake
// sender, answers "sent"; nothing can reach Gmail) and with sending OFF as it ships (the person copies the reply or opens it in Gmail: Copy reply).
// The journey names are fixed; the off variant is its own journey, "14b".
for (const sendingOn of [true, false]) {
  test(`send-reply-${sendingOn ? "on" : "off"}`, async ({ page, request, context }) => {
    const r = rec(page, `send-reply-${sendingOn ? "on" : "off"}`);
    const title = `Platform Engineer ${Date.now().toString(36)}`;
    const made = await request.post("/api/v1/positions", { headers, data: { title, clientName: "Fabrikam Robotics", description: "Hi Avery, we have a Platform Engineer role. C#, Docker, SQL Server.", source: "Email" } });
    expect(made.status()).toBe(201);
    const id = ((await made.json()) as { id: string }).id;
    await standInEmailJobPage(page, id);
    await standInPostings(page);
    const posts = await standInSend(page, id, sendingOn);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
    try {
      await r.run(async () => {
        await page.goto(PATH.today);
        await r.click(barLink(page, "jobs"), "bar: Jobs");
        const row = page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first();
        await r.screen("My jobs (history)", row);
        await r.click(row, "open the job");
        await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
        // An email job opens on its Reply tab (checked in the browser: the selected tab after the row click is Reply, desktop and phone, sending on and off), so there is no press here.
        await expect(jobTab(page, "reply")).toHaveAttribute("aria-selected", "true");
        const reply = page.getByRole("tabpanel", { name: /Reply/ });
        if (sendingOn) {
          const send = reply.getByTestId("send-reply");
          await expect(send).toBeVisible();
          await r.screen("Reply tab, sending on", send);
          await r.click(send, "Send");
          const confirm = reply.getByRole("group", { name: "Confirm sending" });
          await expect(confirm).toContainText("Send to dana@fabrikam.example?");
          await r.screen("Send confirm", reply.getByTestId("send-confirm-yes"));
          await r.click(reply.getByTestId("send-confirm-yes"), "confirm Send");
          await expect(reply.getByTestId("reply-sent")).toBeVisible();
          r.firstValue();
          await r.screen("Reply sent", filled(page).or(reply.getByTestId("reply-sent")));
          expect(posts).toHaveLength(1);
        } else {
          const copy = reply.getByRole("button", { name: "Copy reply" });
          await expect(copy).toBeVisible();
          await expect(reply.getByTestId("send-reply")).toHaveCount(0);
          await r.screen("Reply tab, sending off", copy);
          await r.click(copy, "Copy reply");
          r.firstValue();
          await r.screen("Reply copied, sending off", copy);
          expect(posts).toHaveLength(0);
        }
      });
    } finally {
      await request.delete(`/api/v1/positions/${id}`, { headers });
    }
  });
}
