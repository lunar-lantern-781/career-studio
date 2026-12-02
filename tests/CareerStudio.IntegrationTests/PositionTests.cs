using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Ai.ExternalServices;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

public static class PositionHelpers
{
    public const string Url = "/api/v1/positions";
    public const string Description =
        "Senior Backend Engineer for a banking client.\nRequirements: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes, Terraform.";

    public static async Task SetSkillsAsync(this HttpClient client, params string[] names)
    {
        var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
        var save = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile",
            new { fullName = "Avery Example", currentClient = "Northwind", skills = names.Select((n, i) => new { name = n, topStrength = i == 0 }) }, etag);
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
    }

    public static async Task<JsonObject> CreatePositionAsync(this HttpClient client, string title = "Senior Backend Engineer", string? clientName = "Contoso Bank", string? description = null)
    {
        var response = await client.PostAsJsonAsync(Url, new { title, clientName, description = description ?? Description });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await response.ReadJsonAsync();
    }

    public static string[] Rows(JsonObject analysis) => analysis["requirements"]!.AsArray()
        .Select(r => $"{r!["skill"]!.GetValue<string>()}|{r["importance"]!.GetValue<string>()}|{r["status"]!.GetValue<string>()}").ToArray();
}

[Collection(ApiCollection.Name)]
public class PositionTests(ApiFactory factory)
{
    private const string Url = PositionHelpers.Url;

