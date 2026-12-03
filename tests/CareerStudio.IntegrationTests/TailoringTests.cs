using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Jobs.DataObjects;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

public static class TailoringHelpers
{
    public static object BaseContent() => new
    {
        schemaVersion = 1,
        contact = new { fullName = "Avery Example", email = "avery@example.com", phone = "", location = "", linkedin = "", portfolio = "" },
        sections = new object[]
        {
            new { id = "sec_sum", type = "summary", title = "Summary", visible = true, entries = new[] { Entry("ent_sum", new() { ["text"] = "Backend engineer with 10 years of experience in C#." }) } },
            new { id = "sec_sk", type = "skills", title = "Skills", visible = true, entries = new[] { Entry("ent_sk", new() { ["name"] = "Technologies" }, ("s1", "Docker"), ("s2", "C#"), ("s3", "SQL Server"), ("s4", "Kubernetes")) } },
            new
            {
                id = "sec_exp", type = "experience", title = "Experience", visible = true,
                entries = new[]
                {
                    Entry("ent_1", new() { ["employer"] = "Northwind", ["title"] = "Lead Engineer", ["start"] = "2022-03", ["current"] = "true" },
                        ("b1", "Rebuilt the payments ledger in C#, cutting processing time by 30%."), ("b2", "Mentored 5 engineers.")),
                },
            },
        },
    };

    private static object Entry(string id, Dictionary<string, string> fields, params (string Id, string Text)[] bullets) =>
        new { id, fields, bullets = bullets.Select(b => new { id = b.Id, text = b.Text }).ToArray() };

    public static async Task<string> SetBaseResumeAsync(this HttpClient client)
    {
        var response = await client.PostAsJsonAsync("/api/v1/profile/base-resume", new { content = BaseContent() });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.ReadJsonAsync())["baseResume"]!["id"]!.GetValue<string>();
    }

    public static JsonNode Section(JsonObject resume, string type) =>
        resume["content"]!["sections"]!.AsArray().Single(s => s!["type"]!.GetValue<string>() == type)!;

    public static string[] Texts(JsonNode entry) => entry["bullets"]!.AsArray().Select(b => b!["text"]!.GetValue<string>()).ToArray();
}

[Collection(ApiCollection.Name)]
public class TailoringTests(ApiFactory factory)
{
    private const string Url = PositionHelpers.Url;

