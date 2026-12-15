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
        // The day's limit is reported beside what is left, so the allowances card can say "X of N".
        Assert.Equal(3, (await (await client.GetAsync($"{Url}/defaults")).ReadJsonAsync())["limit"]!.GetValue<int>());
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

/// <summary>Accounts and free tries switched on, with the listings service stood in for.</summary>
public sealed class VisitorSearchFactory : JobSearchFactory
{
    protected override bool HeaderSignIn => false;
    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Auth:Mode"] = "Accounts",
        ["RateLimit:AuthPerMinute"] = "100000",
        ["RateLimit:ImportsPerMinute"] = "100000",
        ["Guests:PerAddressPerDay"] = "10",
        ["JobSearch:PagesPerSearch"] = "1",
        ["JobSearch:MonthlySearches"] = "50",
        ["JobSearch:VisitorDailySearches"] = "2",
        ["JobSearch:VisitorMonthlySearches"] = "3",
        ["JobSearch:VisitorResults"] = "2",
        ["JobSearch:VisitorOpens"] = "1",
    };

    public HttpClient Browser()
    {
        var client = CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        return client;
    }
}

public class VisitorSearchTests(VisitorSearchFactory factory) : IClassFixture<VisitorSearchFactory>
{
    private const string Url = "/api/v1/job-search/preview";

