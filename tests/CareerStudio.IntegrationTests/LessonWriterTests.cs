using System.Net;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Shared.Persistence;
using CareerStudio.UnitTests.Learning;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

public sealed class LessonWriterFactory : ApiFactory
{
    public const string OwnerEmail = "owner@example.test";
    public FakeAgentModel Model { get; } = new();

    protected override Dictionary<string, string?> ExtraSettings => new() { ["Auth:Mode"] = "Accounts", ["Auth:OwnerEmail"] = OwnerEmail, ["RateLimit:ImportsPerMinute"] = "100000" };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IAgentModel>(Model));
    }

    /// <summary>A client signed in as the application's owner.</summary>
    public async Task<HttpClient> OwnerClientAsync()
    {
        var id = Guid.Parse("00000000-0000-7000-8000-00000000c0de");
        await using (var scope = Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>().EnsureUserAsync(id, OwnerEmail, "test:owner");
        var client = CreateClient();
        client.DefaultRequestHeaders.Add(UserHeader, id.ToString());
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        return client;
    }
}

public class LessonWriterTests(LessonWriterFactory factory) : IClassFixture<LessonWriterFactory>
{
    private const string Url = "/api/v1/learning/lessons";
    private static object Ask(string topic = "What x = x + 1 does, step by step, for someone new to variables.") => new
    {
        course = "javascript", courseTitle = "JavaScript", module = "js-values", moduleTitle = "Values and variables", kind = "code", topic,
        existing = new[] { new { slug = "js-closures", title = "Closures: functions that remember" } },
    };
    private static async Task<JsonArray> ListAsync(HttpClient client) => (await (await client.GetAsync(Url)).ReadJsonAsync())["items"]!.AsArray();

    [Fact]
    public async Task The_owner_has_a_lesson_written_reads_it_as_a_draft_and_publishes_it_for_everyone()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = SampleLesson.Json("Adding one to a variable");
        var owner = await factory.OwnerClientAsync();
        var reader = await factory.NewUserClientAsync();

        var written = await (await owner.SendJsonAsync(HttpMethod.Post, Url, Ask())).ReadJsonAsync();
        Assert.Equal(("draft", "javascript", "js-values", "javascript-adding-one-to-a-variable", "fake-model"),
            (written["status"]!.GetValue<string>(), written["course"]!.GetValue<string>(), written["module"]!.GetValue<string>(), written["slug"]!.GetValue<string>(), written["model"]!.GetValue<string>()));
        // What is kept is the lesson in the web application's shape, with its place filled in.
        Assert.Equal("javascript-adding-one-to-a-variable", written["lesson"]!["slug"]!.GetValue<string>());
        Assert.Equal(6, written["lesson"]!["steps"]!.AsArray().Count);
        // The model was told where the lesson belongs and what exists, and nothing about any person.
        var sent = factory.Model.UserInputs.Last();
        Assert.Contains("Course: JavaScript", sent);
        Assert.Contains("Closures: functions that remember", sent);
        Assert.DoesNotContain("@", sent);

        // A draft is the owner's alone.
        Assert.Single(await ListAsync(owner));
        Assert.Empty(await ListAsync(reader));

        var id = written["id"]!.GetValue<string>();
        var published = await (await owner.PostAsync($"{Url}/{id}/publish", null)).ReadJsonAsync();
        Assert.Equal("published", published["status"]!.GetValue<string>());
        Assert.Equal("Adding one to a variable", Assert.Single(await ListAsync(reader))!["title"]!.GetValue<string>());

        // A second lesson with the same title gets a name of its own.
        var again = await (await owner.SendJsonAsync(HttpMethod.Post, Url, Ask())).ReadJsonAsync();
        Assert.Equal("javascript-adding-one-to-a-variable-2", again["slug"]!.GetValue<string>());

        // Taking one back hides it again; removing it removes it.
        await owner.PostAsync($"{Url}/{id}/unpublish", null);
        Assert.Empty(await ListAsync(reader));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"{Url}/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"{Url}/{again["id"]!.GetValue<string>()}")).StatusCode);
        Assert.Empty(await ListAsync(owner));
    }

    [Fact]
    public async Task Only_the_owner_may_have_lessons_written_published_or_removed()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = SampleLesson.Json("Owner only");
        var owner = await factory.OwnerClientAsync();
        var other = await factory.NewUserClientAsync();
        var id = (await (await owner.SendJsonAsync(HttpMethod.Post, Url, Ask())).ReadJsonAsync())["id"]!.GetValue<string>();
        var asked = factory.Model.UserInputs.Count;

        await (await other.SendJsonAsync(HttpMethod.Post, Url, Ask())).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.PostAsync($"{Url}/{id}/publish", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.DeleteAsync($"{Url}/{id}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(asked, factory.Model.UserInputs.Count); // the AI was not called for them
        await (await factory.CreateClient().GetAsync(Url)).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await owner.DeleteAsync($"{Url}/{id}");
    }

    [Fact]
    public async Task A_lesson_that_fails_the_checks_is_not_kept_and_what_is_asked_for_is_checked_first()
    {
        var owner = await factory.OwnerClientAsync();
        var before = (await ListAsync(owner)).Count;

        // Too little said, or no kind chosen: refused before any AI call.
        var asked = factory.Model.UserInputs.Count;
        var bad = await owner.SendJsonAsync(HttpMethod.Post, Url, new { course = "javascript", courseTitle = "JavaScript", module = "js-values", moduleTitle = "Values", kind = "poem", topic = "x" });
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Equal(asked, factory.Model.UserInputs.Count);

        // The model returns a lesson with every right answer in one place and a step with nothing to show.
        var unfit = JsonNode.Parse(SampleLesson.Json("Unfit"))!;
        foreach (var q in unfit["quiz"]!.AsArray()) q!["answer"] = 0;
        unfit["steps"]![1]!["code"] = null;
        factory.Model.Fail = false;
        factory.Model.Answer = unfit.ToJsonString();
        asked = factory.Model.UserInputs.Count;
        await (await owner.SendJsonAsync(HttpMethod.Post, Url, Ask())).AssertProblemAsync(HttpStatusCode.Conflict, "lesson_unfit");
        // It was sent back once with what was wrong, and no more than once.
        Assert.Equal(asked + 2, factory.Model.UserInputs.Count);
        Assert.Contains("did not pass these checks", factory.Model.UserInputs.Last());
        Assert.Contains("same position", factory.Model.UserInputs.Last());

        // The provider failing is said plainly, and nothing is kept either way.
        factory.Model.Fail = true;
        await (await owner.SendJsonAsync(HttpMethod.Post, Url, Ask())).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
        factory.Model.Fail = false;
        Assert.Equal(before, (await ListAsync(owner)).Count);
    }
}