    [Fact]
    public async Task Tailoring_needs_a_base_resume()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        Assert.Null((await (await client.GetAsync($"{Url}/{id}/tailoring")).ReadJsonAsync())["tailoring"]);
        var response = await client.PostAsync($"{Url}/{id}/tailoring", null);
        await response.AssertProblemAsync(HttpStatusCode.Conflict, "base_resume_missing");
        Assert.Contains("upload your resume", (await response.ReadJsonAsync())["detail"]!.GetValue<string>());
    }

    [Fact]
    public async Task Without_ai_skills_are_reordered_and_accepting_creates_a_new_resume_leaving_the_base_untouched()
    {
        var client = await factory.NewUserClientAsync();
        var baseId = await client.SetBaseResumeAsync();
        var baseBefore = (await (await client.GetAsync($"/api/v1/resumes/{baseId}")).ReadJsonAsync()).ToJsonString();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>(); // names C#, SQL Server, Kubernetes

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        Assert.Equal(("proposed", "basic"), (proposal["status"]!.GetValue<string>(), proposal["method"]!.GetValue<string>()));
        var change = Assert.Single(proposal["changes"]!.AsArray(), c => c!["type"]!.GetValue<string>() != "suggest_skill")!; // skills not in the profile are offered separately
        Assert.Equal(("reorder_skills", "Skills · Technologies", "Docker, C#, SQL Server, Kubernetes", "C#, SQL Server, Kubernetes, Docker"),
            (change["type"]!.GetValue<string>(), change["where"]!.GetValue<string>(), change["before"]!.GetValue<string>(), change["after"]!.GetValue<string>()));
        Assert.Null(change["decision"]);
        Assert.Null(proposal["tailoredResume"]);

        // The proposal is kept and comes back until it is decided.
        var latest = (await (await client.GetAsync($"{Url}/{id}/tailoring")).ReadJsonAsync())["tailoring"]!;
        Assert.Equal(proposal["id"]!.GetValue<string>(), latest["id"]!.GetValue<string>());

        var apply = await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { change["id"]!.GetValue<string>() } });
        Assert.Equal(HttpStatusCode.OK, apply.StatusCode);
        var applied = await apply.ReadJsonAsync();
        Assert.Equal("applied", applied["status"]!.GetValue<string>());
        Assert.Equal("accepted", applied["changes"]![0]!["decision"]!.GetValue<string>());
        Assert.Equal("Senior Backend Engineer – Contoso Bank", applied["tailoredResume"]!["name"]!.GetValue<string>());

        var tailored = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}")).ReadJsonAsync();
        Assert.Equal(["C#", "SQL Server", "Kubernetes", "Docker"], TailoringHelpers.Texts(TailoringHelpers.Section(tailored, "skills")["entries"]![0]!));
        Assert.Equal("Senior Backend Engineer", tailored["targetRole"]!.GetValue<string>());
        Assert.Equal("Northwind", TailoringHelpers.Section(tailored, "experience")["entries"]![0]!["fields"]!["employer"]!.GetValue<string>());
        Assert.Equal("avery@example.com", tailored["content"]!["contact"]!["email"]!.GetValue<string>());

        // The base resume is exactly as it was, and is still the base.
        Assert.Equal(baseBefore, (await (await client.GetAsync($"/api/v1/resumes/{baseId}")).ReadJsonAsync()).ToJsonString());
        Assert.Equal(baseId, (await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["baseResume"]!["id"]!.GetValue<string>());

        // A proposal can be used once.
        var again = await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { "chg_1" } });
        await again.AssertProblemAsync(HttpStatusCode.Conflict, "invalid_state");
    }

    [Fact]
    public async Task Applying_requires_real_choices_and_an_unchanged_base_resume()
    {
        var client = await factory.NewUserClientAsync();
        var baseId = await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var applyUrl = $"{Url}/{id}/tailoring/{proposal["id"]}/apply";

        await (await client.PostAsJsonAsync(applyUrl, new { accepted = Array.Empty<string>() })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync(applyUrl, new { })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync(applyUrl, new { accepted = new[] { "chg_1", "chg_99" } })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{Guid.NewGuid()}/apply", new { accepted = new[] { "chg_1" } })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        // The base resume is edited after the proposal was made: the proposal no longer applies.
        var resume = await client.GetAsync($"/api/v1/resumes/{baseId}");
        var body = await resume.ReadJsonAsync();
        TailoringHelpers.Section(body, "summary")["entries"]![0]!["fields"]!["text"] = "Edited since.";
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(body, resume.ETagOf())).StatusCode);

        await (await client.PostAsJsonAsync(applyUrl, new { accepted = new[] { "chg_1" } })).AssertProblemAsync(HttpStatusCode.Conflict, "proposal_stale");
        Assert.Single((await (await client.GetAsync("/api/v1/resumes")).ReadJsonAsync())["items"]!.AsArray()); // no tailored resume was created
    }

    [Fact]
    public async Task A_new_proposal_replaces_one_that_is_still_waiting()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var first = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var second = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();

        Assert.Equal(second["id"]!.GetValue<string>(), (await (await client.GetAsync($"{Url}/{id}/tailoring")).ReadJsonAsync())["tailoring"]!["id"]!.GetValue<string>());
        var stale = await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{first["id"]}/apply", new { accepted = new[] { "chg_1" } });
        await stale.AssertProblemAsync(HttpStatusCode.Conflict, "invalid_state");
    }

    [Fact]
    public async Task Resume_links_say_which_resume_is_the_base_and_which_job_each_tailored_resume_is_for()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        var empty = await (await client.GetAsync("/api/v1/resume-links")).ReadJsonAsync();
        Assert.Null(empty["baseResumeId"]);
        Assert.Empty(empty["links"]!.AsArray());

        var baseId = await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var accepted = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() != "suggest_skill").Select(c => c!["id"]!.GetValue<string>()).ToArray();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted })).ReadJsonAsync();

        var links = await (await client.GetAsync("/api/v1/resume-links")).ReadJsonAsync();
        Assert.Equal(baseId, links["baseResumeId"]!.GetValue<string>());
        var link = Assert.Single(links["links"]!.AsArray())!;
        Assert.Equal((applied["tailoredResume"]!["id"]!.GetValue<string>(), id, "Senior Backend Engineer", "Contoso Bank", "tailored"),
            (link["resumeId"]!.GetValue<string>(), link["positionId"]!.GetValue<string>(), link["title"]!.GetValue<string>(), link["clientName"]!.GetValue<string>(), link["kind"]!.GetValue<string>()));

        Assert.EndsWith("Z", link["at"]!.GetValue<string>()); // marked as UTC, so it is shown in local time

        // Someone else sees none of it, and the link goes when the job does.
        Assert.Empty((await (await other.GetAsync("/api/v1/resume-links")).ReadJsonAsync())["links"]!.AsArray());
        await client.DeleteAsync($"{Url}/{id}");
        Assert.Empty((await (await client.GetAsync("/api/v1/resume-links")).ReadJsonAsync())["links"]!.AsArray());
    }

    [Fact]
    public async Task A_position_lists_its_versions_and_can_be_deleted_with_the_resumes_made_for_it()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        var baseId = await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var keep = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        async Task<string> TailorAsync(string position)
        {
            var proposal = await (await client.PostAsync($"{Url}/{position}/tailoring", null)).ReadJsonAsync();
            var accepted = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() != "suggest_skill").Select(c => c!["id"]!.GetValue<string>()).ToArray();
            var applied = await (await client.PostAsJsonAsync($"{Url}/{position}/tailoring/{proposal["id"]}/apply", new { accepted })).ReadJsonAsync();
            return applied["tailoredResume"]!["id"]!.GetValue<string>();
        }
        var first = await TailorAsync(id);
        var second = await TailorAsync(id);
        var kept = await TailorAsync(keep);

        var listed = (await (await client.GetAsync(Url)).ReadJsonAsync())["items"]!.AsArray().Single(p => p!["id"]!.GetValue<string>() == id)!;
        Assert.Equal((2, 2), (listed["tailoredCount"]!.GetValue<int>(), listed["resumeCount"]!.GetValue<int>()));
        Assert.EndsWith("Z", listed["createdAt"]!.GetValue<string>());
        Assert.EndsWith("Z", listed["lastTailoredAt"]!.GetValue<string>());

        // Someone else cannot delete it; the owner's resumes are untouched by the attempt.
        await (await other.DeleteAsync($"{Url}/{id}?resumes=true")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/resumes/{first}")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Url}/{id}?resumes=true")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/v1/resumes/{first}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/v1/resumes/{second}")).StatusCode);
        // The base resume and another job's resume stay.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/resumes/{baseId}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/resumes/{kept}")).StatusCode);

        // Without the flag only the job goes; its resume stays in the library.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Url}/{keep}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/resumes/{kept}")).StatusCode);
    }

    [Fact]
    public async Task Tailoring_is_private_to_the_owner_and_goes_when_the_position_does()
    {
        var alice = await factory.NewUserClientAsync();
        var bob = await factory.NewUserClientAsync();
        await alice.SetBaseResumeAsync();
        await bob.SetBaseResumeAsync();
        var id = (await alice.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await alice.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();

        await (await bob.GetAsync($"{Url}/{id}/tailoring")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await bob.PostAsync($"{Url}/{id}/tailoring", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await bob.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { "chg_1" } })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        await alice.DeleteAsync($"{Url}/{id}");
        Assert.Equal(0, await factory.WithDbAsync(db => db.PositionTailorings.CountAsync(t => t.PositionId == Guid.Parse(id))));
    }
}