    [Fact]
    public async Task A_visitor_sees_a_few_real_listings_within_small_limits_and_never_the_full_search()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        factory.Jobs.Listings =
        [
            new("j1", "Project Manager", "Contoso", "Austin, TX", false, new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc), "LinkedIn", "https://jobs.example/1", "A long description nobody without an account is sent.", "FULLTIME", null),
            new("j2", "Senior Project Manager", "Fabrikam", "Remote", true, new DateTime(2026, 12, 6, 0, 0, 0, DateTimeKind.Utc), "Indeed", "https://jobs.example/2", "Another description.", null, "$110,000 a year"),
            new("j3", "Delivery Manager", "Tailspin", "Dallas, TX", false, new DateTime(2026, 12, 3, 0, 0, 0, DateTimeKind.Utc), "Dice", "https://jobs.example/3", "A third.", null, null),
        ];
        try
        {
            // Nobody at all: there is no session to count against, so it is refused.
            var stranger = factory.Browser();
            await (await stranger.GetAsync($"{Url}?keywords=Project%20Manager")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");

            var visitor = factory.Browser();
            Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsync("/api/v1/auth/guest", null)).StatusCode);
            await (await visitor.GetAsync($"{Url}?keywords=x")).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

            var asked = factory.Jobs.Count;
            var first = await (await visitor.GetAsync($"{Url}?keywords=Project%20Manager&location=Texas")).ReadJsonAsync();
            // The newest two of three, and how many there were; no description, and nothing about skills.
            Assert.Equal(["Senior Project Manager", "Delivery Manager"], first["items"]!.AsArray().Select(i => i!["title"]!.GetValue<string>()));
            Assert.Equal((3, false, true), (first["total"]!.GetValue<int>(), first["fromKept"]!.GetValue<bool>(), first["configured"]!.GetValue<bool>()));
            Assert.Null(first["items"]![0]!["description"]);
            Assert.Null(first["items"]![0]!["matchedSkills"]);
            // Nor the link to the posting: that comes with opening a listing, which a free try does for only a few.
            Assert.Null(first["items"]![0]!["applyUrl"]);
            Assert.Equal(("j2", false, 1), (first["items"]![0]!["id"]!.GetValue<string>(), first["items"]![0]!["opened"]!.GetValue<bool>(), first["opensLeft"]!.GetValue<int>()));
            Assert.Equal(("Project Manager", "Texas", "week"), (factory.Jobs.Asked.Last().Keywords, factory.Jobs.Asked.Last().Location, factory.Jobs.Asked.Last().Posted));

            // The same search again is answered from what was kept, and costs nothing.
            var again = await (await visitor.GetAsync($"{Url}?keywords=project%20manager&location=texas")).ReadJsonAsync();
            Assert.True(again["fromKept"]!.GetValue<bool>());
            Assert.Equal(asked + 1, factory.Jobs.Count);

            // One of the listings shown is opened in full: its description and where it was posted. It costs no search.
            const string Open = Url + "/listing?keywords=project%20manager&location=texas";
            await (await stranger.GetAsync($"{Open}&id=j2")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
            var opened = await (await visitor.GetAsync($"{Open}&id=j2")).ReadJsonAsync();
            Assert.Equal(("Senior Project Manager", "Another description.", "https://jobs.example/2", 0),
                (opened["title"]!.GetValue<string>(), opened["description"]!.GetValue<string>(), opened["applyUrl"]!.GetValue<string>(), opened["opensLeft"]!.GetValue<int>()));
            // Opening it again does not count; a different one is over this copy's limit of one, and nothing of it is sent.
            Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync($"{Open}&id=j2")).StatusCode);
            var over = await visitor.GetAsync($"{Open}&id=j3");
            await over.AssertProblemAsync(HttpStatusCode.TooManyRequests, "open_limit_reached");
            Assert.DoesNotContain("A third.", await over.Content.ReadAsStringAsync());
            // A listing the preview did not show, one that does not exist, and a search nobody made: not found.
            await (await visitor.GetAsync($"{Open}&id=j1")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
            await (await visitor.GetAsync($"{Open}&id=nothing")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
            await (await visitor.GetAsync($"{Url}/listing?keywords=never%20searched&id=j2")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
            // The list now says which one was opened, and that none are left.
            var after = await (await visitor.GetAsync($"{Url}?keywords=project%20manager&location=texas")).ReadJsonAsync();
            Assert.Equal((true, false, 0), (after["items"]![0]!["opened"]!.GetValue<bool>(), after["items"]![1]!["opened"]!.GetValue<bool>(), after["opensLeft"]!.GetValue<int>()));
            Assert.Equal(asked + 1, factory.Jobs.Count);

            // Two new searches a day for one visitor.
            Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync($"{Url}?keywords=Scrum%20Master")).StatusCode);
            await (await visitor.GetAsync($"{Url}?keywords=Business%20Analyst")).AssertProblemAsync(HttpStatusCode.TooManyRequests, "search_limit_reached");
            Assert.Equal(asked + 2, factory.Jobs.Count);
            // The full search, with its descriptions and matching, stays with accounts.
            await (await visitor.GetAsync("/api/v1/job-search?keywords=Project%20Manager")).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");

            // Three new searches a month for all visitors together: the next visitor gets one, then no more. Kept ones still open.
            var second = factory.Browser();
            await second.PostAsync("/api/v1/auth/guest", null);
            Assert.Equal(HttpStatusCode.OK, (await second.GetAsync($"{Url}?keywords=Product%20Owner")).StatusCode);
            var refused = await second.GetAsync($"{Url}?keywords=Programme%20Manager");
            await refused.AssertProblemAsync(HttpStatusCode.TooManyRequests, "search_limit_reached");
            Assert.Contains("Create an account", (await refused.ReadJsonAsync())["detail"]!.GetValue<string>());
            var theirs = await (await second.GetAsync($"{Url}?keywords=Project%20Manager&location=Texas")).ReadJsonAsync();
            Assert.True(theirs["fromKept"]!.GetValue<bool>());
            // What one visitor opened is theirs alone: the next visitor has an opening of their own.
            Assert.Equal((false, 1), (theirs["items"]![0]!["opened"]!.GetValue<bool>(), theirs["opensLeft"]!.GetValue<int>()));
            Assert.Equal(HttpStatusCode.OK, (await second.GetAsync($"{Open}&id=j3")).StatusCode);
            Assert.Equal(asked + 3, factory.Jobs.Count);
        }
        finally { factory.Jobs.Listings = null; }
    }
}

/// <summary>The start page's newest listings, on its own copy so that what other tests keep and count does not show here.</summary>
public class JobLatestTests(JobSearchFactory factory) : IClassFixture<JobSearchFactory>
{
    private const string Url = "/api/v1/job-search";

    [Fact]
    public async Task The_start_page_is_given_the_newest_kept_listings_and_never_pays_for_a_search()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        var client = await factory.NewUserClientAsync();

        // Nothing to search by: nothing is offered.
        var blank = await (await client.GetAsync($"{Url}/latest")).ReadJsonAsync();
        Assert.Equal((true, false, 0), (blank["configured"]!.GetValue<bool>(), blank["canSearch"]!.GetValue<bool>(), blank["items"]!.AsArray().Count));

