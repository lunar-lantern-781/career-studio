import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { expectNoA11yViolations, unique } from "./helpers";

const headers = { "X-CareerStudio-Client": "web" };
const DESCRIPTION = "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.";

const created: string[] = [];

async function createPosition(request: APIRequestContext, title: string, clientName: string | null = "Contoso Bank") {
  const response = await request.post("/api/v1/positions", { headers, data: { title, clientName, description: DESCRIPTION } });
  expect(response.status()).toBe(201);
  const id = ((await response.json()) as { id: string }).id;
  created.push(id);
  return id;
}

// Positions are kept per user and the app has one user, so tidy up what each test made.
test.afterEach(async ({ request }) => {
  for (const id of created.splice(0)) await request.delete(`/api/v1/positions/${id}`, { headers });
});

const ANALYSIS = {
  id: "00000000-0000-7000-8000-00000000a001",
  matchScore: 63,
  summary: "Strong on C# and SQL Server; ASP.NET Core is the main gap.",
  requirements: [
    { skill: "C#", importance: "must", status: "have", profileSkill: "C#", evidence: "Requirements: C#" },
    { skill: "ASP.NET Core", importance: "must", status: "missing", profileSkill: null, evidence: "ASP.NET Core" },
    { skill: "Relational databases", importance: "must", status: "have", profileSkill: "Microsoft SQL Server", evidence: "" },
    { skill: "Kubernetes", importance: "nice", status: "have", profileSkill: "Kubernetes", evidence: "" },
    { skill: "Terraform", importance: "nice", status: "missing", profileSkill: null, evidence: "Nice to have: Kubernetes, Terraform." },
  ],
  strengthsToLead: ["C#", "Microsoft SQL Server"],
  keywords: ["banking", "backend"],
  method: "ai",
  model: "example-model",
  createdAt: new Date().toISOString(),
  warnings: [],
};

const mockAnalysis = (page: Page, status: number, body: unknown) =>
  page.route("**/api/v1/positions/*/analysis", (route) =>
    route.fulfill({ status, contentType: status === 200 ? "application/json" : "application/problem+json", body: JSON.stringify(body) }),
  );