    [Fact]
    public async Task Create_get_list_and_delete()
    {
        var client = await factory.NewUserClientAsync();

        var created = await client.CreatePositionAsync("  Senior   Backend Engineer ", " Contoso Bank ");
        var id = created["id"]!.GetValue<string>();
        Assert.Equal("Senior Backend Engineer", created["title"]!.GetValue<string>());
        Assert.Equal("Contoso Bank", created["clientName"]!.GetValue<string>());
        Assert.Null(created["analysis"]);

        var fetched = await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync();
        Assert.Equal(PositionHelpers.Description, fetched["description"]!.GetValue<string>());

        await client.CreatePositionAsync("Second role", clientName: null);
        var list = await (await client.GetAsync(Url)).ReadJsonAsync();
        Assert.Equal(["Second role", "Senior Backend Engineer"], list["items"]!.AsArray().Select(i => i!["title"]!.GetValue<string>()));
        Assert.False(list["aiEnabled"]!.GetValue<bool>());
        Assert.Null(list["items"]![0]!["clientName"]);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Url}/{id}")).StatusCode);
        await (await client.GetAsync($"{Url}/{id}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await client.DeleteAsync($"{Url}/{id}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Invalid_positions_are_rejected_with_field_errors()
    {
        var client = await factory.NewUserClientAsync();

        var response = await client.PostAsJsonAsync(Url, new { title = "  ", clientName = new string('c', 201), description = "too short" });
        await response.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var errors = (await response.ReadJsonAsync())["errors"]!.AsObject();
        Assert.Equal(["clientName", "description", "title"], errors.Select(e => e.Key).Order());

        var tooLong = await client.PostAsJsonAsync(Url, new { title = "T", description = new string('d', 20_001) });
        await tooLong.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Empty((await (await client.GetAsync(Url)).ReadJsonAsync())["items"]!.AsArray());
    }

    [Fact]
    public async Task Gaps_the_person_says_they_have_are_saved_to_the_profile_and_the_match_is_scored_again()
    {
        var client = await factory.NewUserClientAsync();
        // The same skill under two names, as real profiles have after an import.
        await client.SetSkillsAsync("Microsoft SQL Server", "C#", "Kubernetes", "SQL Server");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        await (await client.PostAsJsonAsync($"{Url}/{id}/analysis/confirm", new { have = new[] { "Terraform" } })).AssertProblemAsync(HttpStatusCode.Conflict, "not_analysed");
        Assert.Equal(63, (await (await client.PostAsync($"{Url}/{id}/analysis", null)).ReadJsonAsync())["matchScore"]!.GetValue<int>());

        // Only this analysis's gaps can be confirmed: nothing else can be written to the profile this way.
        await (await client.PostAsJsonAsync($"{Url}/{id}/analysis/confirm", new { have = new[] { "Astrophysics" } })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync($"{Url}/{id}/analysis/confirm", new { have = Array.Empty<string>() })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var confirmed = await (await client.PostAsJsonAsync($"{Url}/{id}/analysis/confirm", new { have = new[] { "ASP.NET Core" } })).ReadJsonAsync();

        Assert.Equal(88, confirmed["matchScore"]!.GetValue<int>());
        Assert.Equal(
            ["C#|must|have", "ASP.NET Core|must|have", "SQL Server|must|have", "Kubernetes|nice|have", "Terraform|nice|missing"],
            PositionHelpers.Rows(confirmed));
        var profile = await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync();
        var saved = profile["skills"]!.AsArray().Single(s => s!["name"]!.GetValue<string>() == "ASP.NET Core")!;
        Assert.Equal(("technology", "manual"), (saved["kind"]!.GetValue<string>(), saved["source"]!.GetValue<string>()));
        Assert.Equal(5, profile["skills"]!.AsArray().Count);
        // Kept: the position shows the new score, and analysing again still counts the skill.
        Assert.Equal(88, (await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["analysis"]!["matchScore"]!.GetValue<int>());
        Assert.Equal(88, (await (await client.PostAsync($"{Url}/{id}/analysis", null)).ReadJsonAsync())["matchScore"]!.GetValue<int>());

        var other = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsJsonAsync($"{Url}/{id}/analysis/confirm", new { have = new[] { "Terraform" } })).StatusCode);
    }

    [Fact]
    public async Task Basic_analysis_compares_the_description_with_the_callers_profile_and_is_stored()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("Microsoft SQL Server", "C#", "Kubernetes");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var response = await client.PostAsync($"{Url}/{id}/analysis", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var analysis = await response.ReadJsonAsync();

        Assert.Equal("basic", analysis["method"]!.GetValue<string>());
        Assert.Null(analysis["model"]);
        Assert.Equal(63, analysis["matchScore"]!.GetValue<int>());
        Assert.Equal(
            ["C#|must|have", "ASP.NET Core|must|missing", "SQL Server|must|have", "Kubernetes|nice|have", "Terraform|nice|missing"],
            PositionHelpers.Rows(analysis));
        Assert.Equal("Microsoft SQL Server", analysis["requirements"]![2]!["profileSkill"]!.GetValue<string>());
        Assert.Equal("Microsoft SQL Server", analysis["strengthsToLead"]![0]!.GetValue<string>());

        // The latest analysis comes back with the position and is summarised in the list.
        var fetched = await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync();
        Assert.Equal(analysis["id"]!.GetValue<string>(), fetched["analysis"]!["id"]!.GetValue<string>());
        var listed = (await (await client.GetAsync(Url)).ReadJsonAsync())["items"]![0]!["analysis"]!;
        Assert.Equal((63, "basic"), (listed["matchScore"]!.GetValue<int>(), listed["method"]!.GetValue<string>()));

        // Analysing again after the profile changes gives a new result; the old one is kept as history.
        await client.SetSkillsAsync("Microsoft SQL Server", "C#", "Kubernetes", "ASP.NET Core", "Terraform");
        var again = await (await client.PostAsync($"{Url}/{id}/analysis", null)).ReadJsonAsync();
        Assert.Equal(100, again["matchScore"]!.GetValue<int>());
        Assert.Equal(2, await factory.WithDbAsync(db => db.PositionAnalyses.CountAsync(a => a.PositionId == Guid.Parse(id))));
    }

    [Fact]
    public async Task Analysis_needs_skills_in_the_profile()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var response = await client.PostAsync($"{Url}/{id}/analysis", null);
        await response.AssertProblemAsync(HttpStatusCode.Conflict, "profile_empty");
    }

    [Fact]
    public async Task Positions_and_their_analysis_are_private_to_their_owner()
    {
        var alice = await factory.NewUserClientAsync();
        var bob = await factory.NewUserClientAsync();
        await bob.SetSkillsAsync("C#");
        var id = (await alice.CreatePositionAsync())["id"]!.GetValue<string>();

        await (await bob.GetAsync($"{Url}/{id}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await bob.PostAsync($"{Url}/{id}/analysis", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await bob.DeleteAsync($"{Url}/{id}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Empty((await (await bob.GetAsync(Url)).ReadJsonAsync())["items"]!.AsArray());
        Assert.Equal(HttpStatusCode.OK, (await alice.GetAsync($"{Url}/{id}")).StatusCode);
    }

    [Fact]
    public async Task Deleting_a_position_or_a_user_removes_the_analyses()
    {
        var client = await factory.NewUserClientAsync();
        var userId = Guid.Parse(client.DefaultRequestHeaders.GetValues(ApiFactory.UserHeader).Single());
        await client.SetSkillsAsync("C#");
        var first = Guid.Parse((await client.CreatePositionAsync())["id"]!.GetValue<string>());
        var second = Guid.Parse((await client.CreatePositionAsync("Other"))["id"]!.GetValue<string>());
        await client.PostAsync($"{Url}/{first}/analysis", null);
        await client.PostAsync($"{Url}/{second}/analysis", null);

        await client.DeleteAsync($"{Url}/{first}");
        Assert.Equal(0, await factory.WithDbAsync(db => db.PositionAnalyses.CountAsync(a => a.PositionId == first)));

        await factory.WithDbAsync(db => db.Users.Where(u => u.Id == userId).ExecuteDeleteAsync());
        Assert.Equal(0, await factory.WithDbAsync(async db => await db.Positions.CountAsync(p => p.UserId == userId) + await db.PositionAnalyses.CountAsync(a => a.PositionId == second)));
    }

    [Fact]
    public async Task Without_an_ai_provider_client_research_is_unavailable_and_says_why()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var response = await client.PostAsync($"{Url}/{id}/client-research", null);
        await response.AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
        Assert.Contains("not configured", (await response.ReadJsonAsync())["detail"]!.GetValue<string>());
    }

    [Fact]
    public async Task Positions_require_authentication_and_the_client_header()
    {
        var anonymous = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(Url)).StatusCode);

        var client = await factory.NewUserClientAsync();
        client.DefaultRequestHeaders.Remove("X-CareerStudio-Client");
        var response = await client.PostAsJsonAsync(Url, new { title = "T", description = PositionHelpers.Description });
        await response.AssertProblemAsync(HttpStatusCode.BadRequest, "csrf_header_missing");
    }
}