        var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
        await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile",
            new { fullName = "Avery Example", targetRole = "Backend Engineer", skills = new[] { new { name = "C#", level = "advanced", years = 5, category = "language", isTopStrength = true } } }, etag);
        await client.SendJsonAsync(HttpMethod.Put, "/api/v1/reply-details", new { location = "Chicago, IL; open to remote" });

        // A role, but nothing kept: it says a search is possible, and does not make one.
        var asked = factory.Jobs.Count;
        var none = await (await client.GetAsync($"{Url}/latest")).ReadJsonAsync();
        Assert.Equal((true, 0, 3), (none["canSearch"]!.GetValue<bool>(), none["items"]!.AsArray().Count, none["searchesLeftToday"]!.GetValue<int>()));
        Assert.Null(none["fetchedAt"]);
        Assert.Equal(asked, factory.Jobs.Count);

        // The search Find jobs opens with is made once, by the person; after it the start page has its listings.
        static JobListing Listing(string id, DateTime? at, string description) => new(id, "Engineer " + id, "Contoso Mutual", "Chicago, IL, US", false, at, "LinkedIn", null, description, null, null);
        var day = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);
        factory.Jobs.Listings = [.. Enumerable.Range(1, 7).Select(i => Listing($"j{i}", i == 7 ? null : day.AddHours(i), i == 2 ? "Build services in C#." : "Keep the warehouse tidy."))];
        try
        {
            var defaults = await (await client.GetAsync($"{Url}/defaults")).ReadJsonAsync();
            var query = $"keywords={Uri.EscapeDataString(defaults["keywords"]!.GetValue<string>())}&skills={Uri.EscapeDataString(defaults["skillWords"]!.GetValue<string>())}" +
                $"&location={Uri.EscapeDataString(defaults["location"]!.GetValue<string>())}&posted=today";
            Assert.Equal(7, (await (await client.GetAsync($"{Url}?{query}")).ReadJsonAsync())["items"]!.AsArray().Count);
            Assert.Equal(asked + 1, factory.Jobs.Count);

            var latest = await (await client.GetAsync($"{Url}/latest")).ReadJsonAsync();
            Assert.Equal(asked + 1, factory.Jobs.Count); // read from what is kept
            Assert.Equal((7, 2), (latest["total"]!.GetValue<int>(), latest["searchesLeftToday"]!.GetValue<int>()));
            Assert.NotNull(latest["fetchedAt"]);
            // The five newest, newest first; one with no date comes last and so is left out. Each says which of the person's skills it names.
            Assert.Equal(["Engineer j6", "Engineer j5", "Engineer j4", "Engineer j3", "Engineer j2"], latest["items"]!.AsArray().Select(j => j!["title"]!.GetValue<string>()));
            Assert.Equal(["C#"], latest["items"]!.AsArray().Last()!["matchedSkills"]!.AsArray().Select(k => k!.GetValue<string>()));
        }
        finally
        {
            factory.Jobs.Listings = null;
        }

        // It belongs to accounts, like the search itself.
        await (await factory.CreateClient().GetAsync($"{Url}/latest")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }
}

/// <summary>On its own copy: this one uses the allowance up on purpose.</summary>
public class JobSearchRaceTests(JobSearchFactory factory) : IClassFixture<JobSearchFactory>
{
    [Fact]
    public async Task Searches_sent_at_the_same_moment_cannot_slip_past_the_days_number()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        var client = await factory.NewUserClientAsync();
        var asked = factory.Jobs.Count;

        // Three new searches a day for an account. Twelve different ones at once: three are made, nine are refused,
        // and the service is asked three times. Counted after the answer, all twelve would have seen "none used yet".
        var answers = await Task.WhenAll(Enumerable.Range(0, 12).Select(i => client.GetAsync($"/api/v1/job-search?keywords=Race%20Engineer%20{i}")));

        Assert.Equal(3, answers.Count(a => a.StatusCode == HttpStatusCode.OK));
        Assert.Equal(9, answers.Count(a => a.StatusCode == HttpStatusCode.TooManyRequests));
        Assert.Equal(asked + 3, factory.Jobs.Count);
        Assert.Equal(0, (await (await client.GetAsync("/api/v1/job-search/defaults")).ReadJsonAsync())["searchesLeftToday"]!.GetValue<int>());

        // A search the service fails gives its place back; here there is none to give, so it stays refused.
        factory.Jobs.Fail = true;
        try { await (await client.GetAsync("/api/v1/job-search?keywords=Race%20Engineer%20x")).AssertProblemAsync(HttpStatusCode.TooManyRequests, "search_limit_reached"); }
        finally { factory.Jobs.Fail = false; }
    }
}