test.describe("Jobs", () => {
  test("a position is validated, saved, listed and can be deleted", async ({ page }) => {
    const title = unique("Backend Engineer");
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/v1/positions")) posts++;
    });

    await page.goto("/resumes");
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Jobs" }).click();
    await expect(page.getByRole("heading", { name: "Jobs", level: 1 })).toBeVisible();
    await expect(page.getByText(/Nothing is sent anywhere\./)).toBeVisible(); // no AI key in tests

    // Empty form: errors in place, focus on the first, nothing sent.
    await page.getByRole("button", { name: "Save position" }).click();
    await expect(page.getByText("Enter the job title.")).toBeVisible();
    await expect(page.getByText("Paste the job description (at least a few sentences).")).toBeVisible();
    await expect(page.getByLabel("Job title")).toBeFocused();
    expect(posts).toBe(0);
    await expectNoA11yViolations(page);

    await page.getByLabel("Job title").fill(title);
    await page.getByLabel(/^Client/).fill("Contoso Bank");
    await page.getByLabel("Job description").fill(DESCRIPTION);
    await expect(page.getByText(`${DESCRIPTION.length} of 20,000 characters.`, { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Save position" }).click();

    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}$/);
    created.push(page.url().split("/").pop()!);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByText("Contoso Bank · Added today")).toBeVisible();
    await expect(page.getByText("Not analysed yet")).toBeVisible();
    await expect(page.getByText("Nice to have: Kubernetes, Terraform.")).toBeVisible();
    await expectNoA11yViolations(page);
    expect(posts).toBe(1);

    await page.getByRole("link", { name: "← All positions" }).click();
    const row = page.getByRole("list", { name: "Your positions" }).getByRole("listitem").filter({ hasText: title });
    await expect(row).toContainText("Contoso Bank");
    await expect(row).toContainText("Not analysed");

    // Delete asks first.
    await row.getByRole("link", { name: title }).click();
    await page.getByRole("button", { name: "Delete" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete this position?" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Delete" }).click();
    await dialog.getByRole("button", { name: "Delete position" }).click();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(page.getByRole("list", { name: "Your positions" }).getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
  });

  test("an analysis shows the score, what is covered, the gaps and what to lead with", async ({ page, request }) => {
    const id = await createPosition(request, unique("Analysed role"));
    await mockAnalysis(page, 200, ANALYSIS);
    await page.goto(`/jobs/${id}`);

    await page.getByRole("button", { name: "Analyse against my profile" }).click();

    await expect(page.getByRole("heading", { name: "How you match" })).toBeFocused();
    await expect(page.getByLabel("63 percent match")).toContainText("Partial match");
    await expect(page.getByText("Strong on C# and SQL Server; ASP.NET Core is the main gap.")).toBeVisible();
    await expect(page.getByText(/Analysed by the AI agent \(example-model\)/)).toBeVisible();

    const have = page.getByRole("list", { name: "Requirements you have" }).getByRole("listitem");
    await expect(have).toHaveText([/^C#Required/, /^Relational databasesRequiredCovered by your skill: Microsoft SQL Server$/, /^KubernetesNice to have$/]);
    const gaps = page.getByRole("list", { name: "Requirements you are missing" }).getByRole("listitem");
    await expect(gaps).toHaveText([/^ASP\.NET CoreRequired/, /^TerraformNice to haveFrom the description: “Nice to have: Kubernetes, Terraform\.”$/]);
    await expect(page.getByRole("heading", { name: "You have (3)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Gaps (2)" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Skills to lead with" }).getByRole("listitem")).toHaveText(["C#", "Microsoft SQL Server"]);
    await expect(page.getByRole("list", { name: "Keywords" }).getByRole("listitem")).toHaveText(["banking", "backend"]);
    await expect(page.getByRole("button", { name: "Analyse again" })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.setViewportSize({ width: 390, height: 800 });
    await expectNoA11yViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test("analysis in dark mode passes accessibility checks, including warnings", async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem("careerstudio:theme", JSON.stringify({ mode: "dark", theme: "forest" })));
    const id = await createPosition(request, unique("Dark role"), null);
    await mockAnalysis(page, 200, {
      ...ANALYSIS,
      method: "basic",
      model: null,
      warnings: ["The AI agent was not available, so basic analysis was used. It only recognises named skills."],
    });
    await page.goto(`/jobs/${id}`);
    await page.getByRole("button", { name: "Analyse against my profile" }).click();
    await expect(page.getByText("The AI agent was not available", { exact: false })).toBeVisible();
    await expect(page.getByText(/Basic analysis \(named skills only\)/)).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("an empty profile or a failure is explained, and the position stays usable", async ({ page, request }) => {
    const id = await createPosition(request, unique("Unanalysed role"));
    await page.goto(`/jobs/${id}`);

    await mockAnalysis(page, 409, {
      status: 409,
      code: "profile_empty",
      detail: "Add your skills to your profile first, so there is something to compare this position with.",
    });
    await page.getByRole("button", { name: "Analyse against my profile" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "The analysis could not be done." });
    await expect(alert).toContainText("Add your skills to your profile first");
    await expect(alert.getByRole("link", { name: "Go to your profile" })).toHaveAttribute("href", "/profile");

    await page.unroute("**/api/v1/positions/*/analysis");
    await page.route("**/api/v1/positions/*/analysis", (route) => route.abort());
    await page.getByRole("button", { name: "Analyse against my profile" }).click();
    await expect(alert).toContainText("Could not reach the server.");
    await expect(alert.getByRole("link", { name: "Go to your profile" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Analyse against my profile" })).toBeEnabled();
  });

  test("an unknown position says so", async ({ page }) => {
    await page.goto("/jobs/00000000-0000-7000-8000-0000000000ff");
    await expect(page.getByRole("heading", { name: "Position not found" })).toBeVisible();
    await page.getByRole("link", { name: "← All positions" }).click();
    await expect(page).toHaveURL(/\/jobs$/);
  });

  test("client research shows what the client does with its sources, and failures are explained", async ({ page, request }) => {
    const id = await createPosition(request, unique("Researched role"));
    await page.goto(`/jobs/${id}`);
    const about = page.getByRole("region", { name: "About Contoso Bank" });
    await expect(about.getByText(/Only the client name and job title are sent to OpenAI/)).toBeVisible();

    // No AI key in tests, so the real call is refused with an explanation.
    await about.getByRole("button", { name: "Research Contoso Bank" }).click();
    await expect(about.getByRole("alert")).toContainText("Client research needs the AI provider, which is not configured.");

    let sent: string | null = "unset";
    await page.route("**/api/v1/positions/*/client-research", (route) => {
      sent = route.request().postData();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          summary: "Contoso Bank is a retail bank with about 2 million customers.\nIt is moving its payments platform to event-driven services.",
          sources: [
            { title: "About Contoso", url: "https://contoso.example/about" },
            { title: "Not a web link", url: "javascript:alert(1)" },
          ],
          model: "example-model",
          createdAt: new Date().toISOString(),
        }),
      });
    });
    await about.getByRole("button", { name: "Research Contoso Bank" }).click();

    await expect(about.getByRole("heading", { name: "About Contoso Bank" })).toBeFocused();
    await expect(about.getByText("Contoso Bank is a retail bank with about 2 million customers.", { exact: false })).toBeVisible();
    await expect(about.getByRole("alert")).toHaveCount(0);
    const link = about.getByRole("link", { name: /About Contoso/ });
    await expect(link).toHaveAttribute("href", "https://contoso.example/about");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveAttribute("target", "_blank");
    // Anything that is not an ordinary web address is shown as text, never as a link.
    await expect(about.getByRole("listitem").filter({ hasText: "Not a web link" })).toBeVisible();
    await expect(about.getByRole("link", { name: /Not a web link/ })).toHaveCount(0);
    await expect(about.getByText(/It can be wrong or about a different organisation/)).toBeVisible();
    await expect(about.getByRole("button", { name: "Research again" })).toBeVisible();
    expect(sent).toBeNull(); // the browser sends no body: the server reads the client name from the position
    await expectNoA11yViolations(page);
  });

  test("a position without a client has nothing to research", async ({ page, request }) => {
    const id = await createPosition(request, unique("No client role"), null);
    await page.goto(`/jobs/${id}`);
    await expect(page.getByRole("heading", { name: "Job description" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Research / })).toHaveCount(0);
  });
});