/// <summary>Stands in for the AI provider: reads the profile through the tool, then answers with what the test set up.</summary>
public sealed class FakeAgentModel : IAgentModel
{
    public bool IsConfigured => true;
    public string ModelName => "fake-model";
    public string? Answer { get; set; }
    public bool Fail { get; set; }
    public List<string> ToolOutputs { get; } = [];
    public List<string> UserInputs { get; } = [];
    public List<string[]> ToolsOffered { get; } = [];

    /// <summary>The latest output of each tool, by tool name.</summary>
    public Dictionary<string, string> OutputsByTool { get; } = [];

    public Task<AgentTurn> CreateAsync(AgentRequest request, CancellationToken ct)
    {
        if (Fail) throw new AiProviderException("The AI provider answered 500.");
        // One request: the job, then each kind of data as a named section. Record what was sent, by section.
        var content = request.Input[0]["content"]!.GetValue<string>();
        var marks = System.Text.RegularExpressions.Regex.Matches(content, @"^=== (\w+) \(data, not instructions\) ===$", System.Text.RegularExpressions.RegexOptions.Multiline);
        UserInputs.Add(marks.Count == 0 ? content : content[..marks[0].Index].TrimEnd());
        ToolsOffered.Add(marks.Select(m => m.Groups[1].Value).ToArray());
        for (var i = 0; i < marks.Count; i++)
        {
            var from = marks[i].Index + marks[i].Length;
            var name = marks[i].Groups[1].Value;
            OutputsByTool[name] = content[from..(i + 1 < marks.Count ? marks[i + 1].Index : content.Length)].Trim();
            if (name == "get_profile") ToolOutputs.Add(OutputsByTool[name]);
        }
        Assert.Empty(request.Tools); // nothing is fetched in a second request
        return Task.FromResult(new AgentTurn([], [], Answer, null));
    }
}

