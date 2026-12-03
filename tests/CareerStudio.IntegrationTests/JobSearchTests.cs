using System.Net;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>Stands in for the paid listings service and counts how often it is asked.</summary>
public sealed class FakeJobSearch : IJobSearchProvider
{
    public bool IsConfigured { get; set; } = true;
    public bool Fail { get; set; }
    public List<JobQuery> Asked { get; } = [];
    /// <summary>When set, what the service answers with instead of its one usual listing.</summary>
    public IReadOnlyList<JobListing>? Listings { get; set; }

    public Task<JobSearchPage> SearchAsync(JobQuery query, CancellationToken ct)
    {
        if (Fail) throw new JobSearchException("The job listings service answered 500.");
        lock (Asked) Asked.Add(query);
        IReadOnlyList<JobListing> found =
        [
            new("job-1", $"Senior {query.Keywords}", "Contoso Mutual", query.Location ?? "Chicago, IL, US", query.Remote, new DateTime(2026, 12, 1, 15, 0, 0, DateTimeKind.Utc),
                "LinkedIn", "https://jobs.example/apply/1", "Build services in C# and run them on Azure.", "FULLTIME", "$120,000 to 150,000 a year"),
        ];
        return Task.FromResult(new JobSearchPage(Listings ?? found, query.Cursor is null ? "after-first" : null));
    }

    public int Count
    {
        get { lock (Asked) return Asked.Count; }
    }
}

public class JobSearchFactory : ApiFactory
{
    public FakeJobSearch Jobs { get; } = new();
    protected virtual string Pages => "1";

    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["JobSearch:DailySearchesPerAccount"] = "3",
        ["JobSearch:MonthlySearches"] = "5",
        ["JobSearch:PagesPerSearch"] = Pages,
        ["RateLimit:ImportsPerMinute"] = "100000",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IJobSearchProvider>(Jobs));
    }
}

public class JobSearchTests(JobSearchFactory factory) : IClassFixture<JobSearchFactory>
{
    private const string Url = "/api/v1/job-search";
    private static async Task<JsonObject> SearchAsync(HttpClient client, string query) => await (await client.GetAsync($"{Url}?{query}")).ReadJsonAsync();

    [Fact]
    public async Task Listings_are_kept_so_the_same_search_is_not_paid_for_twice_and_new_searches_are_limited()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        var client = await factory.NewUserClientAsync();
        var asked = factory.Jobs.Count;

        var first = await SearchAsync(client, "keywords=Backend%20Engineer&location=Chicago%2C%20IL&posted=week");
        Assert.True(first["configured"]!.GetValue<bool>());
        Assert.False(first["fromKept"]!.GetValue<bool>());
        Assert.Equal(2, first["searchesLeftToday"]!.GetValue<int>());
        var job = Assert.Single(first["items"]!.AsArray())!;
        Assert.Equal(("Senior Backend Engineer", "Contoso Mutual", "https://jobs.example/apply/1"),
            (job["title"]!.GetValue<string>(), job["company"]!.GetValue<string>(), job["applyUrl"]!.GetValue<string>()));
        Assert.Equal(new JobQuery("Backend Engineer", "Chicago, IL", false, "week"), factory.Jobs.Asked.Last());

        // The same search again, in other capitals, and by another account: answered from what was kept.
        var again = await SearchAsync(client, "keywords=backend%20engineer&location=chicago%2C%20il&posted=week");
        Assert.True(again["fromKept"]!.GetValue<bool>());
        Assert.Equal(2, again["searchesLeftToday"]!.GetValue<int>());
        var other = await factory.NewUserClientAsync();
        Assert.True((await SearchAsync(other, "keywords=Backend%20Engineer&location=Chicago%2C%20IL&posted=week"))["fromKept"]!.GetValue<bool>());
        Assert.Equal(asked + 1, factory.Jobs.Count);

        // Three new searches a day for this account; a kept one still opens after that.
        await SearchAsync(client, "keywords=Data%20Engineer");
        await SearchAsync(client, "keywords=Backend%20Engineer&remote=true");
        Assert.True(factory.Jobs.Asked.Last().Remote);
        await (await client.GetAsync($"{Url}?keywords=Platform%20Engineer")).AssertProblemAsync(HttpStatusCode.TooManyRequests, "search_limit_reached");
        Assert.True((await SearchAsync(client, "keywords=Data%20Engineer"))["fromKept"]!.GetValue<bool>());
        Assert.Equal(asked + 3, factory.Jobs.Count);

