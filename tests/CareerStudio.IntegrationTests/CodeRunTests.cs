using System.Net;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Learning.ExternalServices;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>Stands in for the paid code-running service and remembers what it was asked to run.</summary>
public sealed class FakeCodeRunner : ICodeRunner
{
    public bool IsConfigured { get; set; } = true;
    public bool Fail { get; set; }
    public IReadOnlyCollection<string> Languages => ["csharp", "python"];
    public List<(string Language, string Code, string? Stdin)> Asked { get; } = [];

    public Task<CodeRunResult> RunAsync(string language, string code, string? stdin, CancellationToken ct)
    {
        if (Fail) throw new CodeRunnerException("The code-running service answered 500.");
        lock (Asked) Asked.Add((language, code, stdin));
        return Task.FromResult(code.Contains("does not compile")
            ? new CodeRunResult(RunOutcomes.CompileError, "", "", "Main.cs(1,1): error CS0103: nope", null)
            : new CodeRunResult(RunOutcomes.Ok, "15\n", "", "", 40));
    }
}

public class CodeRunFactory : ApiFactory
{
    public FakeCodeRunner Runner { get; } = new();

    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["CodeRunner:DailyRunsPerAccount"] = "3",
        ["CodeRunner:DailyRunsTotal"] = "4",
        ["RateLimit:ImportsPerMinute"] = "100000",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<ICodeRunner>(Runner));
    }
}

public class CodeRunTests(CodeRunFactory factory) : IClassFixture<CodeRunFactory>
{
    private const string Url = "/api/v1/learning/run";
    private static Task<HttpResponseMessage> RunAsync(HttpClient client, string code, string language = "csharp") => client.SendJsonAsync(HttpMethod.Post, Url, new { language, code });

    [Fact]
    public async Task A_program_is_run_by_the_service_and_runs_are_limited_per_account_and_in_total()
    {
        factory.Runner.Fail = false;
        factory.Runner.IsConfigured = true;
        var client = await factory.NewUserClientAsync();

        var status = await (await client.GetAsync(Url)).ReadJsonAsync();
        Assert.True(status["configured"]!.GetValue<bool>());
        Assert.Equal(["csharp", "python"], status["languages"]!.AsArray().Select(l => l!.GetValue<string>()));
        Assert.Equal(3, status["runsLeftToday"]!.GetValue<int>());

        var ran = await (await RunAsync(client, "Console.WriteLine(5 * 3);")).ReadJsonAsync();
        Assert.Equal(("ok", "15\n", 2), (ran["outcome"]!.GetValue<string>(), ran["stdout"]!.GetValue<string>(), ran["runsLeftToday"]!.GetValue<int>()));
        Assert.Equal(("csharp", "Console.WriteLine(5 * 3);"), (factory.Runner.Asked.Last().Language, factory.Runner.Asked.Last().Code));

        // A program the compiler refuses is an answer, not a failure, and counts as a run.
        var refused = await (await RunAsync(client, "this does not compile")).ReadJsonAsync();
        Assert.Equal(("compile_error", "Main.cs(1,1): error CS0103: nope"), (refused["outcome"]!.GetValue<string>(), refused["compileOutput"]!.GetValue<string>()));

        // Three a day for an account here.
        await RunAsync(client, "third");
        var asked = factory.Runner.Asked.Count;
        await (await RunAsync(client, "fourth")).AssertProblemAsync(HttpStatusCode.TooManyRequests, "run_limit_reached");
        Assert.Equal(asked, factory.Runner.Asked.Count);

        // Four a day for everyone together: another account gets the one that is left.
        var other = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.OK, (await RunAsync(other, "one more")).StatusCode);
        await (await RunAsync(other, "too many")).AssertProblemAsync(HttpStatusCode.TooManyRequests, "run_limit_reached");
    }
}

/// <summary>On its own copy, so the daily allowance used above does not get in the way.</summary>
public class CodeRunRefusalTests(CodeRunFactory factory) : IClassFixture<CodeRunFactory>
{
    private const string Url = "/api/v1/learning/run";

    [Fact]
    public async Task What_is_asked_for_is_checked_and_a_failure_of_the_service_costs_nothing()
    {
        factory.Runner.Fail = false;
        factory.Runner.IsConfigured = true;
        var client = await factory.NewUserClientAsync();

        var bad = await client.SendJsonAsync(HttpMethod.Post, Url, new { language = "cobol", code = "", stdin = new string('x', 4001) });
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Equal(["code", "language", "stdin"], (await bad.ReadJsonAsync())["errors"]!.AsObject().Select(e => e.Key).Order());
        await (await client.SendJsonAsync(HttpMethod.Post, Url, new { language = "csharp", code = new string('x', 20_001) })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Empty(factory.Runner.Asked);

        // The service failing is said plainly and does not use up a run.
        factory.Runner.Fail = true;
        await (await client.SendJsonAsync(HttpMethod.Post, Url, new { language = "csharp", code = "x" })).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
        factory.Runner.Fail = false;
        Assert.Equal(3, (await (await client.GetAsync(Url)).ReadJsonAsync())["runsLeftToday"]!.GetValue<int>());

        // Without a service: the page is told so, and a run is refused rather than pretended.
        factory.Runner.IsConfigured = false;
        var status = await (await client.GetAsync(Url)).ReadJsonAsync();
        Assert.False(status["configured"]!.GetValue<bool>());
        Assert.Empty(status["languages"]!.AsArray());
        await (await client.SendJsonAsync(HttpMethod.Post, Url, new { language = "csharp", code = "x" })).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
        factory.Runner.IsConfigured = true;

        await (await factory.CreateClient().GetAsync(Url)).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }
}

/// <summary>On its own copy: this one uses the allowance up on purpose.</summary>
public class CodeRunRaceTests(CodeRunFactory factory) : IClassFixture<CodeRunFactory>
{
    [Fact]
    public async Task Runs_sent_at_the_same_moment_cannot_slip_past_the_days_number_and_a_failed_run_gives_its_place_back()
    {
        factory.Runner.Fail = false;
        var client = await factory.NewUserClientAsync();
        Task<HttpResponseMessage> Run() => client.SendJsonAsync(HttpMethod.Post, "/api/v1/learning/run", new { language = "csharp", code = "System.Console.WriteLine(15);" });

        // A run the service fails is not counted.
        factory.Runner.Fail = true;
        try { Assert.Equal(HttpStatusCode.ServiceUnavailable, (await Run()).StatusCode); }
        finally { factory.Runner.Fail = false; }
        Assert.Equal(3, (await (await client.GetAsync("/api/v1/learning/run")).ReadJsonAsync())["runsLeftToday"]!.GetValue<int>());

        // Three runs a day for an account. Ten at once: three run, seven are refused.
        var asked = factory.Runner.Asked.Count;
        var answers = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => Run()));
        Assert.Equal(3, answers.Count(a => a.StatusCode == HttpStatusCode.OK));
        Assert.Equal(7, answers.Count(a => a.StatusCode == HttpStatusCode.TooManyRequests));
        Assert.Equal(asked + 3, factory.Runner.Asked.Count);
    }
}
