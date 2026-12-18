using System.Net;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

public sealed class ListingLimitFactory : JobSearchFactory
{
    protected override Dictionary<string, string?> ExtraSettings => new(base.ExtraSettings)
    {
        ["RateLimit:ListingsPerMinute"] = "4",
        ["JobSearch:DailySearchesPerAccount"] = "50",
        ["JobSearch:MonthlySearches"] = "500",
    };
}

/// <summary>How a listing is found when it is opened or dismissed (security review M1): an index, no repeat scans, and a per-person limit.</summary>
public class ListingLookupTests(ListingLimitFactory factory) : IClassFixture<ListingLimitFactory>
{
    private const string Open = "/api/v1/job-search/listings";

    private static JobListing Listing(string id) =>
        new(id, "Backend Engineer", "Fabrikam", "Chicago, IL, US", false, new DateTime(2026, 12, 1, 15, 0, 0, DateTimeKind.Utc), "LinkedIn", $"https://jobs.example/apply/{id}", "Build services in C#.", "FULLTIME", "$120,000");

    private async Task<HttpClient> SearchedAsync(params JobListing[] listings)
    {
        factory.Jobs.Fail = false;
        factory.Jobs.Listings = listings;
        var client = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/job-search?keywords=Backend%20Engineer%20{Guid.NewGuid():N}")).StatusCode);
        return client;
    }

    [Fact]
    public async Task Opening_a_listing_past_the_per_person_limit_is_refused_with_429_and_other_people_are_not_affected()
    {
        var client = await SearchedAsync(Listing("lim-1"));
        for (var i = 0; i < 4; i++) Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"{Open}/lim-1/open", null)).StatusCode);
        await (await client.PostAsync($"{Open}/lim-1/open", null)).AssertProblemAsync((HttpStatusCode)429, "rate_limited");
        await (await client.PostAsync($"{Open}/lim-1/dismiss", null)).AssertProblemAsync((HttpStatusCode)429, "rate_limited");
        await (await client.DeleteAsync($"{Open}/lim-1/dismiss")).AssertProblemAsync((HttpStatusCode)429, "rate_limited");

        var other = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.OK, (await other.PostAsync($"{Open}/lim-1/open", null)).StatusCode);
    }

    [Fact]
    public async Task The_index_finds_a_listing_and_a_second_open_never_searches_the_whole_cache()
    {
        var client = await SearchedAsync(Listing("idx-1"));
        Assert.Equal(1, await factory.WithDbAsync(db => db.Set<JobSearchListing>().CountAsync(l => l.ListingId == "idx-1")));
        Assert.False((await (await client.PostAsync($"{Open}/idx-1/open", null)).ReadJsonAsync())["mayBeClosed"]!.GetValue<bool>());

        // With the index entry gone, a scan would still find the listing in the kept results. The second open must not scan:
        // it answers from the person's own stored copy and says the listing may be closed.
        await factory.WithDbAsync(db => db.Set<JobSearchListing>().Where(l => l.ListingId == "idx-1").ExecuteDeleteAsync());
        var second = await (await client.PostAsync($"{Open}/idx-1/open", null)).ReadJsonAsync();
        Assert.True(second["mayBeClosed"]!.GetValue<bool>());
        Assert.Equal("idx-1", second["listing"]!["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_first_open_of_results_kept_before_the_index_existed_still_finds_the_listing_by_the_fallback_scan()
    {
        var client = await SearchedAsync(Listing("old-1"));
        await factory.WithDbAsync(db => db.Set<JobSearchListing>().Where(l => l.ListingId == "old-1").ExecuteDeleteAsync());
        var opened = await (await client.PostAsync($"{Open}/old-1/open", null)).ReadJsonAsync();
        Assert.False(opened["mayBeClosed"]!.GetValue<bool>());
    }

    [Fact]
    public async Task The_index_goes_with_the_kept_result()
    {
        await SearchedAsync(Listing("gone-1"));
        await factory.WithDbAsync(db => db.Set<JobSearchResult>().ExecuteDeleteAsync());
        Assert.Equal(0, await factory.WithDbAsync(db => db.Set<JobSearchListing>().CountAsync(l => l.ListingId == "gone-1")));
    }
}