        // Five new searches a month for everyone together: three are used, so the other account gets two.
        await SearchAsync(other, "keywords=QA%20Engineer");
        await SearchAsync(other, "keywords=Site%20Reliability%20Engineer");
        await (await other.GetAsync($"{Url}?keywords=Security%20Engineer")).AssertProblemAsync(HttpStatusCode.TooManyRequests, "search_limit_reached");
        Assert.Equal(asked + 5, factory.Jobs.Count);
    }

    [Fact]
    public async Task What_is_typed_is_checked_and_the_page_starts_from_the_profile()
    {
        factory.Jobs.IsConfigured = true;
        var client = await factory.NewUserClientAsync();

        var bad = await client.GetAsync($"{Url}?keywords=a&posted=yesterday&page=9&location={new string('x', 101)}");
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Equal(["keywords", "location", "page", "posted"], (await bad.ReadJsonAsync())["errors"]!.AsObject().Select(e => e.Key).Order());

        var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
        await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { fullName = "Avery Example", targetRole = "Backend Engineer", skills = Array.Empty<object>() }, etag);
        await client.SendJsonAsync(HttpMethod.Put, "/api/v1/reply-details", new { location = "Chicago, IL; open to remote" });
        var defaults = await (await client.GetAsync($"{Url}/defaults")).ReadJsonAsync();
        Assert.Equal(("Backend Engineer", "Chicago, IL"), (defaults["keywords"]!.GetValue<string>(), defaults["location"]!.GetValue<string>()));
    }

    [Fact]
    public async Task Searching_needs_signing_in()
    {
        await (await factory.CreateClient().GetAsync($"{Url}?keywords=Backend%20Engineer")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }
}

/// <summary>On its own copy, so the monthly allowance used by the other tests does not get in the way.</summary>
public class JobSearchUnavailableTests(JobSearchFactory factory) : IClassFixture<JobSearchFactory>
{
    private const string Url = "/api/v1/job-search";
    private static async Task<JsonObject> SearchAsync(HttpClient client, string query) => await (await client.GetAsync($"{Url}?{query}")).ReadJsonAsync();

    [Fact]
    public async Task Without_a_listings_service_the_page_says_so_and_a_failure_is_explained()
    {
        var client = await factory.NewUserClientAsync();
        factory.Jobs.IsConfigured = false;
        var none = await SearchAsync(client, "keywords=Backend%20Engineer");
        Assert.False(none["configured"]!.GetValue<bool>());
        Assert.Empty(none["items"]!.AsArray());
        factory.Jobs.IsConfigured = true;

        factory.Jobs.Fail = true;
        await (await client.GetAsync($"{Url}?keywords=Never%20Searched%20Before")).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
        factory.Jobs.Fail = false;
        // A failed search is not counted against the account.
        Assert.Equal(3, (await (await client.GetAsync($"{Url}/defaults")).ReadJsonAsync())["searchesLeftToday"]!.GetValue<int>());
    }
}

/// <summary>Paging makes new searches of its own, so it has an allowance of its own.</summary>
public class JobSearchPagingTests(JobSearchFactory factory) : IClassFixture<JobSearchFactory>
{
    private const string Url = "/api/v1/job-search";
    private static async Task<JsonObject> SearchAsync(HttpClient client, string query) => await (await client.GetAsync($"{Url}?{query}")).ReadJsonAsync();

    [Fact]
    public async Task Listings_that_name_more_of_the_profiles_skills_come_first_and_say_which()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        static JobListing Listing(string id, string description) => new(id, "Engineer " + id, "Contoso Mutual", "Chicago, IL, US", false, null, "LinkedIn", null, description, null, null);
        factory.Jobs.Listings =
        [
            Listing("none", "Drive a forklift and keep the warehouse tidy."),
            Listing("one", "Write reports in Python."),
            Listing("top", "Maintain a C# desktop application."),
            Listing("three", "Build services in C# with SQL Server, and scripts in Python."),
        ];
        try
        {
            var client = await factory.NewUserClientAsync();
            static object Skill(string name, bool topStrength = false) => new { name, topStrength };
            var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
            await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile",
                new { fullName = "Avery Example", skills = new[] { Skill("Python"), Skill("C#", true), Skill("SQL Server"), Skill("Kubernetes") } }, etag);

            // No role in the profile: the page opens with the leading skills, the top strength first.
            var defaults = await (await client.GetAsync($"{Url}/defaults")).ReadJsonAsync();
            Assert.Equal((null, "C#, Python, SQL Server", 4), (defaults["keywords"]?.GetValue<string>(), defaults["skillWords"]!.GetValue<string>(), defaults["skills"]!.GetValue<int>()));