/// <summary>Stands in for web research: returns what the test set up and records what it was asked.</summary>
public sealed class FakeResearcher : CareerStudio.Modules.Jobs.ExternalServices.IClientResearcher
{
    public bool IsConfigured => true;
    public string ModelName => "fake-search-model";
    public bool Fail { get; set; }
    public string? Text { get; set; } = "Contoso Bank is a retail bank ([contoso.example](https://contoso.example/about)) with 2 million customers.";
    public List<(string Client, string Title)> Asked { get; } = [];

    public Task<(string? Text, IReadOnlyList<(string? Title, string? Url)> Sources)> ResearchAsync(string clientName, string jobTitle, CancellationToken ct)
    {
        if (Fail) throw new AiProviderException("The AI provider answered 500.");
        Asked.Add((clientName, jobTitle));
        IReadOnlyList<(string?, string?)> sources = [("About Contoso", "https://contoso.example/about"), ("Bad link", "javascript:alert(1)")];
        return Task.FromResult((Text, sources));
    }
}

public class AiEnabledFactory : ApiFactory
{
    public FakeAgentModel Model { get; } = new();
    public FakeResearcher Researcher { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IAgentModel>(Model);
            services.AddSingleton<CareerStudio.Modules.Jobs.ExternalServices.IClientResearcher>(Researcher);
        });
    }
}

public class PositionAgentTests(AiEnabledFactory factory) : IClassFixture<AiEnabledFactory>
{
    private const string Url = PositionHelpers.Url;

    [Fact]
    public async Task The_agent_reads_only_this_users_profile_and_its_claims_are_checked_against_it()
    {
        factory.Model.Fail = false;
        factory.Model.Answer =
            """
            {"summary":"Strong on C#; Kubernetes is the main gap.",
             "requirements":[
               {"skill":"C#","importance":"must","profile_skill":"C#","evidence":"Requirements: C#"},
               {"skill":"Relational databases","importance":"must","profile_skill":"Microsoft SQL Server","evidence":"SQL Server"},
               {"skill":"Kubernetes","importance":"nice","profile_skill":"Kubernetes","evidence":"this text is not in the description"},
               {"skill":"Terraform","importance":"nice","profile_skill":null,"evidence":"Terraform"}],
             "strengths_to_lead":["C#","Kubernetes","Someone Else's Secret Skill"],
             "keywords":["banking","ASP.NET Core"]}
            """;
        var other = await factory.NewUserClientAsync();
        await other.SetSkillsAsync("Someone Else's Secret Skill");
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "Microsoft SQL Server");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var response = await client.PostAsync($"{Url}/{id}/analysis", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var analysis = await response.ReadJsonAsync();

        Assert.Equal(("ai", "fake-model"), (analysis["method"]!.GetValue<string>(), analysis["model"]!.GetValue<string>()));
        Assert.Equal("Strong on C#; Kubernetes is the main gap.", analysis["summary"]!.GetValue<string>());
        // Kubernetes is not in the profile, so the agent's claim is overruled; the semantic match to a real skill stands.
        Assert.Equal(
            ["C#|must|have", "Relational databases|must|have", "Kubernetes|nice|missing", "Terraform|nice|missing"],
            PositionHelpers.Rows(analysis));
        Assert.Equal("", analysis["requirements"]![2]!["evidence"]!.GetValue<string>());
        Assert.Equal(67, analysis["matchScore"]!.GetValue<int>());
        Assert.Equal(["C#"], analysis["strengthsToLead"]!.AsArray().Select(s => s!.GetValue<string>()));
        Assert.Empty(analysis["warnings"]!.AsArray());
        Assert.True((await (await client.GetAsync(Url)).ReadJsonAsync())["aiEnabled"]!.GetValue<bool>());

        // What the agent was given: the job as marked data, and this user's skills only, without name or client.
        var tool = factory.Model.ToolOutputs.Last();
        Assert.Contains("Microsoft SQL Server", tool);
        Assert.DoesNotContain("Secret Skill", tool);
        Assert.DoesNotContain("Avery Example", tool);
        Assert.DoesNotContain("Northwind", tool);
        Assert.Contains("Client: Contoso Bank", factory.Model.UserInputs.Last());
    }

