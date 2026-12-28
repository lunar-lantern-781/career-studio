using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.IntegrationTests;

/// <summary>
/// Hosts the real API against a throwaway SQL Server database (created per test run, dropped afterwards).
/// Requires the dev database container: docker compose -f infra/docker-compose.yml up -d sql
/// Override the server with CAREERSTUDIO_TEST_SQL (a connection string without a Database).
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string UserHeader = "X-Test-User";

    private readonly string _database = $"CareerStudio_Test_{Guid.NewGuid():N}";
    public string StorageRoot { get; } = Path.Combine(Path.GetTempPath(), $"careerstudio-test-{Guid.NewGuid():N}");

    protected virtual Dictionary<string, string?> ExtraSettings => [];

    /// <summary>Stands in for the real mail sender in every test host: records what would have been sent, and reaches nothing.</summary>
    public FakeMailSender MailSender { get; } = new();

    /// <summary>
    /// Stands in for OpenAI's embeddings in every test host, so no test can reach it. Finding jobs by meaning is off in
    /// every host unless a test switches it on, and then nothing fills in the background: a test asks for a round.
    /// </summary>
    public FakeJobEmbedder Embedder { get; } = new();

    /// <summary>False for the tests of real sign-in, which must not have the header shortcut available.</summary>
    protected virtual bool HeaderSignIn => true;

    private string ConnectionString
    {
        get
        {
            var server = Environment.GetEnvironmentVariable("CAREERSTUDIO_TEST_SQL")
                ?? "Server=localhost,14350;User Id=sa;Password=CareerStudio_dev_1!;TrustServerCertificate=True;Encrypt=True";
            return $"{server.TrimEnd(';')};Database={_database}";
        }
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        // UseSetting (not ConfigureAppConfiguration) so values read eagerly in Program.cs see them too.
        builder.UseSetting("ConnectionStrings:CareerStudio", ConnectionString);
        builder.UseSetting("Storage:RootPath", StorageRoot);
        builder.UseSetting("RateLimit:PermitsPerMinute", "100000");
        // Tests share one day and one database per factory; only the tests of the limit itself set one.
        builder.UseSetting("Ai:DailyRunsPerAccount", "0");
        builder.UseSetting("Ai:DailyRunsTotal", "0");
        // Boards are read when a test asks, never on the schedule, and without waits between tries.
        builder.UseSetting("JobInventory:Schedule", "false");
        // Old send records are removed when a test asks, not on the clock.
        builder.UseSetting("Mail:CleanupSchedule", "false");
        builder.UseSetting("JobSemantic:Enabled", "false");
        builder.UseSetting("JobSemantic:Schedule", "false");
        builder.UseSetting("JobInventory:RetryBaseMilliseconds", "0");
        builder.UseSetting("JobInventory:HostGapMilliseconds", "0");
        foreach (var (k, v) in ExtraSettings) builder.UseSetting(k, v);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<CareerStudio.Modules.Inbox.ExternalServices.IMailSender>(MailSender);
            services.AddSingleton<CareerStudio.Modules.Jobs.ExternalServices.IJobEmbedder>(Embedder);
        });
        if (HeaderSignIn) builder.ConfigureTestServices(services =>
        {
            services.AddAuthentication(TestAuthHandler.SchemeName)
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, null);
        });
    }

    public async Task InitializeAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>().InitializeAsync(migrate: true, seedLocalUser: false);
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await using (var scope = Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<CareerStudioDbContext>().Database.EnsureDeletedAsync();
        }
        if (Directory.Exists(StorageRoot)) Directory.Delete(StorageRoot, recursive: true);
        await base.DisposeAsync();
    }

    /// <summary>A client authenticated as a brand-new user, so tests never see each other's data.</summary>
    public async Task<HttpClient> NewUserClientAsync()
    {
        var userId = Guid.CreateVersion7();
        await using (var scope = Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>()
                .EnsureUserAsync(userId, $"{userId:N}@example.test", $"test:{userId:N}");
        }
        var client = CreateClient();
        client.DefaultRequestHeaders.Add(UserHeader, userId.ToString());
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        return client;
    }

    public async Task<T> WithDbAsync<T>(Func<CareerStudioDbContext, Task<T>> action)
    {
        await using var scope = Services.CreateAsyncScope();
        return await action(scope.ServiceProvider.GetRequiredService<CareerStudioDbContext>());
    }
}

/// <summary>Test-only scheme: the caller is whoever the X-Test-User header says. No header → 401.</summary>
public sealed class TestAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Test";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(ApiFactory.UserHeader, out var value) || !Guid.TryParse(value, out var id))
            return Task.FromResult(AuthenticateResult.NoResult());

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], SchemeName);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
    }
}

[CollectionDefinition(Name)]
public class ApiCollection : ICollectionFixture<ApiFactory>
{
    public const string Name = "api";
}

/// <summary>Small JSON helpers so tests read like the HTTP contract.</summary>
public static class Http
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<JsonObject> ReadJsonAsync(this HttpResponseMessage response) =>
        JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject(); // buffered: safe to read twice

    public static string ETagOf(this HttpResponseMessage response) =>
        response.Headers.ETag?.Tag ?? throw new InvalidOperationException("Response has no ETag.");

    public static async Task<(JsonObject Body, string ETag)> CreateResumeAsync(this HttpClient client, string name = "Test resume", string? targetRole = null)
    {
        var response = await client.PostAsJsonAsync("/api/v1/resumes", new { name, targetRole });
        Assert.Equal(System.Net.HttpStatusCode.Created, response.StatusCode);
        return (await response.ReadJsonAsync(), response.ETagOf());
    }

    public static Task<HttpResponseMessage> SendJsonAsync(this HttpClient client, HttpMethod method, string url, object? body, string? ifMatch = null)
    {
        var request = new HttpRequestMessage(method, url);
        if (body is not null) request.Content = JsonContent.Create(body, options: Json);
        if (ifMatch is not null) request.Headers.TryAddWithoutValidation("If-Match", ifMatch);
        return client.SendAsync(request);
    }

    public static Task<HttpResponseMessage> PutResumeAsync(this HttpClient client, JsonObject resume, string etag) =>
        client.SendJsonAsync(HttpMethod.Put, $"/api/v1/resumes/{resume["id"]}",
            new { name = resume["name"], content = resume["content"], design = resume["design"] }, etag);

    public static async Task AssertProblemAsync(this HttpResponseMessage response, System.Net.HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.ReadJsonAsync();
        Assert.Equal(code, body["code"]?.GetValue<string>());
        Assert.NotNull(body["traceId"]);
    }
}