            var found = await SearchAsync(client, "keywords=Ranking%20Engineer");
            Assert.Equal(4, found["skillsCompared"]!.GetValue<int>());
            // A top strength counts twice: the listing naming only C# comes before the one naming only Python.
            Assert.Equal(["three", "top", "one", "none"], found["items"]!.AsArray().Select(i => i!["id"]!.GetValue<string>()));
            Assert.Equal((1, "C#"), (found["items"]![0]!["matchedTopStrengths"]!.GetValue<int>(), found["items"]![0]!["matchedSkills"]![0]!.GetValue<string>()));
            Assert.Equal(["C#", "Python", "SQL Server"], found["items"]![0]!["matchedSkills"]!.AsArray().Select(s => s!.GetValue<string>()).Order());
            Assert.Empty(found["items"]![3]!["matchedSkills"]!.AsArray());

            // With a role, the role is the job title and the leading skills are beside it, leaving out one the role already says.
            etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
            await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile",
                new { fullName = "Avery Example", targetRole = "Senior Python Engineer", skills = new[] { Skill("Python"), Skill("C#", true), Skill("SQL Server"), Skill("Kubernetes") } }, etag);
            defaults = await (await client.GetAsync($"{Url}/defaults")).ReadJsonAsync();
            Assert.Equal(("Senior Python Engineer", "C#, SQL Server, Kubernetes"), (defaults["keywords"]!.GetValue<string>(), defaults["skillWords"]!.GetValue<string>()));

            // The two fields are sent to the service as one search; skills alone are a search too.
            await SearchAsync(client, "keywords=Senior%20Python%20Engineer&skills=C%23%2C%20SQL%20Server");
            Assert.Equal("Senior Python Engineer C# SQL Server", factory.Jobs.Asked.Last().Keywords);
            await SearchAsync(client, "skills=C%23%2C%20Kubernetes");
            Assert.Equal("C# Kubernetes", factory.Jobs.Asked.Last().Keywords);

            // What is kept is shared, but the order is each person's own: someone with no skills sees the service's order.
            var other = await factory.NewUserClientAsync();
            var plain = await SearchAsync(other, "keywords=Ranking%20Engineer");
            Assert.True(plain["fromKept"]!.GetValue<bool>());
            Assert.Equal(["none", "one", "top", "three"], plain["items"]!.AsArray().Select(i => i!["id"]!.GetValue<string>()));
        }
        finally
        {
            factory.Jobs.Listings = null;
        }
    }

    [Fact]
    public async Task The_next_page_starts_where_the_service_said_and_cannot_be_asked_for_out_of_the_blue()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        var client = await factory.NewUserClientAsync();

        // Page 2 of a search nobody has made: there is nowhere to start from, and the service is not asked.
        var asked = factory.Jobs.Count;
        var blind = await client.GetAsync($"{Url}?keywords=Paging%20Clerk&page=2");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, blind.StatusCode);
        Assert.Equal(asked, factory.Jobs.Count);

        var first = await SearchAsync(client, "keywords=Paging%20Clerk");
        Assert.True(first["hasMore"]!.GetValue<bool>());
        var second = await SearchAsync(client, "keywords=Paging%20Clerk&page=2");
        Assert.Equal(2, second["page"]!.GetValue<int>());
        Assert.False(second["hasMore"]!.GetValue<bool>());
        Assert.Equal("after-first", factory.Jobs.Asked.Last().Cursor);
    }
}

public sealed class JobSearchWideFactory : JobSearchFactory
{
    protected override string Pages => "2";
}

/// <summary>A search that fetches several of the service's pages is billed for each of them.</summary>
public class JobSearchWideTests(JobSearchWideFactory factory) : IClassFixture<JobSearchWideFactory>
{
    private const string Url = "/api/v1/job-search";

    [Fact]
    public async Task Each_page_a_search_fetches_counts_against_the_months_allowance_but_the_account_used_one_search()
    {
        var client = await factory.NewUserClientAsync();

        // Five requests a month, two pages a search: two searches fit, a third would go over.
        var first = await (await client.GetAsync($"{Url}?keywords=Wide%20One")).ReadJsonAsync();
        Assert.Equal(2, first["searchesLeftToday"]!.GetValue<int>());
        await (await client.GetAsync($"{Url}?keywords=Wide%20Two")).ReadJsonAsync();
        var asked = factory.Jobs.Count;
        await (await client.GetAsync($"{Url}?keywords=Wide%20Three")).AssertProblemAsync(HttpStatusCode.TooManyRequests, "search_limit_reached");
        Assert.Equal(asked, factory.Jobs.Count);
    }
}
