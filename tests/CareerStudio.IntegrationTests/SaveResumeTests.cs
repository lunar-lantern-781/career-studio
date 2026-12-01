using System.Net;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

[Collection(ApiCollection.Name)]
public class SaveResumeTests(ApiFactory factory)
{
    private static JsonObject Entry(string id, object fields, params (string Id, string Text)[] bullets) => new()
    {
        ["id"] = id,
        ["fields"] = JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(fields)),
        ["bullets"] = new JsonArray(bullets.Select(b => (JsonNode)new JsonObject { ["id"] = b.Id, ["text"] = b.Text }).ToArray()),
    };

    private static JsonObject Section(JsonObject resume, string type) =>
        resume["content"]!["sections"]!.AsArray().Single(s => s!["type"]!.GetValue<string>() == type)!.AsObject();

    [Fact]
    public async Task Save_round_trips_all_fields_and_ordering()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync("Round trip");

        resume["content"]!["contact"] = new JsonObject
        {
            ["fullName"] = "Avery Example", ["email"] = "avery@example.com", ["phone"] = "+1 555 0100",
            ["location"] = "Springfield, IL", ["linkedin"] = "linkedin.com/in/avery-example", ["portfolio"] = "https://avery.example.com",
        };
        Section(resume, "summary")["entries"] = new JsonArray(Entry("e-sum", new { text = "Line one\nLine two" }));
        Section(resume, "experience")["entries"] = new JsonArray(
            Entry("e-2", new { employer = "Contoso", title = "Senior Engineer", location = "Remote", start = "2022-05", current = "true" },
                ("b-3", "Led migration"), ("b-4", "Mentored four engineers")),
            Entry("e-1", new { employer = "Northwind", client = "Fabrikam", title = "Engineer", start = "2019-01", end = "2022-05" },
                ("b-1", "Built APIs"), ("b-2", "Cut costs 30%")));
        Section(resume, "skills")["entries"] = new JsonArray(Entry("e-sk", new { name = "Languages" }, ("s-1", "C#"), ("s-2", "TypeScript")));
        Section(resume, "education")["entries"] = new JsonArray(Entry("e-ed", new { institution = "State University", degree = "BSc", field = "Computer Science", graduation = "2018-06", honors = "Cum laude" }));
        resume["content"]!["sections"]!.AsArray().Add(new JsonObject
        {
            ["id"] = "sec-cert", ["type"] = "certifications", ["title"] = "Certifications", ["visible"] = false,
            ["entries"] = new JsonArray(Entry("e-c", new { name = "Cloud Architect", issuer = "Example Cloud", earned = "2023-03", expires = "2026-03", status = "Active", credentialUrl = "https://certs.example.com/abc" })),
        });
        var order = resume["content"]!["sections"]!.AsArray().Select(s => s!["id"]!.GetValue<string>()).Reverse().ToArray();
        resume["design"]!["sectionOrder"] = new JsonArray(order.Select(o => (JsonNode)o).ToArray());
        resume["design"]!["fontFamily"] = "Calibri";
        resume["design"]!["bodyPt"] = 10.5;
        resume["design"]!["marginsIn"] = 0.75;
        resume["design"]!["lineSpacing"] = 1.15;
        resume["design"]!["pageTarget"] = null;
        resume["name"] = "Round trip v2";

        var save = await client.PutResumeAsync(resume, etag);

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var result = await save.ReadJsonAsync();
        Assert.Equal(2, result["revisionNo"]!.GetValue<int>());
        Assert.Empty(result["issues"]!.AsArray());

        var reloaded = await (await client.GetAsync($"/api/v1/resumes/{resume["id"]}")).ReadJsonAsync();
        Assert.Equal("Round trip v2", reloaded["name"]!.GetValue<string>());
        Assert.True(JsonNode.DeepEquals(resume["content"], reloaded["content"]), reloaded["content"]!.ToJsonString());
        Assert.True(JsonNode.DeepEquals(resume["design"], reloaded["design"]), reloaded["design"]!.ToJsonString());
    }

    [Fact]
    public async Task Save_requires_if_match()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, _) = await client.CreateResumeAsync();
        var response = await client.SendJsonAsync(HttpMethod.Put, $"/api/v1/resumes/{resume["id"]}",
            new { name = "x", content = resume["content"], design = resume["design"] });
        await response.AssertProblemAsync((HttpStatusCode)428, "if_match_required");
    }

    [Fact]
    public async Task Concurrent_edit_with_stale_etag_is_rejected_and_never_overwrites()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();
        var tabA = resume.DeepClone().AsObject();
        var tabB = resume.DeepClone().AsObject();

        tabA["content"]!["contact"]!["fullName"] = "Saved by tab A";
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(tabA, etag)).StatusCode);

        tabB["content"]!["contact"]!["fullName"] = "Stale tab B";
        var stale = await client.PutResumeAsync(tabB, etag);

        await stale.AssertProblemAsync(HttpStatusCode.PreconditionFailed, "stale_etag");
        var current = await (await client.GetAsync($"/api/v1/resumes/{resume["id"]}")).ReadJsonAsync();
        Assert.Equal("Saved by tab A", current["content"]!["contact"]!["fullName"]!.GetValue<string>());
        Assert.Equal(2, current["revisionNo"]!.GetValue<int>());
    }

    [Fact]
    public async Task Simultaneous_saves_with_the_same_etag_produce_exactly_one_winner()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(i =>
        {
            var copy = resume.DeepClone().AsObject();
            copy["content"]!["contact"]!["fullName"] = $"Writer {i}";
            return client.PutResumeAsync(copy, etag);
        }));

        Assert.Equal(1, responses.Count(r => r.StatusCode == HttpStatusCode.OK));
        Assert.Equal(4, responses.Count(r => r.StatusCode == HttpStatusCode.PreconditionFailed));
        var id = Guid.Parse(resume["id"]!.GetValue<string>());
        Assert.Equal(2, await factory.WithDbAsync(db => db.ResumeRevisions.CountAsync(r => r.ResumeId == id)));
    }

    [Fact]
    public async Task Unchanged_save_does_not_create_a_revision()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();

        var save = await client.PutResumeAsync(resume, etag);

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        Assert.Equal(1, (await save.ReadJsonAsync())["revisionNo"]!.GetValue<int>());
        Assert.Equal(etag, save.ETagOf());
    }

    [Fact]
    public async Task Structural_errors_return_422_and_nothing_is_saved()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();
        Section(resume, "experience")["entries"] = new JsonArray(Entry("e-1", new { start = "13/2024" }));
        resume["design"]!["bodyPt"] = 30;
        resume["design"]!["fontFamily"] = "Papyrus";

        var response = await client.PutResumeAsync(resume, etag);

        await response.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var errors = (await response.ReadJsonAsync())["errors"]!.AsObject();
        Assert.Contains(errors, e => e.Key.EndsWith("fields.start"));
        Assert.Contains("design.bodyPt", errors.Select(e => e.Key));
        Assert.Contains("design.fontFamily", errors.Select(e => e.Key));
        Assert.Equal(etag, (await client.GetAsync($"/api/v1/resumes/{resume["id"]}")).ETagOf());
    }

    [Fact]
    public async Task Content_issues_are_returned_but_do_not_block_saving()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();
        resume["content"]!["contact"]!["email"] = "not-an-email";
        Section(resume, "experience")["entries"] = new JsonArray(
            Entry("e-1", new { employer = "Northwind", title = "Dev", start = "2023-06", end = "2022-01" }));

        var save = await client.PutResumeAsync(resume, etag);

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var codes = (await save.ReadJsonAsync())["issues"]!.AsArray().Select(i => i!["code"]!.GetValue<string>()).ToArray();
        Assert.Contains("contact.name_required", codes);
        Assert.Contains("contact.email_invalid", codes);
        Assert.Contains("dates.start_after_end", codes);
    }

    [Fact]
    public async Task Unicode_long_text_and_html_survive_as_inert_text()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();
        var longCompany = "Internationale Gesellschaft für Softwareentwicklung und Systemintegration " + new string('Ω', 200);
        var html = "<img src=x onerror=alert(1)><script>alert('x')</script> & \"quotes\"";
        resume["content"]!["contact"]!["fullName"] = "Zoë Ångström-李 🚀";
        Section(resume, "experience")["entries"] = new JsonArray(
            Entry("e-1", new { employer = longCompany, title = "Ingénieur — 東京" }, ("b-1", html), ("b-2", new string('é', 1000))));

        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(resume, etag)).StatusCode);

        var reloaded = await (await client.GetAsync($"/api/v1/resumes/{resume["id"]}")).ReadJsonAsync();
        var entry = Section(reloaded, "experience")["entries"]![0]!;
        Assert.Equal("Zoë Ångström-李 🚀", reloaded["content"]!["contact"]!["fullName"]!.GetValue<string>());
        Assert.Equal(longCompany, entry["fields"]!["employer"]!.GetValue<string>());
        Assert.Equal(html, entry["bullets"]![0]!["text"]!.GetValue<string>());
        Assert.Equal(1000, entry["bullets"]![1]!["text"]!.GetValue<string>().Length);
    }

    [Fact]
    public async Task Archived_resume_cannot_be_edited_until_restored()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, _) = await client.CreateResumeAsync();
        var archived = await (await client.PostAsync($"/api/v1/resumes/{resume["id"]}/archive", null)).ReadJsonAsync();
        resume["content"]!["contact"]!["fullName"] = "Avery Example";

        var response = await client.PutResumeAsync(resume, $"\"{archived["etag"]}\"");

        await response.AssertProblemAsync(HttpStatusCode.Conflict, "invalid_state");
    }
}