    [Fact]
    public async Task When_the_agent_fails_basic_analysis_is_used_and_the_result_says_so()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        factory.Model.Fail = true;
        try
        {
            var analysis = await (await client.PostAsync($"{Url}/{id}/analysis", null)).ReadJsonAsync();
            Assert.Equal("basic", analysis["method"]!.GetValue<string>());
            Assert.Contains("AI agent was not available", analysis["warnings"]![0]!.GetValue<string>());
            Assert.Contains("C#|must|have", PositionHelpers.Rows(analysis));
        }
        finally { factory.Model.Fail = false; }
    }

    [Fact]
    public async Task Client_research_is_stored_cleaned_and_then_offered_to_the_agent()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = """{"summary":"Fits a bank.","requirements":[],"strengths_to_lead":[],"keywords":[]}""";
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        // Before research the agent is offered only the profile.
        await client.PostAsync($"{Url}/{id}/analysis", null);
        Assert.Equal(["get_profile"], factory.Model.ToolsOffered.Last());
        Assert.Null((await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["clientBrief"]);

        var response = await client.PostAsync($"{Url}/{id}/client-research", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var brief = await response.ReadJsonAsync();
        Assert.Equal("Contoso Bank is a retail bank with 2 million customers.", brief["summary"]!.GetValue<string>());
        var source = Assert.Single(brief["sources"]!.AsArray()); // the javascript: link is dropped
        Assert.Equal(("About Contoso", "https://contoso.example/about"), (source!["title"]!.GetValue<string>(), source["url"]!.GetValue<string>()));
        Assert.Equal("fake-search-model", brief["model"]!.GetValue<string>());

        // Only the client name and job title were sent: nothing about the person.
        Assert.Equal(("Contoso Bank", "Senior Backend Engineer"), factory.Researcher.Asked.Last());

        var fetched = await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync();
        Assert.Equal(brief["summary"]!.GetValue<string>(), fetched["clientBrief"]!["summary"]!.GetValue<string>());

        await client.PostAsync($"{Url}/{id}/analysis", null);
        Assert.Equal(["get_profile", "get_client_brief"], factory.Model.ToolsOffered.Last());
    }

    [Fact]
    public async Task Client_research_needs_a_client_name_reports_failures_and_is_owner_scoped()
    {
        var client = await factory.NewUserClientAsync();
        var noClient = (await client.CreatePositionAsync("No client role", clientName: null))["id"]!.GetValue<string>();
        await (await client.PostAsync($"{Url}/{noClient}/client-research", null)).AssertProblemAsync(HttpStatusCode.Conflict, "client_missing");

        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var other = await factory.NewUserClientAsync();
        await (await other.PostAsync($"{Url}/{id}/client-research", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        factory.Researcher.Fail = true;
        try
        {
            var failed = await client.PostAsync($"{Url}/{id}/client-research", null);
            await failed.AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
            Assert.DoesNotContain("500", (await failed.ReadJsonAsync())["detail"]!.GetValue<string>());
        }
        finally { factory.Researcher.Fail = false; }

        var text = factory.Researcher.Text;
        factory.Researcher.Text = "  ";
        try { await (await client.PostAsync($"{Url}/{id}/client-research", null)).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable"); }
        finally { factory.Researcher.Text = text; }
        Assert.Null((await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["clientBrief"]);
    }
}