public class TailoringAgentApiTests(AiEnabledFactory factory) : IClassFixture<AiEnabledFactory>
{
    private const string Url = PositionHelpers.Url;

    private static string Changes(params string[] changes) => "{\"changes\":[" + string.Join(',', changes) + "]}";
    private static string Bullet(string bullet, string text) =>
        $"{{\"type\":\"rewrite_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":\"{bullet}\",\"text\":\"{text}\",\"order\":null,\"reason\":\"Serves the job.\"}}";

    [Fact]
    public async Task The_agents_proposals_are_checked_and_decisions_are_remembered_for_next_time()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = Changes(
            Bullet("b2", "Coached and mentored 5 engineers."),                                   // truthful
            Bullet("b1", "Rebuilt the payments ledger in C#, cutting processing time by 60%."),  // inflates the figure
            "{\"type\":\"rewrite_summary\",\"entry_id\":\"ent_sum\",\"bullet_id\":null,\"text\":\"Backend engineer with 10 years of experience in C# and Terraform.\",\"order\":null,\"reason\":\"Adds IaC.\"}"); // a skill the person does not have
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "SQL Server");
        var baseId = await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();

        Assert.Equal(("ai", "fake-model"), (proposal["method"]!.GetValue<string>(), proposal["model"]!.GetValue<string>()));
        var change = Assert.Single(proposal["changes"]!.AsArray(), c => c!["type"]!.GetValue<string>() != "suggest_skill")!; // skills not in the profile are offered separately
        Assert.Equal(("Lead Engineer · Northwind", "Mentored 5 engineers.", "Coached and mentored 5 engineers."),
            (change["where"]!.GetValue<string>(), change["before"]!.GetValue<string>(), change["after"]!.GetValue<string>()));
        Assert.Equal(2, proposal["droppedCount"]!.GetValue<int>());

        // What the agent could read: the resume without contact details, and this person's profile. No decisions exist yet.
        Assert.Equal(["get_base_resume", "get_profile"], factory.Model.ToolsOffered.Last());
        var resumeSeen = factory.Model.OutputsByTool["get_base_resume"];
        Assert.Contains("Rebuilt the payments ledger", resumeSeen);
        Assert.DoesNotContain("avery@example.com", resumeSeen);
        Assert.DoesNotContain("Avery Example", resumeSeen);

        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { change["id"]!.GetValue<string>() } })).ReadJsonAsync();
        var tailored = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}")).ReadJsonAsync();
        Assert.Equal(
            ["Rebuilt the payments ledger in C#, cutting processing time by 30%.", "Coached and mentored 5 engineers."],
            TailoringHelpers.Texts(TailoringHelpers.Section(tailored, "experience")["entries"]![0]!));
        var baseResume = await (await client.GetAsync($"/api/v1/resumes/{baseId}")).ReadJsonAsync();
        Assert.Equal("Mentored 5 engineers.", TailoringHelpers.Texts(TailoringHelpers.Section(baseResume, "experience")["entries"]![0]!)[1]);

        // Next run, with an analysis and client research in place: every tool is offered, including the earlier decision.
        await client.PostAsync($"{Url}/{id}/client-research", null);
        factory.Model.Answer = """{"summary":"Fits.","requirements":[{"skill":"C#","importance":"must","profile_skill":"C#","evidence":""}],"strengths_to_lead":[],"keywords":[]}""";
        await client.PostAsync($"{Url}/{id}/analysis", null);
        factory.Model.Answer = Changes();

        // The client has been researched since the last wording, so proposing again asks the agent: its earlier wording did not use that.
        var second = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();

        Assert.DoesNotContain(second["changes"]!.AsArray(), c => c!["type"]!.GetValue<string>() == "rewrite_bullet");
        Assert.Equal(["get_base_resume", "get_profile", "get_job_requirements", "get_client_brief", "get_past_decisions"], factory.Model.ToolsOffered.Last());
        var decisions = JsonNode.Parse(factory.Model.OutputsByTool["get_past_decisions"])!.AsArray();
        Assert.Equal(("Mentored 5 engineers.", "Coached and mentored 5 engineers.", "accepted"),
            (decisions[0]!["before"]!.GetValue<string>(), decisions[0]!["after"]!.GetValue<string>(), decisions[0]!["decision"]!.GetValue<string>()));
        Assert.Contains("retail bank", factory.Model.OutputsByTool["get_client_brief"]);

        // Proposing once more, with nothing changed, uses that wording again: no AI call is made. Asking for new wording makes one.
        var calls = factory.Model.ToolsOffered.Count;
        var reused = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        Assert.Equal(calls, factory.Model.ToolsOffered.Count);
        Assert.Equal("ai", reused["method"]!.GetValue<string>());
        Assert.Contains("no AI call was made", reused["warnings"]![0]!.GetValue<string>());
        await client.PostAsync($"{Url}/{id}/tailoring?fresh=true", null);
        Assert.Equal(calls + 1, factory.Model.ToolsOffered.Count);

        // The same goes for the analysis and the research: asked for again with nothing changed, the earlier result is returned.
        var analysisAgain = await (await client.PostAsync($"{Url}/{id}/analysis", null)).ReadJsonAsync();
        Assert.Equal(calls + 1, factory.Model.ToolsOffered.Count);
        Assert.Contains("no AI call was made", analysisAgain["warnings"]![0]!.GetValue<string>());
        var searches = factory.Researcher.Asked.Count;
        await client.PostAsync($"{Url}/{id}/client-research", null);
        Assert.Equal(searches, factory.Researcher.Asked.Count);
        var sameClient = (await client.CreatePositionAsync("Another role at the same client"))["id"]!.GetValue<string>();
        Assert.Contains("retail bank", (await (await client.PostAsync($"{Url}/{sameClient}/client-research", null)).ReadJsonAsync())["summary"]!.GetValue<string>());
        Assert.Equal(searches, factory.Researcher.Asked.Count); // found for the other position within the month
        await client.PostAsync($"{Url}/{sameClient}/client-research?fresh=true", null);
        Assert.Equal(searches + 1, factory.Researcher.Asked.Count);

        // Someone else's agent run never sees those decisions.
        var other = await factory.NewUserClientAsync();
        await other.SetBaseResumeAsync();
        var otherId = (await other.CreatePositionAsync())["id"]!.GetValue<string>();
        await other.PostAsync($"{Url}/{otherId}/tailoring", null);
        Assert.Equal(["get_base_resume", "get_profile"], factory.Model.ToolsOffered.Last());
    }

    [Fact]
    public async Task The_most_recent_position_is_pointed_out_and_a_point_naming_a_skill_it_does_not_state_waits_for_confirmation()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = Changes(
            "{\"type\":\"add_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":null,\"text\":\"Containerised the ledger services with Docker for repeatable releases.\",\"order\":null,\"reason\":\"The job asks for Docker.\"}",
            "{\"type\":\"add_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":null,\"text\":\"Built event pipelines with Kafka for the payments ledger.\",\"order\":null,\"reason\":\"The job asks for Kafka.\"}"); // a skill the person has nowhere
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "SQL Server", "Docker");
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync(description:
            "We need a backend engineer to build payment services in C#, package and release them with Docker, and run event pipelines on Kafka. " +
            "You will work with the order team's Java services and tune SQL Server queries."))["id"]!.GetValue<string>();

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();

        // The agent was told which position readers see first and which of the job's skills it lacks:
        // Docker, which their profile lists, but not Kafka or Java, which the person has nowhere.
        var input = factory.Model.UserInputs.Last();
        Assert.Contains("Most recent position: entry_id", input);
        var told = input[input.IndexOf("Skills this job names that it does not mention", StringComparison.Ordinal)..];
        Assert.Contains("Docker", told.Split('\n')[0]);
        Assert.DoesNotContain("Java", told.Split('\n')[0]);
        Assert.DoesNotContain("Kafka", told.Split('\n')[0]);

        // The Docker point is offered for the current position, marked with what it would claim; the Kafka one is refused.
        var point = Assert.Single(proposal["changes"]!.AsArray(), c => c!["type"]!.GetValue<string>() == "add_bullet")!;
        Assert.Equal("Lead Engineer · Northwind", point["where"]!.GetValue<string>());
        Assert.Equal("Docker", Assert.Single(point["unstated"]!.AsArray())!.GetValue<string>());

        // Used only when the person accepts it.
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { point["id"]!.GetValue<string>() } })).ReadJsonAsync();
        var tailored = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}")).ReadJsonAsync();
        Assert.Contains("Containerised the ledger services with Docker for repeatable releases.",
            TailoringHelpers.Texts(TailoringHelpers.Section(tailored, "experience")["entries"]![0]!));
    }

    [Fact]
    public async Task When_the_agent_fails_basic_tailoring_is_used_and_says_so()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        factory.Model.Fail = true;
        try
        {
            var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
            Assert.Equal("basic", proposal["method"]!.GetValue<string>());
            Assert.Contains("AI agent was not available", proposal["warnings"]![0]!.GetValue<string>());
            Assert.Equal("reorder_skills", proposal["changes"]![0]!["type"]!.GetValue<string>());
        }
        finally { factory.Model.Fail = false; }
    }
}
