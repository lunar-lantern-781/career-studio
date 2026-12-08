using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace CareerStudio.IntegrationTests;

[Collection(ApiCollection.Name)]
public class SecurityTests(ApiFactory factory)
{
    [Fact]
    public async Task Another_users_resume_is_indistinguishable_from_a_missing_one()
    {
        var owner = await factory.NewUserClientAsync();
        var intruder = await factory.NewUserClientAsync();
        var (resume, etag) = await owner.CreateResumeAsync("Private");
        var url = $"/api/v1/resumes/{resume["id"]}";

        var attempts = new[]
        {
            await intruder.GetAsync(url),
            await intruder.PutResumeAsync(resume, etag),
            await intruder.SendJsonAsync(HttpMethod.Patch, url, new { name = "Hijacked" }, etag),
            await intruder.SendJsonAsync(HttpMethod.Post, $"{url}/duplicate", null),
            await intruder.PostAsync($"{url}/archive", null),
            await intruder.PostAsync($"{url}/restore", null),
            await intruder.GetAsync($"{url}/revisions"),
            await intruder.GetAsync($"{url}/revisions/{resume["revisionId"]}"),
            await intruder.DeleteAsync(url),
        };

        foreach (var response in attempts)
            await response.AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        Assert.Equal(0, (await (await intruder.GetAsync("/api/v1/resumes")).ReadJsonAsync())["total"]!.GetValue<int>());
        var stillThere = await owner.GetAsync(url);
        Assert.Equal(etag, stillThere.ETagOf());
        Assert.Equal("Private", (await stillThere.ReadJsonAsync())["name"]!.GetValue<string>());
    }

    [Fact]
    public async Task Duplicate_cannot_copy_a_revision_from_another_resume()
    {
        var owner = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        var (theirs, _) = await other.CreateResumeAsync("Theirs");
        var (mine, _) = await owner.CreateResumeAsync("Mine");

        var response = await owner.SendJsonAsync(HttpMethod.Post, $"/api/v1/resumes/{mine["id"]}/duplicate",
            new { revisionId = theirs["revisionId"]!.GetValue<string>() });

        await response.AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Unauthenticated_requests_get_401()
    {
        var anonymous = factory.CreateClient();
        await (await anonymous.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }

    [Fact]
    public async Task Unsafe_methods_without_the_client_header_are_rejected()
    {
        var client = await factory.NewUserClientAsync();
        client.DefaultRequestHeaders.Remove("X-CareerStudio-Client");

        var response = await client.PostAsJsonAsync("/api/v1/resumes", new { name = "CSRF" });

        await response.AssertProblemAsync(HttpStatusCode.BadRequest, "csrf_header_missing");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/resumes")).StatusCode); // safe methods unaffected
    }

    [Fact]
    public async Task Cross_origin_requests_are_not_granted_cors_access()
    {
        var client = await factory.NewUserClientAsync();
        var preflight = new HttpRequestMessage(HttpMethod.Options, "/api/v1/resumes");
        preflight.Headers.Add("Origin", "https://evil.example");
        preflight.Headers.Add("Access-Control-Request-Method", "POST");
        preflight.Headers.Add("Access-Control-Request-Headers", "x-careerstudio-client");

        var response = await client.SendAsync(preflight);

        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Theory]
    [InlineData("{ not json")]
    [InlineData("""{"name": 42}""")]
    [InlineData("[]")]
    public async Task Malformed_json_returns_400_problem(string body)
    {
        var client = await factory.NewUserClientAsync();
        var response = await client.PostAsync("/api/v1/resumes", new StringContent(body, Encoding.UTF8, "application/json"));
        await response.AssertProblemAsync(HttpStatusCode.BadRequest, "malformed_request");
    }

    [Fact]
    public async Task Oversized_content_is_rejected()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();
        resume["content"]!["contact"]!["fullName"] = new string('x', 2 * 1024 * 1024);
        var response = await client.PutResumeAsync(resume, etag);
        Assert.Contains(response.StatusCode, new[] { HttpStatusCode.RequestEntityTooLarge, HttpStatusCode.UnprocessableEntity });
    }

    [Fact]
    public async Task Responses_carry_security_headers_and_a_correlation_id()
    {
        var client = await factory.NewUserClientAsync();
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/resumes");
        request.Headers.Add("X-Correlation-Id", "test-correlation-123");

        var response = await client.SendAsync(request);

        Assert.Equal("test-correlation-123", response.Headers.GetValues("X-Correlation-Id").Single());
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", response.Headers.GetValues("X-Frame-Options").Single());
        Assert.True(response.Headers.CacheControl!.NoStore);

        var unsafeId = new HttpRequestMessage(HttpMethod.Get, "/api/v1/resumes");
        unsafeId.Headers.TryAddWithoutValidation("X-Correlation-Id", "bad id with spaces <script>");
        var generated = (await client.SendAsync(unsafeId)).Headers.GetValues("X-Correlation-Id").Single();
        Assert.Matches("^[a-f0-9]{32}$", generated);
    }

    [Fact]
    public async Task Health_endpoints_are_public()
    {
        var anonymous = factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/health/live")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/health/ready")).StatusCode);
    }

    [Fact]
    public async Task Unknown_routes_and_bad_ids_return_404_problems()
    {
        var client = await factory.NewUserClientAsync();
        await (await client.GetAsync("/api/v1/resumes/not-a-guid")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await client.GetAsync($"/api/v1/resumes/{Guid.NewGuid()}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }
}

public class RateLimitedFactory : ApiFactory
{
    protected override Dictionary<string, string?> ExtraSettings => new() { ["RateLimit:PermitsPerMinute"] = "3" };
}

public class RateLimitTests(RateLimitedFactory factory) : IClassFixture<RateLimitedFactory>
{
    [Fact]
    public async Task Exceeding_the_limit_returns_429_with_retry_after()
    {
        var client = await factory.NewUserClientAsync();
        var last = await client.GetAsync("/api/v1/resumes");
        for (var i = 0; i < 3; i++) last = await client.GetAsync("/api/v1/resumes");

        await last.AssertProblemAsync(HttpStatusCode.TooManyRequests, "rate_limited");
        Assert.True(last.Headers.Contains("Retry-After"));
    }
}

public class AuthConfigurationTests
{
    [Fact]
    public void Local_single_user_auth_refuses_to_start_outside_development()
    {
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseEnvironment("Production");
            b.UseSetting("Auth:Mode", "LocalSingleUser");
            b.UseSetting("ConnectionStrings:CareerStudio", "Server=invalid");
            b.UseSetting("Storage:RootPath", Path.GetTempPath());
        });

        var ex = Assert.Throws<InvalidOperationException>(() => factory.CreateClient());
        Assert.Contains("LocalSingleUser", ex.Message);
    }
}
