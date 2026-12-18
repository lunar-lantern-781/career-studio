using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace CareerStudio.IntegrationTests;

/// <summary>The person changes the wording of a suggested point before the tailored resume is made (Sprint 04).</summary>
public class TailoringEditTests(AiEnabledFactory factory) : IClassFixture<AiEnabledFactory>
{
    private const string Url = PositionHelpers.Url;
    private const string Coached = "Coached and mentored 5 engineers.";
    private const string NewSummary = "Seasoned backend engineer with 10 years of experience in C#.";
    private const string Docker = "Containerised the ledger services with Docker for repeatable releases.";
    private const string MyBullet = "Mentored 5 engineers across two teams.";
    private const string MyAdd = "Shipped Docker images for the ledger services.";
    private const string MySummary = "Backend engineer, ten years in C#.";

    private sealed record Setup(HttpClient Client, string Position, string Tailoring, string Rewrite, string Added, string Summary, string Reorder);

    private async Task<Setup> ProposedAsync()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = "{\"changes\":[" + string.Join(',',
            "{\"type\":\"rewrite_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":\"b2\",\"text\":\"" + Coached + "\",\"order\":null,\"reason\":\"Serves the job.\"}",
            "{\"type\":\"add_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":null,\"text\":\"" + Docker + "\",\"order\":null,\"reason\":\"The job asks for Docker.\"}",
            "{\"type\":\"rewrite_summary\",\"entry_id\":\"ent_sum\",\"bullet_id\":null,\"text\":\"" + NewSummary + "\",\"order\":null,\"reason\":\"Leads with seniority.\"}",
            "{\"type\":\"reorder_skills\",\"entry_id\":\"ent_sk\",\"bullet_id\":null,\"text\":null,\"order\":[\"C#\",\"SQL Server\",\"Kubernetes\",\"Docker\"],\"reason\":\"Job skills first.\"}") + "]}";
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "SQL Server", "Docker");
        await client.SetBaseResumeAsync();
        var position = (await client.CreatePositionAsync(description:
            "We need a backend engineer to build payment services in C#, package and release them with Docker, and tune SQL Server queries."))["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{position}/tailoring", null)).ReadJsonAsync();
        string Id(string type) => proposal["changes"]!.AsArray().First(c => c!["type"]!.GetValue<string>() == type)!["id"]!.GetValue<string>();
        return new Setup(client, position, proposal["id"]!.GetValue<string>(), Id("rewrite_bullet"), Id("add_bullet"), Id("rewrite_summary"), Id("reorder_skills"));
    }

    private static Task<HttpResponseMessage> ApplyAsync(Setup s, string[] accepted, object? edits) =>
        s.Client.PostAsJsonAsync($"{Url}/{s.Position}/tailoring/{s.Tailoring}/apply", new { accepted, edits });

    private static async Task<JsonObject> ResumeAsync(HttpClient client, string id) => await (await client.GetAsync($"/api/v1/resumes/{id}")).ReadJsonAsync();
    private static string[] Points(JsonObject resume, string section) => TailoringHelpers.Texts(TailoringHelpers.Section(resume, section)["entries"]![0]!);
    private static string SummaryOf(JsonObject resume) => TailoringHelpers.Section(resume, "summary")["entries"]![0]!["fields"]!["text"]!.GetValue<string>();
    private static JsonNode Change(JsonNode tailoring, string id) => tailoring["changes"]!.AsArray().First(c => c!["id"]!.GetValue<string>() == id)!;

    [Fact]
    public async Task An_edited_rewrite_add_and_summary_end_up_on_the_resume_and_the_record_keeps_the_suggestion()
    {
        var s = await ProposedAsync();
        var response = await ApplyAsync(s, [s.Rewrite, s.Added, s.Summary, s.Reorder],
            new Dictionary<string, string> { [s.Rewrite] = "  " + MyBullet + " ", [s.Added] = MyAdd, [s.Summary] = MySummary });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadJsonAsync();

        var resume = await ResumeAsync(s.Client, body["tailoredResume"]!["id"]!.GetValue<string>());
        var points = Points(resume, "experience");
        Assert.Contains(MyBullet, points);
        Assert.Contains(MyAdd, points);
        Assert.DoesNotContain(Coached, points);
        Assert.DoesNotContain(Docker, points);
        Assert.Equal(MySummary, SummaryOf(resume));

        var rewrite = Change(body, s.Rewrite);
        Assert.Equal((MyBullet, Coached, true, "accepted"), (rewrite["after"]!.GetValue<string>(), rewrite["suggested"]!.GetValue<string>(), rewrite["edited"]!.GetValue<bool>(), rewrite["decision"]!.GetValue<string>()));
        Assert.Equal(Docker, Change(body, s.Added)["suggested"]!.GetValue<string>());
        Assert.Equal(NewSummary, Change(body, s.Summary)["suggested"]!.GetValue<string>());
        var untouched = Change(body, s.Reorder);
        Assert.Equal((false, null), (untouched["edited"]!.GetValue<bool>(), untouched["suggested"]?.GetValue<string>()));

        // The latest proposal read back shows the same.
        var latest = (await (await s.Client.GetAsync($"{Url}/{s.Position}/tailoring")).ReadJsonAsync())["tailoring"]!;
        Assert.True(Change(latest, s.Summary)["edited"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Without_edits_nothing_changes_and_text_sent_equal_to_the_suggestion_is_not_marked_edited()
    {
        var s = await ProposedAsync();
        var body = await (await ApplyAsync(s, [s.Rewrite, s.Added], new Dictionary<string, string> { [s.Rewrite] = Coached })).ReadJsonAsync();
        Assert.Contains(Coached, Points(await ResumeAsync(s.Client, body["tailoredResume"]!["id"]!.GetValue<string>()), "experience"));
        Assert.All(body["changes"]!.AsArray(), c => Assert.False(c!["edited"]!.GetValue<bool>()));
        Assert.All(body["changes"]!.AsArray(), c => Assert.Null(c!["suggested"]));
    }

    public static TheoryData<string> BadEdits() => new() { "unknown", "not_accepted", "wrong_type", "empty", "control_only", "bullet_too_long", "summary_too_long" };

    [Theory]
    [MemberData(nameof(BadEdits))]
    public async Task A_bad_edit_is_refused_on_the_edits_field_and_nothing_is_made(string kind)
    {
        var s = await ProposedAsync();
        (string[] accepted, Dictionary<string, string> edits) = kind switch
        {
            "unknown" => (new[] { s.Rewrite }, new Dictionary<string, string> { ["chg_999"] = MyBullet }),
            "not_accepted" => (new[] { s.Rewrite }, new Dictionary<string, string> { [s.Added] = MyAdd }),
            "wrong_type" => (new[] { s.Rewrite, s.Reorder }, new Dictionary<string, string> { [s.Reorder] = "C#" }),
            "empty" => (new[] { s.Rewrite }, new Dictionary<string, string> { [s.Rewrite] = "   " }),
            "control_only" => (new[] { s.Rewrite }, new Dictionary<string, string> { [s.Rewrite] = "\u0001\u0002" }),
            "bullet_too_long" => (new[] { s.Rewrite }, new Dictionary<string, string> { [s.Rewrite] = new string('a', 1001) }),
            _ => (new[] { s.Summary }, new Dictionary<string, string> { [s.Summary] = new string('a', 4001) }),
        };
        var response = await ApplyAsync(s, accepted, edits);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode); // the project's ValidationFailed status
        var body = await response.ReadJsonAsync();
        Assert.Contains("edits.", body.ToJsonString()); // one path per change: edits.<changeId>

        // The proposal is still waiting and can be applied afterwards.
        Assert.Equal(HttpStatusCode.OK, (await ApplyAsync(s, [s.Rewrite], null)).StatusCode);
    }

    [Fact]
    public async Task Every_bad_edit_is_reported_on_its_own_change()
    {
        var s = await ProposedAsync();
        var response = await ApplyAsync(s, [s.Rewrite, s.Added, s.Summary],
            new Dictionary<string, string> { [s.Rewrite] = new string('a', 1001), [s.Added] = MyAdd, [s.Summary] = " " });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        var errors = (await response.ReadJsonAsync())["errors"]!.AsObject();
        Assert.Equal([$"edits.{s.Rewrite}", $"edits.{s.Summary}"], errors.Select(e => e.Key).Order());
    }

    [Fact]
    public async Task Adjust_off_then_on_uses_the_persons_wording()
    {
        var s = await ProposedAsync();
        var applied = await (await ApplyAsync(s, [s.Rewrite, s.Added], new Dictionary<string, string> { [s.Rewrite] = MyBullet, [s.Added] = MyAdd })).ReadJsonAsync();
        var resumeId = applied["tailoredResume"]!["id"]!.GetValue<string>();
        var url = $"{Url}/{s.Position}/tailoring/{s.Tailoring}/decisions";

        var off = await s.Client.PutAsJsonAsync(url, new { accepted = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        var points = Points(await ResumeAsync(s.Client, resumeId), "experience");
        Assert.Contains("Mentored 5 engineers.", points);
        Assert.DoesNotContain(MyBullet, points);
        Assert.DoesNotContain(MyAdd, points);

        var on = await (await s.Client.PutAsJsonAsync(url, new { accepted = new[] { s.Rewrite, s.Added } })).ReadJsonAsync();
        points = Points(await ResumeAsync(s.Client, resumeId), "experience");
        Assert.Contains(MyBullet, points);
        Assert.Contains(MyAdd, points);
        Assert.DoesNotContain(Coached, points);
        Assert.Equal((MyBullet, Coached), (Change(on["tailoring"]!, s.Rewrite)["after"]!.GetValue<string>(), Change(on["tailoring"]!, s.Rewrite)["suggested"]!.GetValue<string>()));
    }
}
